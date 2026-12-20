// 명령 막는 훅(Claude Code PreToolUse · PostToolUse · Stop). 사용법: speckit-harness guard pre|post|stop  (입력은 훅 JSON 을 stdin 으로)
// 일반 규칙(강제 푸시 · 이름으로 끄기 · 링크 끝 빗금 rm)은 여기 있고, 프로젝트 규칙은 <저장소>/.claude/guard-rules.json 이 준다.
// 막을 때는 끝 코드 2 와 고칠 길 한 줄을 stderr 로 낸다. 입력이 깨졌거나 훅이 고장 나면 막지 않는다(일을 멈추지 않는다).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const base = p => path.basename(String(p || ''));
const SHELLS = ['sh', 'bash', 'zsh'];
const WRAPPERS = ['sudo', 'command', 'exec', 'nohup', 'time', 'builtin', 'caffeinate'];
const READERS = ['grep', 'rg', 'cat', 'head', 'tail', 'less', 'more', 'sed', 'awk', 'ls', 'echo', 'printf', 'wc', 'find', 'git', 'diff',
  'jq', 'file', 'stat', 'which', 'type', 'open', 'code', 'vim', 'nano', 'test', '[', 'true', 'false'];

// ---------------- 쪼개기 ----------------

// heredoc 본문은 명령이 아니다. 끝 줄까지 지운다
function stripHeredocs(s) {
  const out = [];
  let term = null;
  for (const line of s.split('\n')) {
    if (term) { if (line.replace(/^\t+/, '').trim() === term) term = null; continue; }
    out.push(line);
    const m = line.match(/(?<!<)<<-?(?!<)\s*(['"]?)([A-Za-z_]\w*)\1/);
    if (m) term = m[2];
  }
  return out.join('\n');
}

// 셸 낱말로 자른다. 따옴표 속은 낱말 하나(명령이 아니다). 나눔표 · 넘김표는 따로 둔다
function tokenize(s) {
  const toks = [];
  let cur = null;
  const push = () => { if (cur !== null) { toks.push({ t: 'w', v: cur }); cur = null; } };
  const op = v => { push(); toks.push({ t: 'op', v }); };
  for (let i = 0; i < s.length;) {
    const c = s[i], n = s[i + 1];
    if (c === "'") { const j = s.indexOf("'", i + 1); const e = j < 0 ? s.length : j; cur = (cur ?? '') + s.slice(i + 1, e); i = e + 1; continue; }
    if (c === '"') {
      let j = i + 1, v = '';
      while (j < s.length && s[j] !== '"') { if (s[j] === '\\' && j + 1 < s.length) { v += s[j + 1]; j += 2; } else { v += s[j]; j++; } }
      cur = (cur ?? '') + v; i = j + 1; continue;
    }
    if (c === '\\') { if (n === '\n') { i += 2; continue; } cur = (cur ?? '') + (n ?? ''); i += 2; continue; }
    if (c === '$' && n === '(') {
      let d = 0, j = i + 1;
      for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; }
      cur = (cur ?? '') + s.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === '`') { const j = s.indexOf('`', i + 1); const e = j < 0 ? s.length : j; cur = (cur ?? '') + s.slice(i, e + 1); i = e + 1; continue; }
    if (c === '#' && cur === null) { const j = s.indexOf('\n', i); i = j < 0 ? s.length : j; continue; }
    if (c === ' ' || c === '\t') { push(); i++; continue; }
    if ((c === '&' && n === '&') || (c === '|' && n === '|')) { op(c + n); i += 2; continue; }
    if (c === '&' && n === '>') { push(); toks.push({ t: 'redir', v: '>' }); i += s[i + 2] === '>' ? 3 : 2; continue; }
    if (c === '>' || (c === '<' && n !== '<')) {
      if (cur !== null && /^\d$/.test(cur)) cur = null; else push();
      let j = i + 1;
      if (s[j] === '>') j++;
      if (s[j] === '&') { j++; while (/[\d-]/.test(s[j] || '')) j++; i = j; continue; } // 2>&1 같은 짝 넘김
      toks.push({ t: c === '>' ? 'redir' : 'rin', v: c }); i = j; continue;
    }
    if (c === '<' && n === '<') { push(); i += s[i + 2] === '<' ? 3 : 2; toks.push({ t: 'rin', v: '<<' }); continue; }
    if (c === ';' || c === '|' || c === '&' || c === '\n' || c === '(' || c === ')' || c === '{' && cur === null || c === '}' && cur === null) { op(c); i++; continue; }
    cur = (cur ?? '') + c; i++;
  }
  push();
  return toks;
}

// 명령 조각 목록. 조각마다 argv · 넘김 대상 · 앞 나눔표
function parse(cmd) {
  const toks = tokenize(stripHeredocs(String(cmd || '')));
  const segs = [];
  let seg = { argv: [], redirects: [], sep: null };
  let want = null;
  const flush = sep => { if (seg.argv.length || seg.redirects.length) segs.push(seg); seg = { argv: [], redirects: [], sep }; };
  for (const t of toks) {
    if (t.t === 'op') { flush(t.v); want = null; continue; }
    if (t.t === 'redir' || t.t === 'rin') { want = t.t; continue; }
    if (want === 'redir') { seg.redirects.push(t.v); want = null; continue; }
    if (want === 'rin') { want = null; continue; }
    seg.argv.push(t.v);
  }
  flush(null);
  return segs;
}

// 앞 환경 값 · sudo · nohup 같은 감싸개를 벗긴다
function unwrap(argv) {
  let a = [...argv];
  const env = {};
  for (let k = 0; k < 10; k++) {
    while (a.length && /^[A-Za-z_]\w*=/.test(a[0])) { const i = a[0].indexOf('='); env[a[0].slice(0, i)] = a[0].slice(i + 1); a.shift(); }
    const b = base(a[0]);
    if (WRAPPERS.includes(b) || b === 'env') { a.shift(); while (a[0] && a[0].startsWith('-')) a.shift(); continue; }
    if (b === 'timeout' || b === 'nice') { a.shift(); while (a[0] && a[0].startsWith('-')) a.shift(); if (b === 'timeout' && a[0]) a.shift(); continue; }
    break;
  }
  return { argv: a, env };
}

// 조각마다 cwd(cd 를 따라감)를 붙여 펼친다. sh -c "…" 속도 펼친다
function expand(cmd, cwd, depth = 0) {
  const out = [];
  let here = cwd;
  for (const s of parse(cmd)) {
    const { argv, env } = unwrap(s.argv);
    const b = base(argv[0]);
    if ((b === 'cd' || b === 'pushd') && argv[1] && argv[1] !== '-') {
      here = path.resolve(here, argv[1].replace(/^~(?=\/|$)/, os.homedir()));
      continue;
    }
    const ci = argv.findIndex((x, i) => i > 0 && /^-[a-z]*c$/.test(x));
    if (SHELLS.includes(b) && ci > 0 && argv[ci + 1] && depth < 3) { out.push(...expand(argv[ci + 1], here, depth + 1)); continue; }
    out.push({ argv, env, redirects: s.redirects, cwd: here });
  }
  return out;
}

// ---------------- 도우미 ----------------

function gitArgs(argv, cwd) {
  let i = 1, c = cwd;
  while (i < argv.length && argv[i].startsWith('-')) {
    const o = argv[i];
    if (o === '-C') { c = path.resolve(c, argv[i + 1] || ''); i += 2; continue; }
    if (['-c', '--git-dir', '--work-tree', '--namespace'].includes(o)) { i += 2; continue; }
    i++;
  }
  return { sub: argv[i], args: argv.slice(i + 1), cwd: c };
}
const shortFlags = args => args.filter(a => /^-[A-Za-z0-9]/.test(a)).map(a => a.slice(1)).join('');
const positional = args => { const out = []; let rest = false; for (const a of args) { if (rest || !a.startsWith('-')) out.push(a); else if (a === '--') rest = true; } return out; };
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

function gitOut(cwd, ...args) {
  try {
    const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', timeout: 3000 });
    return r.status === 0 ? r.stdout.trim() : null;
  } catch { return null; }
}
const realBranchOf = cwd => gitOut(cwd, 'rev-parse', '--abbrev-ref', 'HEAD');
const realRootOf = cwd => gitOut(cwd, 'rev-parse', '--show-toplevel');
function realMemFree() {
  try {
    const r = spawnSync('memory_pressure', ['-Q'], { encoding: 'utf8', timeout: 3000 });
    const m = (r.stdout || '').match(/free percentage:\s*(\d+)%/);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}

// ---------------- 규칙 ----------------

const msgOf = (r, fallback) => r.msg || fallback;

const KINDS = {
  // 일반: 강제 푸시
  'git-push-force': (r, s) => {
    if (base(s.argv[0]) !== 'git') return null;
    const g = gitArgs(s.argv, s.cwd);
    if (g.sub !== 'push') return null;
    const hit = g.args.some(a => /^--force(-with-lease)?(=.*)?$/.test(a) || a === '--mirror' || (/^-[A-Za-z]+$/.test(a) && a.includes('f')))
      || positional(g.args).slice(1).some(a => a.startsWith('+'));
    return hit ? msgOf(r, '강제 푸시는 하지 않아요. 원격과 갈라졌으면 받아서 합친 뒤 보통 푸시로 올려요') : null;
  },
  // 일반: 이름으로 끄기
  'pkill-name': (r, s) => {
    const b = base(s.argv[0]);
    if (b === 'killall') return msgOf(r, '이름으로 끄면 다른 갈래 일까지 꺼요. ps 로 PID 를 찾아 kill <PID> 로 꺼요');
    if (b === 'pkill' && s.argv.slice(1).some(a => a === '--full' || (/^-[A-Za-z]+$/.test(a) && a.includes('f'))))
      return msgOf(r, 'pkill -f 는 이름이 같은 다른 갈래 일까지 꺼요. ps 로 PID 를 찾아 kill <PID> 로 꺼요');
    return null;
  },
  // 일반: 링크 끝 빗금 rm(원본 폴더를 비운다)
  'rm-link-slash': (r, s) => {
    if (base(s.argv[0]) !== 'rm') return null;
    for (const a of positional(s.argv.slice(1))) {
      const m = a.match(/^(.*[^/])(\/|\/\*|\/\.)$/);
      if (m && isLink(path.resolve(s.cwd, m[1]))) return msgOf(r, `${m[1]} 은 링크예요. 끝 빗금 rm 은 원본을 비워요. unlink ${m[1]} 로 떼요`);
    }
    return null;
  },
  // 프로젝트: 올려도 되는 원격 갈래
  'git-push-refs': (r, s, d) => {
    if (base(s.argv[0]) !== 'git') return null;
    const g = gitArgs(s.argv, s.cwd);
    if (g.sub !== 'push') return null;
    const args = [];
    for (let i = 0; i < g.args.length; i++) { const a = g.args[i]; if (['-o', '--push-option', '--repo', '--receive-pack', '--exec'].includes(a)) { i++; continue; } args.push(a); }
    if (args.some(a => ['--all', '--mirror', '--branches'].includes(a))) return msgOf(r, '갈래를 모두 올리지 않아요');
    const del = args.some(a => a === '--delete' || /^-[A-Za-z]*d[A-Za-z]*$/.test(a));
    const pos = positional(args).slice(1);
    const allow = (r.allow || []).map(x => new RegExp(x));
    const ok = ref => allow.some(x => x.test(ref));
    const strip = ref => ref.replace(/^\+/, '').replace(/^refs\/(heads|tags)\//, '');
    const dests = [];
    if (!pos.length) { if (args.includes('--tags')) return null; dests.push(d.branchOf(g.cwd) || '?'); }
    for (const p of pos) {
      const [src, dst] = p.includes(':') ? p.split(':') : [p, null];
      if (p.includes(':') && !dst) return msgOf(r, '원격 갈래를 지우지 않아요');
      dests.push(strip(dst ?? (strip(src) === 'HEAD' ? d.branchOf(g.cwd) || 'HEAD' : src)));
    }
    if (del) return msgOf(r, '원격 갈래를 지우지 않아요');
    const bad = dests.filter(x => !ok(x));
    return bad.length ? `${msgOf(r, '이 갈래는 올리지 않아요')} (${bad.join(', ')})` : null;
  },
  // 프로젝트: 이 갈래에서 git merge 금지(합치기 도구로)
  'git-merge-on': (r, s, d) => {
    if (base(s.argv[0]) !== 'git') return null;
    const g = gitArgs(s.argv, s.cwd);
    if (g.sub !== 'merge' || g.args.some(a => ['--abort', '--continue', '--quit'].includes(a))) return null;
    return (r.branches || []).includes(d.branchOf(g.cwd)) ? msgOf(r, '이 갈래에서는 git merge 대신 합치기 도구를 써요') : null;
  },
  // 프로젝트: 명령 · 옵션 · 인자 꼴
  argv: (r, s) => {
    if (base(s.argv[0]) !== r.cmd) return null;
    const args = s.argv.slice(1), f = shortFlags(args);
    if (r.flagsAny && ![...r.flagsAny].some(x => f.includes(x))) return null;
    if (r.flagsNone && [...r.flagsNone].some(x => f.includes(x))) return null;
    if (r.argRe && !positional(args).some(a => new RegExp(r.argRe).test(a))) return null;
    return msgOf(r, `${r.cmd} 꼴이 막혀 있어요`);
  },
  // 프로젝트: 무거운 명령은 감싸개로
  'needs-wrapper': (r, s) => {
    const b = base(s.argv[0]);
    if (!b || b === r.wrapper || READERS.includes(b) || (r.skipEnv && s.env[r.skipEnv])) return null;
    const line = [b, ...s.argv.slice(1)].join(' ');
    return (r.re || []).some(x => new RegExp(x).test(line)) ? msgOf(r, `무거운 명령은 ${r.wrapper} 로 감싸요`) : null;
  },
};

// 프로젝트 · 일반 규칙 목록
const DEFAULTS = [{ id: 'force-push', kind: 'git-push-force' }, { id: 'pkill-name', kind: 'pkill-name' }, { id: 'rm-link-slash', kind: 'rm-link-slash' }];
const rulesOf = cfg => [...DEFAULTS, ...(cfg.rules || [])].filter(r => !(cfg.off || []).includes(r.id));

function protectHit(r, file, d, agentId) {
  const root = d.rootOf(path.dirname(file));
  if (!root) return false;
  const rel = path.relative(root, file).split(path.sep).join('/');
  if (!(r.paths || []).some(p => (p.endsWith('/') ? rel.startsWith(p) : rel === p))) return false;
  return Boolean(agentId) || d.branchOf(root) !== (r.mainBranch || 'master');
}
const PROTECT_MSG = '메인만 쓰는 파일이에요. 갈래 · 서브에이전트는 바꿀 후보만 보고해요';

function decide(input, deps = {}) {
  const d = { config: {}, branchOf: realBranchOf, rootOf: realRootOf, loadavg: () => os.loadavg()[0], memFree: realMemFree, ...deps };
  const rules = rulesOf(d.config || {});
  const cwd = input.cwd || process.cwd();
  const ti = input.tool_input || {};
  const tool = input.tool_name;
  const out = (r, msg) => ({ block: (r.mode || 'block') === 'block', id: r.id, msg });
  if (tool === 'Bash') {
    for (const s of expand(ti.command, cwd)) {
      for (const r of rules) {
        if (r.kind === 'protect') {
          const b = base(s.argv[0]);
          const targets = [...s.redirects];
          if (['rm', 'unlink', 'truncate'].includes(b)) targets.push(...positional(s.argv.slice(1)));
          if (['mv', 'cp', 'install'].includes(b)) targets.push(...positional(s.argv.slice(1)).slice(-1));
          if (b === 'tee') targets.push(...positional(s.argv.slice(1)));
          const hit = targets.find(t => protectHit(r, path.resolve(s.cwd, t), d, input.agent_id));
          if (hit) return out(r, msgOf(r, PROTECT_MSG) + ` (${hit})`);
          continue;
        }
        const k = KINDS[r.kind];
        const m = k && k(r, s, d);
        if (m) return out(r, m);
      }
    }
    return null;
  }
  if (tool === 'Agent' || tool === 'Task') {
    for (const r of rules.filter(x => x.kind === 'agent-load')) {
      if (!(r.agents || []).includes(ti.subagent_type)) continue;
      const load = d.loadavg(), free = d.memFree();
      if (load >= (r.maxLoad ?? Infinity) || (free != null && free <= (r.minFreePct ?? -1)))
        return out(r, msgOf(r, `코드 에이전트는 부하 ${r.maxLoad} 밑 · 메모리 여유 ${r.minFreePct}% 넘을 때만 더 띄워요(지금 부하 ${load.toFixed(1)} · 여유 ${free ?? '?'}%). 도는 일이 끝나면 다시 띄워요`));
    }
    return null;
  }
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const file = ti.file_path || ti.notebook_path;
    if (!file) return null;
    for (const r of rules.filter(x => x.kind === 'protect'))
      if (protectHit(r, path.resolve(cwd, file), d, input.agent_id)) return out(r, msgOf(r, PROTECT_MSG));
  }
  return null;
}

// ---------------- 띄운 서버 기록 · 끝날 때 알림 ----------------

const STATE = path.join(os.tmpdir(), 'harness-guard');
const stateFile = (dir, sid) => path.join(dir, `${String(sid || 'none').replace(/[^\w.-]/g, '_')}.json`);
const readState = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };

function post(input, deps = {}) {
  const d = { config: {}, stateDir: STATE, ...deps };
  if (input.tool_name !== 'Bash') return;
  const ti = input.tool_input || {};
  const cmd = String(ti.command || '');
  const bg = ti.run_in_background || /(^|[^&])&\s*$/m.test(cmd) || /\bnohup\b/.test(cmd);
  if (!bg) return;
  const key = (d.config.servers || []).find(k => expand(cmd, input.cwd || process.cwd()).some(s => new RegExp(k).test(s.argv.join(' '))));
  if (!key) return;
  fs.mkdirSync(d.stateDir, { recursive: true });
  const f = stateFile(d.stateDir, input.session_id);
  const rows = readState(f);
  rows.push({ key, cmd: cmd.slice(0, 200), cwd: input.cwd, at: Date.now() });
  fs.writeFileSync(f, JSON.stringify(rows));
}

// 이 세션이 띄운 서버 가운데 아직 도는 것(명령 낱말 · 띄운 뒤 시작 · 같은 작업 폴더)
function realServers(input, stateDir = STATE) {
  const rows = readState(stateFile(stateDir, input.session_id));
  if (!rows.length) return [];
  const ps = spawnSync('ps', ['-axo', 'pid=,lstart=,command='], { encoding: 'utf8' }).stdout || '';
  const out = [];
  for (const line of ps.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/);
    if (!m) continue;
    const [, pid, start, cmd] = m;
    const t = Date.parse(start);
    const rec = rows.find(r => new RegExp(r.key).test(cmd) && t >= r.at - 5000);
    if (!rec) continue;
    const cw = (spawnSync('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).stdout || '').match(/^n(.*)$/m);
    if (cw && rec.cwd && !cw[1].startsWith(rec.cwd)) continue;
    out.push({ pid: Number(pid), cmd: cmd.slice(0, 80) });
  }
  return out;
}

function realUnpushed(cwd) {
  if (realBranchOf(cwd) !== 'master') return 0;
  const n = gitOut(cwd, 'rev-list', '--count', 'origin/master..master');
  return Number(n) || 0;
}

function stop(input, deps = {}) {
  if (input.stop_hook_active) return null;
  const d = { unpushed: realUnpushed, servers: realServers, ...deps };
  const say = [];
  if (input.hook_event_name === 'Stop') {
    const n = d.unpushed(input.cwd || process.cwd());
    if (n > 0) say.push(`안 올린 master 커밋 ${n}개가 있어요. 올려도 되면 git push origin master 를 해요`);
  }
  const sv = d.servers(input);
  if (sv.length) say.push(`이 세션이 띄운 서버가 남았어요: ${sv.map(x => `PID ${x.pid} (${x.cmd})`).join(', ')}. 다 썼으면 kill <PID> 로 꺼요`);
  return say.length ? { decision: 'block', reason: `알림(끝내기 전 한 번): ${say.join(' / ')}` } : null;
}

// ---------------- 훅 입구 ----------------

function loadConfig(cwd) {
  const tries = [];
  const root = realRootOf(cwd);
  if (root) tries.push(path.join(root, '.claude/guard-rules.json'));
  const common = gitOut(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (common) tries.push(path.join(path.dirname(common), '.claude/guard-rules.json'));
  for (const f of tries) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch {} }
  return {};
}

function main(args) {
  const mode = args[0];
  let input;
  try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { return; }
  try {
    const config = loadConfig(input.cwd || process.cwd());
    if (mode === 'pre') {
      const r = decide(input, { config });
      if (r && r.block) { process.stderr.write(`막음(${r.id}): ${r.msg}\n`); process.exitCode = 2; }
      else if (r) process.stdout.write(JSON.stringify({ systemMessage: `알림(${r.id}): ${r.msg}` }));
    } else if (mode === 'post') post(input, { config });
    else if (mode === 'stop') { const r = stop(input); if (r) process.stdout.write(JSON.stringify(r)); }
  } catch (e) {
    process.stderr.write(`guard 훅 오류(막지 않음): ${e.message}\n`);
  }
}

module.exports = { parse, expand, decide, post, stop, main, loadConfig };
