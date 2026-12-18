// lessons(고침 장부) 시험. 임시 git 저장소에서 거절 셋 · 기한 · 카드 · 합치기를 본다.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'bin', 'harness.js');
const LEDGER = 'specs/lessons/ledger.jsonl';

function git(dir, ...args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
function lessons(dir, ...args) {
  const r = spawnSync('node', [CLI, 'lessons', ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}
function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}
const line = o => JSON.stringify({
  kind: 'fix', sym: '길이 1층을 덮음', root: '바닥이 법선 점만 읽음', how: '꼭짓점도 읽음',
  touch: ['src/floor.py'], guard: ['test:tests/test_floor.py::test_peak'], state: 'live',
  scope: ['skeleton'], certainty: '확인', ...o,
});
const ledger = (...rows) => rows.map(line).join('\n') + '\n';

const TEST_PY = `def test_peak():
    got = 8.5
    assert got >= 8.25


def test_other():
    assert 1 == 1
`;

function repo(rows, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-'));
  git(dir, 'init', '-q', '-b', 'master');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'user.name', 't');
  write(dir, 'src/floor.py', 'def floor():\n    return 1\n');
  write(dir, 'tests/test_floor.py', TEST_PY);
  write(dir, LEDGER, ledger(...rows));
  for (const [rel, text] of Object.entries(extra)) write(dir, rel, text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'base');
  git(dir, 'checkout', '-qb', 'br');
  return dir;
}
function commit(dir, msg = 'c') { git(dir, 'add', '-A'); git(dir, 'commit', '-qm', msg); }

test('거절 ②: 지킴 시험의 assert 가 빠졌는데 장부 줄이 그대로면 막고, 시험만 더하면 통과', () => {
  const dir = repo([{ id: 'a-peak' }]);
  write(dir, 'tests/test_floor.py', TEST_PY.replace('assert got >= 8.25', 'assert got == 8.15'));
  commit(dir);
  const bad = lessons(dir, 'check', '--diff', 'master..br');
  assert.strictEqual(bad.code, 1, bad.out);
  assert.match(bad.out, /② .*a-peak/);

  const ok = repo([{ id: 'a-peak' }]);
  write(ok, 'tests/test_floor.py', TEST_PY + '\n\ndef test_new():\n    assert 2 == 2\n');
  commit(ok);
  const r = lessons(ok, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 0, r.out);
});

test('거절 ②: 시험 함수를 지우거나 본문을 바꾸면 막고, 같은 갈래에서 줄을 gone 으로 정하면 통과', () => {
  const del = repo([{ id: 'a-peak' }]);
  write(del, 'tests/test_floor.py', 'def test_other():\n    assert 1 == 1\n');
  commit(del);
  assert.match(lessons(del, 'check', '--diff', 'master..br').out, /② .*a-peak.*지워짐/);

  const body = repo([{ id: 'a-peak' }]);
  write(body, 'tests/test_floor.py', TEST_PY.replace('got = 8.5', 'got = 9.5'));
  commit(body);
  assert.match(lessons(body, 'check', '--diff', 'master..br').out, /② .*a-peak.*본문/);

  const gone = repo([{ id: 'a-peak' }]);
  write(gone, 'tests/test_floor.py', 'def test_other():\n    assert 1 == 1\n');
  write(gone, LEDGER, ledger({ id: 'a-peak', state: 'gone', end: { why: '새 규칙', date: '2026-12-11', by: '메인' } }));
  commit(gone);
  const r = lessons(gone, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 0, r.out);
});

test('거절 ②: 파일 통째 지킴은 파일 지움만 막고 assert 바뀜은 헛걸림이라 통과', () => {
  const dir = repo([{ id: 'a-file', guard: ['test:tests/test_floor.py'] }]);
  write(dir, 'tests/test_floor.py', TEST_PY.replace('assert 1 == 1', 'assert 2 == 2'));
  commit(dir);
  assert.strictEqual(lessons(dir, 'check', '--diff', 'master..br').code, 0);
  fs.rmSync(path.join(dir, 'tests/test_floor.py'));
  commit(dir);
  assert.match(lessons(dir, 'check', '--diff', 'master..br').out, /② .*a-file.*파일 지워짐/);
});

test('거절 ①: 새로 더한 시험 지킴이 파일 통째면 막고(add · check --diff), 옛 줄은 경고만', () => {
  const add = repo([{ id: 'a' }]);
  const r = lessons(add, 'add', line({ id: 'b', guard: ['test:tests/test_floor.py'] }));
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /b: .*파일 통째.*test_floor\.py::/);
  assert.doesNotMatch(fs.readFileSync(path.join(add, LEDGER), 'utf8'), /"id":"b"/);

  const diff = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(diff, LEDGER), line({ id: 'b', guard: ['test:tests/test_floor.py'] }) + '\n');
  commit(diff);
  const d = lessons(diff, 'check', '--diff', 'master..br');
  assert.strictEqual(d.code, 1, d.out);
  assert.match(d.out, /① b: .*파일 통째/);

  const grow = repo([{ id: 'a' }]);
  const rows = fs.readFileSync(path.join(grow, LEDGER), 'utf8').replace('"guard":["test:tests/test_floor.py::test_peak"]', '"guard":["test:tests/test_floor.py::test_peak","test:tests/test_floor.py"]');
  write(grow, LEDGER, rows);
  commit(grow);
  assert.match(lessons(grow, 'check', '--diff', 'master..br').out, /① a: .*파일 통째/);

  const old = repo([{ id: 'a', guard: ['test:tests/test_floor.py'] }]);
  write(old, 'src/floor.py', 'def floor():\n    return 2\n');
  commit(old);
  const o = lessons(old, 'check', '--diff', 'master..br');
  assert.strictEqual(o.code, 0, o.out);
  assert.match(o.out, /경고: .*파일 통째 1줄/);
  const plain = lessons(old, 'check');
  assert.strictEqual(plain.code, 0, plain.out);
  assert.match(plain.out, /경고: .*파일 통째 1줄/);
});

