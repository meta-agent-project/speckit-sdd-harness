// 명령 막는 훅(guard) 시험. 막혀야 할 명령과 통과할 명령을 함께 둔다(헛막음도 실패다).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const guard = require('../bin/guard');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
fs.mkdirSync(path.join(tmp, 'real'));
fs.symlinkSync(path.join(tmp, 'real'), path.join(tmp, 'var'));
fs.mkdirSync(path.join(tmp, 'plain'));

const bash = (command, o = {}) => guard.decide({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: tmp, ...o }, { config: o.config || {}, branchOf: () => o.branch || 'master', ...o.opts });
const blocked = (command, o) => { const r = bash(command, o); assert.ok(r && r.block, `막혀야 함: ${command}`); return r; };
const passes = (command, o) => { const r = bash(command, o); assert.ok(!r || !r.block, `통과해야 함: ${command} → ${r && r.msg}`); };

test('쪼개기: 따옴표 · heredoc 속 글은 명령이 아니다', () => {
  const segs = guard.parse('git commit -m "pkill -f x; git push -f" && echo \'rm -rf var/\'\ncat <<EOF\npkill -f y\nEOF\n');
  assert.deepStrictEqual(segs.map(s => s.argv[0]), ['git', 'echo', 'cat']);
});

test('강제 푸시는 막고 보통 푸시는 통과(일반 규칙)', () => {
  for (const c of ['git push -f', 'git push --force origin master', 'cd x && git push origin master --force-with-lease',
    'git push origin +master:master', 'git -C /a push -uf origin master', 'sh -c "git push --force"']) blocked(c);
  for (const c of ['git push origin master', 'git commit -m "git push -f 하지 않음"', 'echo git push -f']) passes(c);
});

test('pkill -f · killall 은 막고 PID 로 끄기는 통과(일반 규칙)', () => {
  for (const c of ['pkill -f vite', 'pkill -9 -f big_bake', 'sudo pkill -f x', 'killall node']) blocked(c);
  for (const c of ['kill 1234', 'kill -9 321 322', 'pkill -x vitest-vscode', "echo 'pkill -f'"]) passes(c);
});

test('링크에 끝 빗금 rm 은 막고 unlink · 링크 이름 · 실제 폴더 빗금은 통과(일반 규칙)', () => {
  for (const c of ['rm -rf var/', 'rm -rf var/*', `rm -rf ${tmp}/var/`, 'cd . && rm -r var/']) blocked(c);
  for (const c of ['unlink var', 'rm var', 'rm -rf plain/', 'rm -rf plain', 'echo rm -rf var/']) passes(c);
});

const PROJECT = {
  rules: [
    { id: 'push-branch', kind: 'git-push-refs', allow: ['^master$', '^v\\d+\\.\\d+\\.\\d+$'], msg: '갈래는 올리지 않아요' },
    { id: 'merge-master', kind: 'git-merge-on', branches: ['master'], msg: 'scripts/safe-merge.sh 로 합쳐요' },
    { id: 'cp-course', kind: 'argv', cmd: 'cp', flagsAny: 'Rr', flagsNone: 'L', argRe: 'public/course|course-copy', msg: 'cp -RL 로' },
    { id: 'heavy', kind: 'needs-wrapper', wrapper: 'heavy.sh', skipEnv: 'HEAVY_HELD', re: ['^pnpm( -C \\S+)?( run)? test$', '^pnpm install', '^(npx |pnpm exec )?playwright test', '\\bbig_bake\\.py\\b(?!.*--help)'], msg: 'heavy.sh 로 감싸요' },
    { id: 'agent-load', kind: 'agent-load', agents: ['implementer'], maxLoad: 12, minFreePct: 30 },
    { id: 'main-only', kind: 'protect', paths: ['data/allow.json', 'data/judge/'], mainBranch: 'master' },
  ],
};

test('갈래 푸시는 막고 master · 판 태그 푸시는 통과(프로젝트 규칙)', () => {
  const o = { config: PROJECT };
  for (const c of ['git push origin t096', 'git push origin HEAD:refs/heads/x', 'git push origin :old', 'git push --delete origin x']) blocked(c, o);
  blocked('git push', { ...o, branch: 'wt-a' });
  for (const c of ['git push origin master', 'git push origin v1.4.3', 'git push -q origin master']) passes(c, o);
  passes('git push', o);
});

test('master 에서 git merge 는 막고 safe-merge · abort · 갈래에서의 merge 는 통과(프로젝트 규칙)', () => {
  const o = { config: PROJECT };
  for (const c of ['git merge t096', 'git merge --ff-only t096', 'git merge --no-ff -m x t096']) blocked(c, o);
  for (const c of ['scripts/safe-merge.sh t096', 'git merge --abort', 'git merge-base HEAD master']) passes(c, o);
  passes('git merge master', { ...o, branch: 'worktree-a' });
});

