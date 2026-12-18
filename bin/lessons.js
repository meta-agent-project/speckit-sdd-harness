// 고침 장부(specs/lessons/ledger.jsonl). 줄 하나 = 버그 고침(fix) · 일하는 법(rule) · 안 정한 일(open) · 그럴듯하게 고친 곳(cover).
// 명령: for · add · check · due · count · summary · tidy. 프로젝트마다 다른 장치 풀이는 specs/lessons/resolvers.json 의 명령이 한다.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const DIR = 'specs/lessons';
const KINDS = ['fix', 'rule', 'open', 'cover'];
const STATES = ['live', 'replaced', 'gone', 'closed'];
const CERTAIN = ['확인', '짐작', '모름'];
const GUARDS = ['test', 'audit', 'route', 'spot', 'gate', 'none'];
const MAX = 90;
const COVER_MAX = { h: 0.3, w: 1 };
const MORE_DATA = '근거 자료 더 구하기';
const CARD = 12;

const sh = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 });
const gitOut = (cwd, ...a) => { const r = sh(cwd, 'git', a); return r.status === 0 ? r.stdout : null; };
const len = s => [...String(s)].length;
const cut = (s, n) => (len(s) > n ? [...s].slice(0, n - 1).join('') + '…' : s);
const isPath = t => /[\w-]\.[a-z]{1,5}$/i.test(t.split(':')[0]) && !/^(stage|data|item):/.test(t);
const pathOf = t => t.split(':')[0];

function parse(text, where = 'ledger') {
  const rows = [], errs = [];
  text.split('\n').forEach((s, i) => {
    if (!s.trim()) return;
    try { rows.push({ ...JSON.parse(s), _n: i + 1 }); } catch { errs.push(`${where}:${i + 1} JSON 이 깨졌어요`); }
  });
  return { rows, errs };
}

// 줄 모양 검사. 고침은 증상 · 뿌리 · 고친 법, 안 정한 일은 할 일 · 기한 · 정할 쪽, 교훈은 출처가 꼭 있다.
function validate(r) {
  const e = [], id = r.id || `줄 ${r._n}`;
  const bad = m => e.push(`${id}: ${m}`);
  if (!/^[\w.-]+$/.test(r.id || '')) bad('id 가 없거나 모양이 틀려요(영문 · 숫자 · - . _)');
  if (!KINDS.includes(r.kind)) bad(`kind 는 ${KINDS.join(' · ')}`);
  if (!STATES.includes(r.state)) bad(`state 는 ${STATES.join(' · ')}`);
  if (!CERTAIN.includes(r.certainty)) bad(`certainty 는 ${CERTAIN.join(' · ')}`);
  const need = { fix: ['sym', 'root', 'how'], open: ['sym', 'how'], rule: ['sym', 'src'], cover: ['sym', 'how'] }[r.kind] || [];
  for (const k of need) if (!r[k]) bad(`${k} 가 비었어요`);
  for (const k of ['sym', 'root', 'how']) if (r[k] && len(r[k]) > MAX) bad(`${k} 가 ${MAX}자를 넘어요(${len(r[k])}자). 긴 글은 src 로`);
  if (!Array.isArray(r.touch)) bad('touch 는 목록');
  if (!Array.isArray(r.scope) || !r.scope.length) bad('scope 가 비었어요');
  if (!Array.isArray(r.guard) || !r.guard.length) bad('guard 가 비었어요. 없으면 none:까닭');
  else for (const g of r.guard) if (!GUARDS.includes(String(g).split(':')[0]) || !String(g).includes(':')) bad(`guard ${g} 는 종류:이름(${GUARDS.join(' · ')})`);
  if (r.state === 'replaced' && !r.replaced) bad('replaced 줄은 무엇이 대신하는지(replaced) 적어요');
  if ((r.state === 'gone' || r.state === 'closed') && !(r.end && r.end.why && r.end.date && r.end.by)) bad(`${r.state} 줄은 end{why · date · by}`);
  if (r.kind === 'open' && r.state === 'live') {
    if (!/^\d+(\.\d+)*$/.test(r.due || '')) bad('기한 없는 open: due 에 판 이름(1.4.3)');
    if (!r.by) bad('open 줄은 정할 쪽(by)');
  }
  // 그럴듯하게 고친 곳은 뿌리 후보 · 기한 · 정할 쪽 · 사용자 확인("no" 또는 "날짜 무엇")을 꼭 적는다(009 T067 가)
  if (r.kind === 'cover') {
    if (!Array.isArray(r.roots) || !r.roots.length) bad('cover 줄 roots(뿌리 후보 목록)가 비었어요');
    if (!/^\d+(\.\d+)*$/.test(r.due || '')) bad('cover 줄 due 에 판 이름(1.4.3)');
    if (!r.by) bad('cover 줄은 정할 쪽(by)');
    if (!r.asked) bad('cover 줄 asked(사용자 확인)는 "no" 또는 "YYYY-MM-DD 무엇"');
    // 아주 작은 결함만 가린다: 높이 차 0.3m 밑 · 폭 1m 밑 · 걷기 · 차 지나가기에 영향 없음(뼈대 아님). 2026-12-17 최종 인터뷰
    const s = r.size || {};
    if (!(typeof s.h === 'number' && typeof s.w === 'number')) bad('cover 줄 size{h · w}(높이 차 · 폭 m)가 없어요');
    else if (!(s.h < COVER_MAX.h && s.w < COVER_MAX.w)) bad(`cover 는 높이 ${COVER_MAX.h}m 밑 · 폭 ${COVER_MAX.w}m 밑만. 큰 결함은 근거 자료를 더 구해 다시 고쳐요`);
    if (r.skeleton !== false || (r.scope || []).includes('skeleton')) bad('cover 는 skeleton:false 만. 뼈대(길 · 높이 · 걷기 · 건물 자리)는 덮지 않아요. 허용이 필요하면 open 줄');
  }
  if (r.allow !== undefined && (!Array.isArray(r.allow) || !r.allow.every(x => typeof x === 'string'))) bad('allow 는 no-worse 항목 이름 목록');
  // 뼈대 허용 줄은 open 으로만 받고 근거 자료부터 더 구한다
  if (r.kind === 'open' && Array.isArray(r.allow) && r.allow.length && !(r.roots || []).includes(MORE_DATA)) bad(`allow 가 있는 open 줄 roots 에 "${MORE_DATA}"를 넣어요`);
  if (Array.isArray(r.delayed) && r.delayed.length > 1) bad('미루기는 한 번. 정하거나 closed 로 닫아요');
  return e;
}