test('거절 ②: 닿는 파일을 지웠는데 줄이 그대로면 막는다', () => {
  const dir = repo([{ id: 'a-peak' }]);
  fs.rmSync(path.join(dir, 'src/floor.py'));
  commit(dir);
  assert.match(lessons(dir, 'check', '--diff', 'master..br').out, /② .*a-peak.*src\/floor\.py/);
});

test('거절 ①: 장치가 없거나 꺼졌으면 막고, 꺼진 항목을 gone 줄만 가리키면 통과', () => {
  const resolvers = JSON.stringify({ audit: `node -e "console.log(JSON.stringify({have:['a','b'],off:['b']}))"` });
  const off = repo([{ id: 'x-off', guard: ['audit:b'] }, { id: 'x-none', guard: ['audit:zzz'] }, { id: 'x-ok', guard: ['audit:a'] }],
    { 'specs/lessons/resolvers.json': resolvers });
  const r = lessons(off, 'check');
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /① .*x-off.*꺼짐/);
  assert.match(r.out, /① .*x-none.*없음/);
  assert.doesNotMatch(r.out, /x-ok/);

  const ok = repo([{ id: 'x-off', guard: ['audit:b'], state: 'gone', end: { why: 'w', date: '2026-12-11', by: '메인' } }],
    { 'specs/lessons/resolvers.json': resolvers });
  const g = lessons(ok, 'check');
  assert.strictEqual(g.code, 0, g.out);
});

test('거절 ①: 차이 검사는 작업 폴더가 아니라 갈래 끝 커밋의 시험을 본다', () => {
  const dir = repo([{ id: 'a-peak' }]);
  write(dir, 'tests/test_floor.py', 'def test_other():\n    assert 1 == 1\n'); // 커밋 안 한 지움
  const r = lessons(dir, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 0, r.out);
  assert.match(lessons(dir, 'check').out, /① .*test_peak/);
});

test('거절 ①: 없는 시험 함수를 가리키면 막는다', () => {
  const dir = repo([{ id: 'a', guard: ['test:tests/test_floor.py::test_missing'] }]);
  assert.match(lessons(dir, 'check').out, /① .*test_missing/);
});