test('코스 cp -R 은 막고 cp -RL · 다른 폴더 cp -R 은 통과(프로젝트 규칙)', () => {
  const o = { config: PROJECT };
  blocked('cp -R apps/web/public/course var/course-copy-1', o);
  for (const c of ['cp -RL apps/web/public/course var/course-copy-1', 'cp -R src dst', 'cp -LR a/public/course b']) passes(c, o);
});

test('무거운 명령은 heavy.sh 없이 막고 감싼 것 · 낱 시험 · 읽기는 통과(프로젝트 규칙)', () => {
  const o = { config: PROJECT };
  for (const c of ['pnpm test', 'cd app && pnpm install', '.venv/bin/python -I tools/terrain/big_bake.py --out x', 'npx playwright test']) blocked(c, o);
  for (const c of ['scripts/heavy.sh pnpm test', 'scripts/heavy.sh .venv/bin/python -I tools/terrain/big_bake.py --out x',
    'pnpm test scripts/a.test.mjs', 'grep big_bake.py x', 'python tools/terrain/big_bake.py --help', 'HEAVY_HELD=1 pnpm test']) passes(c, o);
});

test('부하가 넘으면 코드 에이전트를 막고 다른 에이전트 · 여유 있을 때는 통과(프로젝트 규칙)', () => {
  const agent = (t, load, free) => guard.decide({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: t, prompt: 'x' }, cwd: tmp },
    { config: PROJECT, loadavg: () => load, memFree: () => free, branchOf: () => 'master' });
  assert.ok(agent('implementer', 12.5, 50).block);
  assert.ok(agent('implementer', 4, 29).block);
  assert.ok(!agent('implementer', 11, 31));
  assert.ok(!agent('designer', 20, 10));
});

test('갈래 · 서브에이전트의 메인만 쓰는 파일 쓰기는 막고 메인 master · 읽기는 통과(프로젝트 규칙)', () => {
  const edit = (file, o = {}) => guard.decide({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(tmp, file) }, cwd: tmp, ...o.input },
    { config: PROJECT, branchOf: () => o.branch || 'master', rootOf: () => tmp });
  assert.ok(edit('data/allow.json', { branch: 'wt-a' }).block);
  assert.ok(edit('data/judge/x.json', { input: { agent_id: 'a1' } }).block);
  assert.ok(!edit('data/allow.json'));
  assert.ok(!edit('data/other.json', { branch: 'wt-a' }));
  const o = { config: PROJECT, branch: 'wt-a', opts: { rootOf: () => tmp } };
  blocked('echo {} > data/allow.json', o);
  blocked('rm data/judge/x.json', o);
  passes('cat data/allow.json', o);
});

test('규칙 파일 off 로 일반 규칙을 끌 수 있다', () => {
  passes('pkill -f x', { config: { off: ['pkill-name'] } });
});

test('훅 실행: 막으면 끝 코드 2 와 고칠 길을 stderr 로, 깨진 입력은 막지 않는다', () => {
  const bin = path.join(__dirname, '..', 'bin', 'harness.js');
  const run = input => spawnSync('node', [bin, 'guard', 'pre'], { input, encoding: 'utf8', cwd: tmp });
  const r = run(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push -f' }, cwd: tmp }));
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /막음/);
  assert.strictEqual(run(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' }, cwd: tmp })).status, 0);
  assert.strictEqual(run('not json').status, 0);
});

test('끝날 때 알림: 안 올린 master 커밋은 한 번만 알린다(stop_hook_active 면 지나감)', () => {
  const r1 = guard.stop({ hook_event_name: 'Stop', cwd: tmp, session_id: 's' }, { unpushed: () => 2, servers: () => [] });
  assert.strictEqual(r1.decision, 'block');
  assert.match(r1.reason, /안 올린 master 커밋 2개/);
  assert.strictEqual(guard.stop({ hook_event_name: 'Stop', cwd: tmp, stop_hook_active: true }, { unpushed: () => 2, servers: () => [] }), null);
  assert.strictEqual(guard.stop({ hook_event_name: 'SubagentStop', cwd: tmp, session_id: 's' }, { unpushed: () => 2, servers: () => [] }), null);
  const r2 = guard.stop({ hook_event_name: 'SubagentStop', cwd: tmp, session_id: 's' }, { unpushed: () => 0, servers: () => [{ pid: 9, cmd: 'vite --port 5199' }] });
  assert.match(r2.reason, /PID 9/);
});

test('띄운 서버 기록: 이 세션이 띄운 것만 적는다', () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-state-'));
  const cfg = { servers: ['vite', 'wrangler'] };
  guard.post({ hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: 's1', cwd: tmp, tool_input: { command: 'pnpm exec vite --port 5199', run_in_background: true } }, { config: cfg, stateDir: state });
  guard.post({ hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: 's1', cwd: tmp, tool_input: { command: 'ls' } }, { config: cfg, stateDir: state });
  const rec = JSON.parse(fs.readFileSync(path.join(state, 's1.json'), 'utf8'));
  assert.strictEqual(rec.length, 1);
  assert.strictEqual(rec[0].key, 'vite');
});