function ctx(args) {
  const root = (gitOut(process.cwd(), 'rev-parse', '--show-toplevel') || process.cwd()).trim();
  const file = path.resolve(root, opt(args, '--ledger') || `${DIR}/ledger.jsonl`);
  return { root, file, args };
}
function opt(args, name) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; }
function load(file) { return fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8'), path.basename(file)) : { rows: [], errs: [] }; }
const clean = r => { const { _n, ...o } = r; return o; };
const save = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, rows.map(r => JSON.stringify(clean(r))).join('\n') + (rows.length ? '\n' : ''));
};

// 시험 함수 본문. 파이썬 def 와 JS test('이름') · it('이름') 둘을 읽는다.
function fnBody(text, fn) {
  const L = text.split('\n');
  const esc = fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let i = L.findIndex(l => new RegExp(`^\\s*(async\\s+)?def ${esc}\\(`).test(l));
  if (i >= 0) {
    const ind = L[i].match(/^\s*/)[0].length, out = [];
    for (let j = i + 1; j < L.length; j++) {
      if (L[j].trim() && L[j].match(/^\s*/)[0].length <= ind) break;
      out.push(L[j]);
    }
    return out;
  }
  i = L.findIndex(l => l.includes(`'${fn}'`) || l.includes(`"${fn}"`) || l.includes(`\`${fn}\``));
  if (i < 0) return null;
  const out = [];
  let depth = 0, seen = false;
  for (let j = i; j < L.length; j++) {
    out.push(L[j]);
    for (const c of L[j]) { if (c === '{') { depth++; seen = true; } else if (c === '}') depth--; }
    if (seen && depth <= 0) break;
  }
  return out;
}
// 주석 · 설명 글 · 빈 줄을 뺀 코드 줄
function code(lines) {
  const out = [];
  let doc = false;
  for (let l of lines) {
    l = l.trim();
    const q = (l.match(/"""|'''/g) || []).length;
    if (doc) { if (q) doc = false; continue; }
    if (/^("""|''')/.test(l)) { if (q === 1) doc = true; continue; }
    l = l.replace(/\s{2,}(#|\/\/).*$/, '').trim();
    if (!l || l.startsWith('#') || l.startsWith('//')) continue;
    out.push(l);
  }
  return out;
}
const asserts = lines => code(lines).filter(l => /^(assert\b|expect\(|assert\.)/.test(l));

// 장치 풀이. test 는 하네스가, 나머지는 프로젝트 resolvers.json 의 명령이 {have, off} 로 답한다.
function resolver(root, rev) {
  const f = path.join(root, DIR, 'resolvers.json');
  const conf = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const cache = {}, files = {};
  const disk = p => (fs.existsSync(path.join(root, p)) ? fs.readFileSync(path.join(root, p), 'utf8') : null);
  const read = p => (p in files ? files[p] : (files[p] = rev ? show(root, rev, p) : disk(p)));
  return g => {
    const [kind, ...rest] = String(g).split(':');
    const name = rest.join(':');
    if (kind === 'none') return null;
    if (kind === 'test') {
      const [file, fn] = name.split('::');
      const text = read(file);
      if (text == null) return `시험 파일 없음 ${file}`;
      return fn && !fnBody(text, fn) ? `시험 함수 없음 ${name}` : null;
    }
    if (!conf[kind]) return `${kind} 풀이 없음(${DIR}/resolvers.json)`;
    if (!cache[kind]) {
      const r = spawnSync(conf[kind], { cwd: root, shell: true, encoding: 'utf8' });
      try { cache[kind] = JSON.parse(r.stdout); } catch { cache[kind] = { err: `${kind} 풀이 명령 실패: ${(r.stderr || '').trim().slice(0, 200)}` }; }
    }
    const c = cache[kind];
    if (c.err) return c.err;
    if ((c.off || []).includes(name)) return `${kind}:${name} 꺼짐`;
    return (c.have || []).includes(name) ? null : `${kind}:${name} 없음`;
  };
}

function range(root, spec) {
  if (spec.includes('..')) return spec.split('..');
  const mb = gitOut(root, 'merge-base', 'HEAD', spec);
  if (!mb) throw new Error(`갈래를 못 찾았어요: ${spec}`);
  return [mb.trim(), spec];
}
const shown = new Map();
const show = (root, rev, f) => {
  const k = `${rev}:${f}`;
  if (!shown.has(k)) shown.set(k, gitOut(root, 'show', k));
  return shown.get(k);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 시험 파일 통째를 가리키는 지킴(test:파일). 안 시험 하나가 약해져도 ② 가 못 잡는다(2026-12-17 183개 중 113개)
const wholeFile = g => String(g).startsWith('test:') && !String(g).includes('::');
const wholeMsg = (id, g) => `① ${id}: 새 시험 지킴이 파일 통째예요(${g}). 고침을 단언하는 함수로 ${g}::함수이름`;

// ② 지킴이 말없이 약해짐: 시험 함수 지움 · assert 빠짐 · 본문 바뀜, 닿는 파일 지움. 같은 갈래에서 줄을 바꿨으면 통과.
function weakened(root, base, head, rows, baseRows) {
  const out = [], prev = new Map(baseRows.map(r => [r.id, r]));
  for (const r of rows) {
    if (r.state !== 'live') continue;
    const b = prev.get(r.id);
    if (!b || b.state !== r.state || !same(b.guard, r.guard) || !same(b.touch, r.touch)) continue;
    for (const g of r.guard.filter(g => g.startsWith('test:'))) {
      const [file, fn] = g.slice(5).split('::');
      const old = show(root, base, file);
      if (old == null) continue;
      const now = show(root, head, file);
      if (now == null) { out.push(`② ${r.id}: 지킴 시험 파일 지워짐 ${file}`); continue; }
      if (!fn) continue; // 파일 통째 지킴은 파일 지움만 본다(assert 하나에 줄 여럿이 걸리는 헛걸림)
      const ob = fnBody(old, fn);
      if (!ob) continue;
      const nb = fnBody(now, fn);
      if (!nb) { out.push(`② ${r.id}: 지킴 시험 지워짐 ${g.slice(5)}`); continue; }
      const na = new Set(asserts(nb)), lost = asserts(ob).filter(a => !na.has(a));
      if (lost.length) out.push(`② ${r.id}: 지킴 시험 assert ${lost.length}줄 빠짐 ${g.slice(5)} (${cut(lost[0], 60)})`);
      else if (!same(code(ob), code(nb))) out.push(`② ${r.id}: 지킴 시험 본문 바뀜 ${g.slice(5)}`);
    }
    for (const t of r.touch.filter(isPath)) {
      const f = pathOf(t);
      if (show(root, base, f) != null && show(root, head, f) == null) out.push(`② ${r.id}: 닿는 파일 지워짐 ${f}. touch 를 옮기거나 replaced · gone 으로`);
    }
  }
  return out;
}

// ③ 쓰기 빠짐: fix 커밋에 장부 줄 · again 이 없음, tasks 남은 일이 늘었는데 open 줄이 덜 늚
function missing(root, base, head, rows, baseRows) {
  const out = [], prev = new Map(baseRows.map(r => [r.id, r]));
  const added = rows.filter(r => !prev.has(r.id));
  const againGrew = rows.some(r => prev.has(r.id) && (r.again || []).length > (prev.get(r.id).again || []).length);
  const fixes = (gitOut(root, 'log', '--format=%s', `${base}..${head}`) || '').split('\n').filter(s => /^fix[(:!]/.test(s));
  if (fixes.length && !added.length && !againGrew) out.push(`③ fix 커밋 ${fixes.length}개에 장부 줄도 again 도 없어요: ${cut(fixes[0], 60)}`);
  const diff = gitOut(root, 'diff', '-U0', base, head, '--', 'specs/*/tasks.md') || '';
  const plus = diff.split('\n').filter(l => /^\+[^+]/.test(l) && /남은 일/.test(l)).length;
  const minus = diff.split('\n').filter(l => /^-[^-]/.test(l) && /남은 일/.test(l)).length;
  const opens = added.filter(r => r.kind === 'open').length;
  if (plus - minus > opens) out.push(`③ tasks 남은 일 줄이 ${plus - minus}개 늘었는데 새 open 줄은 ${opens}개예요(due · by 필수)`);
  for (const r of rows) {
    const was = new Set((prev.get(r.id) || {}).guard || []);
    for (const g of (r.guard || []).filter(g => wholeFile(g) && !was.has(g))) out.push(wholeMsg(r.id, g));
  }
  for (const r of added) if (r.kind === 'fix' && r.state === 'live' && (r.scope || []).includes('skeleton') && !r.debt && r.guard.every(g => g.startsWith('none:'))) {
    out.push(`① ${r.id}: 새 뼈대(skeleton) 고침에 장치가 없어요. 재현 시험을 guard 에`);
  }
  // 새로 더한 짐작 · 모름 줄은 다음 차례가 보이게 적는다. 옛 줄은 묻지 않는다(늘지만 않으면 통과)
  for (const r of added) if (r.state === 'live') {
    const roots = Array.isArray(r.roots) && r.roots.length;
    if (r.kind === 'fix' && r.certainty === '짐작' && !(roots && r.due)) out.push(`③ ${r.id}: 짐작 원인 고침에 roots(뿌리 후보) · due(확인할 판)가 없어요`);
    if (r.kind === 'open' && r.certainty === '모름' && !r.photo && !roots) out.push(`③ ${r.id}: 원인 모름 open 에 photo(사진첩 자리) 도 roots 도 없어요`);
  }
  return out;
}

function check(c) {
  const t0 = Date.now();
  const spec = opt(c.args, '--diff');
  const span = spec ? range(c.root, spec) : null;
  // --diff 면 갈래(head) 쪽 장부로 본다. safe-merge 는 master 작업 폴더에서 돌아 파일을 읽으면 갈래가 고친 줄을 못 본다
  const { rows, errs } = span && !opt(c.args, '--ledger') ? parse(show(c.root, span[1], path.relative(c.root, c.file)) || '', path.basename(c.file)) : load(c.file);
  const out = [...errs];
  const seen = new Map();
  for (const r of rows) {
    if (seen.has(r.id)) out.push(`겹친 id ${r.id} (줄 ${seen.get(r.id)} · ${r._n})`);
    else seen.set(r.id, r._n);
    out.push(...validate(r));
  }
  const why = resolver(c.root, span && span[1]);
  for (const r of rows) if (r.state === 'live' && Array.isArray(r.guard)) {
    for (const g of r.guard) { const w = why(g); if (w) out.push(`① ${r.id}: ${w}`); }
  }
  if (span) {
    const [base, head] = span;
    const rel = path.relative(c.root, c.file);
    const baseText = opt(c.args, '--ledger') ? fs.readFileSync(c.file, 'utf8') : show(c.root, base, rel) || '';
    const headText = opt(c.args, '--ledger') ? fs.readFileSync(c.file, 'utf8') : show(c.root, head, rel) || '';
    const hr = parse(headText).rows, br = parse(baseText).rows;
    out.push(...weakened(c.root, base, head, hr, br), ...missing(c.root, base, head, hr, br));
  }
  const s = ((Date.now() - t0) / 1000).toFixed(1);
  const whole = rows.filter(r => r.state === 'live' && (r.guard || []).some(wholeFile));
  if (whole.length) console.log(`경고: 옛 줄 지킴 파일 통째 ${whole.length}줄(${whole.slice(0, 5).map(r => r.id).join(', ')}${whole.length > 5 ? ' …' : ''}). 막지는 않아요. 고칠 때 ::함수이름으로`);
  if (out.length) {
    console.log(`장부 거절 ${out.length}건 (${rows.length}줄, ${s}초)\n${out.map(x => `- ${x}`).join('\n')}`);
    console.log('고치기: ① 장치 이름을 고치거나 줄을 gone(까닭 · 날 · by) ② 지킴을 바꿨으면 그 줄 state · guard 도 같은 갈래에서 ③ lessons add');
    process.exitCode = 1;
  } else console.log(`장부 통과 ${rows.length}줄 (${s}초)`);
}

// 닿는 줄 찾기: 파일 · 단계 · 점검 항목
function touching(rows, q) {
  return rows.filter(r => {
    const t = r.touch || [], g = r.guard || [];
    if (q.paths.some(p => t.some(x => { const f = pathOf(x); return f === p || p.endsWith('/' + f) || f.endsWith('/' + p); }))) return true;
    if (q.stage && t.includes(`stage:${q.stage}`)) return true;
    return !!q.item && (g.includes(`audit:${q.item}`) || t.includes(`item:${q.item}`) || (r.num && q.item in r.num));
  });
}
const rank = r => ((r.kind === 'open' || r.kind === 'cover') && r.state === 'live' ? 0 : (r.again || []).length ? 1 : r.state === 'gone' ? 2 : 3);

function forCmd(c) {
  const a = c.args, paths = (opt(a, '--paths') || '').split(',').filter(Boolean);
  const spec = opt(a, '--diff');
  if (spec) { const [b, h] = range(c.root, spec); paths.push(...(gitOut(c.root, 'diff', '--name-only', b, h) || '').split('\n').filter(Boolean)); }
  // 옵션 없이 준 파일 이름도 닿는 파일로 읽는다. 조용히 0줄을 내지 않는다(2026-12-17)
  const VAL = ['--paths', '--diff', '--stage', '--item', '--kind', '--ledger'];
  paths.push(...a.filter((x, i) => !x.startsWith('--') && !VAL.includes(a[i - 1])));
  if (!paths.length && !opt(a, '--stage') && !opt(a, '--item')) { console.error('lessons for: --paths · --diff · --stage · --item 중 하나가 필요해요'); process.exitCode = 2; return; }
  let rows = load(c.file).rows;
  if (a.includes('--all')) rows = rows.concat(load(path.join(path.dirname(c.file), 'old.jsonl')).rows);
  const kinds = opt(a, '--kind');
  if (kinds) rows = rows.filter(r => kinds.split(',').includes(r.kind));
  const hit = touching(rows, { paths, stage: opt(a, '--stage'), item: opt(a, '--item') })
    .map((r, i) => ({ r, i })).sort((x, y) => rank(x.r) - rank(y.r) || (y.r.again || []).length - (x.r.again || []).length || y.r._n - x.r._n);
  const fixOut = paths.length ? (gitOut(c.root, 'log', '--format=%s', '-E', '--grep', '^fix[(:!]', '--', ...paths) || '').split('\n').filter(Boolean).length : 0;
  const tail = fixOut ? 1 : 0;
  const room = CARD - 1 - tail - (hit.length > CARD - 1 - tail ? 1 : 0);
  const lines = [`고침 장부: 닿는 줄 ${hit.length}개 (open → again → 사라짐 → 나머지)`];
  for (const { r } of hit.slice(0, room)) {
    const g = (r.guard || [])[0] || '';
    lines.push(cut(`- [${r.kind}·${r.state}${r.due ? ` 기한 ${r.due}` : ''}${(r.again || []).length ? ` again ${r.again.length}` : ''}] ${r.id}: ${r.sym} → ${r.how || ''} | ${g}`, 200));
  }
  if (hit.length > room) lines.push(`- 외 ${hit.length - room}줄 (lessons for ... 로 좁히거나 --kind)`);
  if (tail) lines.push(`- 이 파일들의 fix 커밋 ${fixOut}개(git log --grep '^fix' -- 파일). 장부 밖이면 필요한 것만 lessons add`);
  console.log(lines.join('\n'));
}

function add(c) {
  const a = c.args;
  const { rows } = load(c.file);
  const ai = a.indexOf('--again');
  if (ai >= 0) {
    const id = a[ai + 1], note = a[ai + 2];
    const r = rows.find(x => x.id === id);
    if (!r || !note) throw new Error('쓰는 법: lessons add --again <id> "<날짜 커밋 · 무엇>"');
    r.again = [...(r.again || []), note];
    save(c.file, rows);
    console.log(`${id} again ${r.again.length}번째.${r.again.length >= 2 ? ' 뿌리가 안 고쳐졌어요. 원인 찾기(designer)로 넘겨요' : ''}`);
    return;
  }
  const json = a.find(x => x.trim().startsWith('{'));
  if (!json) throw new Error("쓰는 법: lessons add '<한 줄 JSON>' | lessons add --again <id> \"<무엇>\"");
  const r = JSON.parse(json);
  const errs = validate(r);
  for (const g of (Array.isArray(r.guard) ? r.guard : []).filter(wholeFile)) errs.push(wholeMsg(r.id, g).slice(2));
  if (rows.some(x => x.id === r.id)) errs.push(`겹친 id ${r.id}`);
  if (errs.length) { console.log(errs.map(e => `- ${e}`).join('\n')); process.exitCode = 1; return; }
  const near = touching(rows.filter(x => x.state === 'live'), { paths: (r.touch || []).filter(isPath).map(pathOf) });
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  fs.appendFileSync(c.file, JSON.stringify(r) + '\n');
  console.log(`더함 ${r.id}`);
  if (near.length) console.log(`같은 파일을 쥔 줄: ${near.slice(0, 5).map(x => x.id).join(', ')}. 같은 뿌리면 이 줄 대신 lessons add --again <id>`);
}

const verLE = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return true;
};
// 기한이 그 판까지인 줄: 안 정한 일(open)과 그럴듯하게 고친 곳(cover)
const overdue = (rows, v) => rows.filter(r => (r.kind === 'open' || r.kind === 'cover') && r.state === 'live' && r.due && verLE(r.due, v));
function due(c) {
  const v = opt(c.args, '--ver');
  if (!v) throw new Error('쓰는 법: lessons due --ver <판>');
  const hit = overdue(load(c.file).rows, v);
  console.log(hit.length ? `${v} 까지 정할 open · cover ${hit.length}줄\n${hit.map(r => `- [기한 ${r.due} · ${r.by}] ${r.id}: ${r.how}`).join('\n')}` : `${v} 까지 정할 open 없음`);
  if (hit.length) process.exitCode = 1;
}

// 수 세기. 합치기 · 배포 관문이 앞 판과 견준다(늘지만 않으면 통과)
function counts(rows, v) {
  const live = rows.filter(r => r.state === 'live');
  return {
    cover: live.filter(r => r.kind === 'cover').length,
    guess: live.filter(r => r.certainty === '짐작').length,
    none: live.filter(r => (r.guard || []).every(g => String(g).startsWith('none:'))).length,
    overdue: v ? overdue(rows, v).length : 0,
  };
}
function count(c) {
  const n = counts(load(c.file).rows, opt(c.args, '--ver'));
  console.log(c.args.includes('--json') ? JSON.stringify(n) : `그럴듯하게(cover) ${n.cover} · 짐작 ${n.guess} · 장치 없음 ${n.none} · 기한 지난 ${n.overdue}`);
}

function summary(c) {
  const rows = load(c.file).rows;
  const groups = new Map();
  for (const r of rows) {
    const g = r.id.split('-')[0], k = `${r.kind} ${r.state}`;
    if (!groups.has(g)) groups.set(g, new Map());
    groups.get(g).set(k, (groups.get(g).get(k) || 0) + 1);
  }
  const order = ['fix live', 'fix replaced', 'fix gone', 'fix closed', 'open live', 'open closed', 'cover live', 'cover closed', 'rule live'];
  const out = [`고침 장부 ${rows.length}줄`];
  for (const [g, m] of groups) {
    const ks = [...m.keys()].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
    out.push(`- ${g} ${[...m.values()].reduce((a, b) => a + b, 0)}줄: ${ks.map(k => `${k} ${m.get(k)}`).join(' · ')}`);
  }
  const live = rows.filter(r => r.state === 'live');
  const levels = {};
  for (const r of live) if (r.level) levels[r.level] = (levels[r.level] || 0) + 1;
  if (Object.keys(levels).length) out.push(`- 장치 정도(조사 값): ${Object.entries(levels).map(([k, n]) => `${k} ${n}`).join(' · ')}`);
  const none = live.filter(r => (r.guard || []).every(g => g.startsWith('none:')));
  out.push(`- 장치 없음(none 만) 살아 있는 줄 ${none.length}, 그 가운데 옮겨 온 빚(debt) ${none.filter(r => r.debt).length}`);
  out.push(`- 그럴듯하게(cover) ${live.filter(r => r.kind === 'cover').length}, 짐작 원인 ${live.filter(r => r.certainty === '짐작').length}`);
  const opens = live.filter(r => r.kind === 'open');
  const byDue = {};
  for (const r of opens) byDue[r.due] = (byDue[r.due] || 0) + 1;
  out.push(`- open ${opens.length}줄 기한별: ${Object.entries(byDue).map(([k, n]) => `${k} ${n}`).join(' · ') || '없음'}`);
  const again = rows.filter(r => (r.again || []).length).sort((a, b) => b.again.length - a.again.length).slice(0, 5);
  if (again.length) out.push(`- again 많은 뿌리: ${again.map(r => `${r.id} ${r.again.length}`).join(', ')}`);
  console.log(out.slice(0, 40).join('\n'));
}

function tidy(c) {
  const { rows } = load(c.file);
  const dead = r => r.state !== 'live' && (r.touch || []).filter(isPath).length > 0
    && (r.touch || []).filter(isPath).every(t => !fs.existsSync(path.join(c.root, pathOf(t))));
  const move = rows.filter(dead);
  if (move.length) {
    const old = path.join(path.dirname(c.file), 'old.jsonl');
    fs.appendFileSync(old, move.map(r => JSON.stringify(clean(r))).join('\n') + '\n');
    save(c.file, rows.filter(r => !dead(r)));
  }
  console.log(`옮김 ${move.length}줄 → old.jsonl${move.length ? `: ${move.map(r => r.id).join(', ')}` : ''}`);
}

function main(args) {
  const [sub, ...rest] = args;
  const c = ctx(rest);
  const run = { for: forCmd, add, check, due, count, summary, tidy }[sub];
  if (!run) {
    console.log([
      '사용법: harness lessons <명령>  (장부 specs/lessons/ledger.jsonl, --ledger 로 바꿈)',
      '  for --paths a,b | --diff <갈래|a..b> | --stage 이름 | --item 항목 [--kind fix,open] [--all]  닿는 줄 카드(12줄 안)',
      "  add '<한 줄 JSON>' | add --again <id> \"<날짜 커밋 · 무엇>\"",
      '  check [--diff <갈래|a..b>]   거절 셋: ① 장치 없음 · 꺼짐 ② 지킴이 말없이 약해짐 ③ 쓰기 빠짐',
      '  due --ver <판>               그 판까지 정할 open · cover (있으면 끝 코드 1)',
      '  count [--json] [--ver <판>]  cover · 짐작 · 장치 없음 · 기한 지난 수',
      '  summary                      한 장 요약',
      '  tidy                         닿는 파일이 다 없어진 닫힌 줄을 old.jsonl 로',
    ].join('\n'));
    return;
  }
  run(c);
}

module.exports = { main, parse, validate, fnBody, code, asserts };

// 직접 불러도 돈다(node bin/lessons.js check). 전에는 아무 말 없이 끝나 통과로 잘못 읽혔다(2026-12-17)
if (require.main === module) main(process.argv.slice(2));