test('거절 ③: fix 커밋만 있고 장부가 그대로면 막고, again 만 더해도 통과', () => {
  const bad = repo([{ id: 'a-peak' }]);
  write(bad, 'src/floor.py', 'def floor():\n    return 2\n');
  commit(bad, 'fix(002): 바닥');
  const r = lessons(bad, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /③/);

  const ok = repo([{ id: 'a-peak' }]);
  write(ok, 'src/floor.py', 'def floor():\n    return 2\n');
  commit(ok, 'fix(002): 바닥');
  const a = lessons(ok, 'add', '--again', 'a-peak', '2026-12-17 같은 뿌리 다시');
  assert.strictEqual(a.code, 0, a.out);
  commit(ok);
  const g = lessons(ok, 'check', '--diff', 'master..br');
  assert.strictEqual(g.code, 0, g.out);
});

test('거절 ③: tasks 에 남은 일이 늘었는데 open 줄이 없으면 막는다', () => {
  const dir = repo([{ id: 'a' }], { 'specs/002-x/tasks.md': '- [ ] T1\n' });
  write(dir, 'specs/002-x/tasks.md', '- [ ] T1\n  - 남은 일: 진실을 정한다\n');
  commit(dir);
  assert.match(lessons(dir, 'check', '--diff', 'master..br').out, /③ .*남은 일/);
  fs.appendFileSync(path.join(dir, LEDGER), line({ id: 'b-open', kind: 'open', how: '진실을 정한다', due: '1.4.3', by: '메인' }) + '\n');
  commit(dir);
  const r = lessons(dir, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 0, r.out);
});

test('거절 ①: 새 뼈대 고침에 장치가 없으면 막고, 옮겨 온 옛 줄(debt)은 빚으로 세고 통과', () => {
  const bad = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(bad, LEDGER), line({ id: 'b', guard: ['none:없음'] }) + '\n');
  commit(bad);
  assert.match(lessons(bad, 'check', '--diff', 'master..br').out, /① b: 새 뼈대/);
  const ok = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(ok, LEDGER), line({ id: 'b', guard: ['none:없음'], debt: '옮김 2026-12-17' }) + '\n');
  commit(ok);
  assert.strictEqual(lessons(ok, 'check', '--diff', 'master..br').code, 0);
  assert.match(lessons(ok, 'summary').out, /빚\(debt\) 1/);
});

test('줄 모양: 90자 넘는 문장, 기한 없는 open, 겹친 id 는 막는다', () => {
  const long = repo([{ id: 'a', sym: '가'.repeat(91) }]);
  assert.match(lessons(long, 'check').out, /sym.*90/);
  const open = repo([{ id: 'o', kind: 'open' }]);
  assert.match(lessons(open, 'check').out, /due/);
  const dup = repo([{ id: 'a' }, { id: 'a' }]);
  assert.match(lessons(dup, 'check').out, /겹친 id/);
  const fine = repo([{ id: 'a', sym: '가'.repeat(90) }]);
  assert.strictEqual(lessons(fine, 'check').code, 0);
});

test('due: 기한이 그 판까지인 open 을 내고 closed 는 안 낸다', () => {
  const end = { why: '안 함', date: '2026-12-17', by: '메인' };
  const dir = repo([
    { id: 'o-old', kind: 'open', due: '1.4.0', by: '메인' },
    { id: 'o-later', kind: 'open', due: '1.5', by: '메인' },
    { id: 'o-closed', kind: 'open', due: '1.4.0', by: '메인', state: 'closed', end },
  ]);
  const r = lessons(dir, 'due', '--ver', '1.4.3');
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /o-old/);
  assert.doesNotMatch(r.out, /o-later|o-closed/);
  assert.strictEqual(lessons(dir, 'due', '--ver', '1.3').code, 0);
});

test('합치기: 두 갈래가 끝에 한 줄씩 더해도 둘 다 남고, id 가 겹치면 check 가 막는다', () => {
  const dir = repo([{ id: 'a' }], { '.gitattributes': `${LEDGER} merge=union\n` });
  git(dir, 'checkout', '-q', 'master');
  git(dir, 'checkout', '-qb', 'b1');
  fs.appendFileSync(path.join(dir, LEDGER), line({ id: 'b1-x' }) + '\n');
  commit(dir);
  git(dir, 'checkout', '-q', 'br');
  fs.appendFileSync(path.join(dir, LEDGER), line({ id: 'br-y' }) + '\n');
  commit(dir);
  git(dir, 'merge', '-q', '--no-edit', 'b1');
  const text = fs.readFileSync(path.join(dir, LEDGER), 'utf8');
  assert.match(text, /b1-x/);
  assert.match(text, /br-y/);
  assert.strictEqual(lessons(dir, 'check').code, 0);

  fs.appendFileSync(path.join(dir, LEDGER), line({ id: 'b1-x', sym: '다른 줄' }) + '\n');
  assert.match(lessons(dir, 'check').out, /겹친 id.*b1-x/);
});

test('for: 닿는 줄을 열두 줄 안 카드로, open 과 again 많은 줄이 맨 위', () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({ id: `f${i}` }));
  rows.push({ id: 'o-top', kind: 'open', due: '1.4.3', by: '메인' });
  rows.push({ id: 'again-top', again: ['2026-12-01 a', '2026-12-05 b'] });
  rows.push({ id: 'other', touch: ['src/else.py'] });
  const dir = repo(rows);
  const r = lessons(dir, 'for', '--paths', 'src/floor.py');
  const lines = r.out.trimEnd().split('\n');
  assert.ok(lines.length <= 12, r.out);
  assert.match(lines[1], /o-top/);
  assert.match(lines[2], /again-top/);
  assert.match(r.out, /외 \d+줄/);
  assert.doesNotMatch(r.out, /other/);
});

test('add: 모양이 틀린 줄은 안 넣고, 맞는 줄은 끝에 더한다', () => {
  const dir = repo([{ id: 'a' }]);
  assert.strictEqual(lessons(dir, 'add', JSON.stringify({ id: 'b', kind: 'fix' })).code, 1);
  const r = lessons(dir, 'add', line({ id: 'b' }));
  assert.strictEqual(r.code, 0, r.out);
  assert.match(r.out, /a/); // 같은 파일을 쥔 줄을 again 후보로 알린다
  assert.match(fs.readFileSync(path.join(dir, LEDGER), 'utf8'), /"id":"b"/);
});

test('tidy: 닿는 파일이 모두 없어진 닫힌 줄을 old.jsonl 로 옮긴다', () => {
  const end = { why: 'w', date: '2026-12-11', by: '메인' };
  const dir = repo([{ id: 'live' }, { id: 'dead', state: 'gone', end, touch: ['src/nope.py'] }]);
  const r = lessons(dir, 'tidy');
  assert.strictEqual(r.code, 0, r.out);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, LEDGER), 'utf8'), /dead/);
  assert.match(fs.readFileSync(path.join(dir, 'specs/lessons/old.jsonl'), 'utf8'), /dead/);
});

test('summary: 묶음(id 앞머리)마다 kind · state 수를 낸다', () => {
  const end = { why: 'w', date: '2026-12-11', by: '메인' };
  const dir = repo([{ id: 'road-1' }, { id: 'road-2', state: 'gone', end }, { id: 'road-3', state: 'replaced', replaced: '새 장치' },
    { id: 'road-4', kind: 'open', due: '1.4.3', by: '메인' }]);
  const r = lessons(dir, 'summary');
  assert.strictEqual(r.code, 0, r.out);
  assert.match(r.out, /road .*fix live 1 · fix replaced 1 · fix gone 1 · open live 1/);
});

test('for: --paths 없이 준 파일 이름도 읽고, 아무것도 안 주면 0줄 대신 오류', () => {
  const dir = repo([{ id: 'hit' }]);
  const r = lessons(dir, 'for', 'src/floor.py');
  assert.match(r.out, /닿는 줄 1개/);
  assert.match(r.out, /hit/);
  const e = lessons(dir, 'for');
  assert.strictEqual(e.code, 2, e.out);
});

// 그럴듯하게 고친 곳(cover) · 짐작 원인 · 사진 원인 모름을 한 장부에(009 T067 가, specs/009-redeploy/design/fix-gaps.md)
const cover = o => line({ kind: 'cover', how: '틈을 덮개로 가림', roots: ['땅 끝 높이가 1:1,000 과 다름'], due: '1.4.3', by: '메인', asked: 'no',
  size: { h: 0.2, w: 0.5 }, skeleton: false, scope: ['busan'], ...o });

test('cover: 아주 작은 결함만(높이 0.3m 밑 · 폭 1m 밑 · 뼈대 아님) 받는다', () => {
  const dir = repo([{ id: 'a' }]);
  for (const [why, o] of [
    ['높이 0.3m', { size: { h: 0.3, w: 0.5 } }],
    ['폭 1m', { size: { h: 0.1, w: 1 } }],
    ['size 없음', { size: undefined }],
    ['size 수 아님', { size: { h: '작음', w: 0.5 } }],
    ['skeleton 없음', { skeleton: undefined }],
    ['skeleton true', { skeleton: true }],
    ['scope 뼈대', { scope: ['skeleton'] }],
  ]) {
    const r = lessons(dir, 'add', cover({ id: `c-${why.replace(/\W/g, '')}${Math.random().toString(36).slice(2, 6)}`, ...o }));
    assert.strictEqual(r.code, 1, `${why}: ${r.out}`);
  }
  const ok = lessons(dir, 'add', cover({ id: 'c-ok', size: { h: 0.29, w: 0.99 } }));
  assert.strictEqual(ok.code, 0, ok.out);
});

test('open 허용 짝: allow 가 있는 open 은 뿌리 후보에 "근거 자료 더 구하기"가 있어야 한다', () => {
  const dir = repo([{ id: 'a' }]);
  const open = o => line({ kind: 'open', how: '정밀 자료로 다시', due: '1.4.3', by: '메인', allow: ['bridge_joint_break'], roots: ['땅 끝 높이'], ...o });
  const bad = lessons(dir, 'add', open({ id: 'o1' }));
  assert.strictEqual(bad.code, 1, bad.out);
  assert.match(bad.out, /근거 자료 더 구하기/);
  const ok = lessons(dir, 'add', open({ id: 'o2', roots: ['땅 끝 높이', '근거 자료 더 구하기'] }));
  assert.strictEqual(ok.code, 0, ok.out);
});

test('cover: 뿌리 후보 · 기한 · 정할 쪽 · 사용자 확인이 없으면 막고, asked "no" 는 받는다', () => {
  const dir = repo([{ id: 'a' }]);
  const noRoots = lessons(dir, 'add', cover({ id: 'c1', roots: [] }));
  assert.strictEqual(noRoots.code, 1, noRoots.out);
  assert.match(noRoots.out, /roots/);
  for (const k of ['due', 'by', 'asked']) {
    const r = lessons(dir, 'add', cover({ id: `c-${k}`, [k]: undefined }));
    assert.strictEqual(r.code, 1, `${k}: ${r.out}`);
    assert.match(r.out, new RegExp(k));
  }
  const allowNotList = lessons(dir, 'add', cover({ id: 'c2', allow: 'bridge_joint_break' }));
  assert.strictEqual(allowNotList.code, 1, allowNotList.out);
  const ok = lessons(dir, 'add', cover({ id: 'c3', allow: ['bridge_joint_break'] }));
  assert.strictEqual(ok.code, 0, ok.out);
  assert.strictEqual(lessons(dir, 'check').code, 0);
});

test('거절 ③: 새 짐작 고침은 뿌리 후보 · 기한이 있어야 하고, 옛 짐작 줄은 그대로 통과', () => {
  const dir = repo([{ id: 'old-guess', certainty: '짐작' }]);
  fs.appendFileSync(path.join(dir, LEDGER), line({ id: 'new-guess', certainty: '짐작', touch: ['src/other.py'] }) + '\n');
  commit(dir);
  const bad = lessons(dir, 'check', '--diff', 'master..br');
  assert.strictEqual(bad.code, 1, bad.out);
  assert.match(bad.out, /③ new-guess/);
  assert.doesNotMatch(bad.out, /old-guess/);

  const ok = repo([{ id: 'old-guess', certainty: '짐작' }]);
  fs.appendFileSync(path.join(ok, LEDGER), line({ id: 'new-guess', certainty: '짐작', touch: ['src/other.py'], roots: ['법선 점만 읽음'], due: '1.4.3' }) + '\n');
  commit(ok);
  const g = lessons(ok, 'check', '--diff', 'master..br');
  assert.strictEqual(g.code, 0, g.out);
});

test('거절 ③: 새 원인 모름 open 은 사진(photo)이나 뿌리 후보가 있어야 한다', () => {
  const open = o => line({ kind: 'open', certainty: '모름', how: '사진을 다시 찍는다', due: '1.4.3', by: '메인', ...o });
  const bad = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(bad, LEDGER), open({ id: 'o-photo' }) + '\n');
  commit(bad);
  const r = lessons(bad, 'check', '--diff', 'master..br');
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /③ o-photo/);

  const ok = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(ok, LEDGER), open({ id: 'o-photo', photo: 'world-var/scenes/20261217-x/shots/w22.png' }) + '\n');
  commit(ok);
  assert.strictEqual(lessons(ok, 'check', '--diff', 'master..br').code, 0);
});

test('count: cover · 짐작 · 장치 없음 · 기한 지난 수를 JSON 으로 낸다', () => {
  const end = { why: 'w', date: '2026-12-11', by: '메인' };
  const dir = repo([
    { id: 'f1' },
    { id: 'f2', certainty: '짐작' },
    { id: 'f3', guard: ['none:없음'], debt: '옮김' },
    { id: 'o1', kind: 'open', due: '1.4.0', by: '메인' },
    { id: 'o2', kind: 'open', due: '1.5', by: '메인' },
    { id: 'o3', kind: 'open', due: '1.4.0', by: '메인', state: 'closed', end },
  ]);
  fs.appendFileSync(path.join(dir, LEDGER), cover({ id: 'c1', due: '1.4.2' }) + '\n' + cover({ id: 'c2', due: '1.6' }) + '\n');
  const r = lessons(dir, 'count', '--json', '--ver', '1.4.3');
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(JSON.parse(r.out), { cover: 2, guess: 1, none: 1, overdue: 2 });
  assert.strictEqual(JSON.parse(lessons(dir, 'count', '--json').out).overdue, 0);
});

test('due: 기한 지난 cover 도 낸다', () => {
  const dir = repo([{ id: 'a' }]);
  fs.appendFileSync(path.join(dir, LEDGER), cover({ id: 'c1', due: '1.4.0' }) + '\n');
  const r = lessons(dir, 'due', '--ver', '1.4.3');
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /c1/);
});

test('check --diff 는 master 에서 돌려도 갈래 쪽 장부로 ① 을 본다(시험 이름을 바꾸고 장부도 같이 고친 갈래)', () => {
  const dir = repo([{ id: 'a' }]);
  write(dir, 'tests/test_floor.py', TEST_PY.replace('def test_peak', 'def test_peak_new'));
  write(dir, LEDGER, ledger({ id: 'a', guard: ['test:tests/test_floor.py::test_peak_new'] }));
  commit(dir);
  git(dir, 'checkout', '-q', 'master');
  const r = lessons(dir, 'check', '--diff', 'br');
  assert.strictEqual(r.code, 0, r.out);

  const bad = repo([{ id: 'a' }]);
  write(bad, 'tests/test_floor.py', TEST_PY.replace('def test_peak', 'def test_peak_new'));
  commit(bad);
  git(bad, 'checkout', '-q', 'master');
  assert.match(lessons(bad, 'check', '--diff', 'br').out, /① a: /);
});
