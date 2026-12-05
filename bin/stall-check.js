// 멈춘 서브에이전트 찾기. tasks 폴더의 *.output 중 서브에이전트 대화 JSONL 만 끝부분을 읽어 판정한다.
//   stalled      멈춤 의심: 오래 안 바뀌었고, 기다림을 말하거나 대답 없이 끝났고, 띄운 백그라운드 일이 살아 있지 않다
//   long-running 오래 도는 중: 오래 안 바뀌었지만 백그라운드 일(또는 worktree 안 프로세스)이 살아 있다
//   active       도는 중: idle 분 안쪽에 바뀌었다
// 끝남(긴 최종 보고)은 보이지 않는다.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TAIL_BYTES = 64 * 1024;
const HEAD_BYTES = 16 * 1024;
const WAIT_WORDS = /기다|waiting|알림|끝나면/i;
const WAIT_DONE = /없어|없다|끝났|닫았|껐|멈췄/; // "기다림은 없어요" 처럼 기다림이 끝났다는 말
const REPORT_MIN = 80; // 이보다 짧은 마지막 글은 최종 보고로 보지 않는다

// 마지막 줄이 기다림을 말하면 기다리는 중. 긴 보고 중간의 "알림" · "끝나면" 은 보지 않는다.
function isWaiting(text) {
  const lastLine = text.split('\n').map(l => l.trim()).filter(Boolean).pop() || '';
  return WAIT_WORDS.test(lastLine) && !WAIT_DONE.test(lastLine);
}
const LABEL = { stalled: '멈춤 의심', 'long-running': '오래 도는 중', active: '도는 중' };

function readRange(file, start, length) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const n = fs.readSync(fd, buf, 0, length, start);
    return buf.subarray(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}
const readHead = (file, size) => readRange(file, 0, Math.min(size, HEAD_BYTES));
const readTail = (file, size) => readRange(file, Math.max(0, size - TAIL_BYTES), Math.min(size, TAIL_BYTES));

// 첫 줄이 너무 길어 잘려도 지시문 앞부분은 꺼낸다.
function firstPrompt(head) {
  const line = head.split('\n')[0];
  try {
    const c = JSON.parse(line).message?.content;
    return typeof c === 'string' ? c : (c || []).map(x => x.text || '').join(' ');
  } catch {}
  const m = line.match(/"content":"((?:[^"\\]|\\.){0,400})/);
  if (!m) return '';
  for (let s = m[1]; s; s = s.slice(0, -1)) { try { return JSON.parse(`"${s}"`); } catch {} }
  return '';
}

function parseTail(tail, whole) {
  const lines = tail.split('\n');
  if (!whole) lines.shift(); // 잘린 첫 줄
  const out = [];
  for (const l of lines) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch {} }
  return out;
}

// 마지막 대화 기록: { kind: 'text' | 'tool_use' | 'tool_result' | 'prompt', text }
function lastTurn(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    const c = r.message?.content;
    if (r.type === 'assistant' && Array.isArray(c)) {
      if (c.some(x => x.type === 'tool_use')) return { kind: 'tool_use', text: '' };
      const t = c.filter(x => x.type === 'text').map(x => x.text).join('\n').trim();
      if (t) return { kind: 'text', text: t };
    } else if (r.type === 'user' && c) {
      if (typeof c === 'string') return { kind: 'prompt', text: '' };
      if (c.some(x => x.type === 'tool_result')) return { kind: 'tool_result', text: '' };
      return { kind: 'prompt', text: '' };
    }
  }
  return null;
}

function lastAssistantText(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const c = records[i].message?.content;
    if (records[i].type !== 'assistant' || !Array.isArray(c)) continue;
    const t = c.filter(x => x.type === 'text').map(x => x.text).join('\n').trim();
    if (t) return t;
  }
  return '';
}

const oneLine = s => s.replace(/\s+/g, ' ').trim();

const defaultProbe = {
  // 출력 파일을 지금 쥔 프로세스가 있는 파일들
  heldFiles(files) {
    if (!files.length) return new Set();
    const r = spawnSync('lsof', ['-Fn', '--', ...files], { encoding: 'utf8', timeout: 5000 });
    return new Set((r.stdout || '').split('\n').filter(l => l.startsWith('n')).map(l => l.slice(1)));
  },
  // 살아 있는 모든 프로세스의 cwd
  liveCwds() {
    const r = spawnSync('lsof', ['-n', '-d', 'cwd', '-Fn'], { encoding: 'utf8', timeout: 5000 });
    return (r.stdout || '').split('\n').filter(l => l.startsWith('n')).map(l => l.slice(1));
  },
};

function scan({ tasksDir, idleMin = 25, sinceHours = 24, now = Date.now(), probe = defaultProbe }) {
  if (!tasksDir || !fs.existsSync(tasksDir)) throw new Error(`tasks 폴더가 없다: ${tasksDir || '(없음)'} — --tasks <폴더> 또는 CLAUDE_TASKS_DIR`);
  const rows = [];
  const candidates = [];
  for (const name of fs.readdirSync(tasksDir)) {
    if (!name.endsWith('.output')) continue;
    const file = path.join(tasksDir, name);
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    if (!st.isFile() || st.size === 0) continue;
    if (now - st.mtimeMs > sinceHours * 3600000) continue;
    const head = readHead(file, st.size);
    if (!head.startsWith('{')) continue; // Bash 백그라운드 출력
    const tail = readTail(file, st.size);
    const records = parseTail(tail, st.size <= TAIL_BYTES);
    if (!records.some(r => r.agentId || r.isSidechain)) continue;
    const turn = lastTurn(records);
    if (!turn) continue;
    const id = name.slice(0, -'.output'.length);
    const idle = Math.floor((now - st.mtimeMs) / 60000);
    const lastText = lastAssistantText(records);
    const row = {
      id,
      desc: oneLine(firstPrompt(head)).slice(0, 40),
      idleMin: idle,
      verdict: null,
      last: turn.kind === 'tool_result' ? '(도구 결과 뒤 대답 없음)'
        : turn.kind === 'prompt' ? '(받은 메시지에 대답 없음)'
        : turn.kind === 'tool_use' ? '(도구 실행 중)'
        : oneLine(lastText.split('\n').filter(Boolean).pop() || '').slice(0, 100),
    };
    if (turn.kind === 'text') {
      if (!isWaiting(turn.text) && turn.text.length >= REPORT_MIN) continue; // 끝남
    }
    if (idle <= idleMin) { row.verdict = 'active'; rows.push(row); continue; }
    if (turn.kind === 'tool_use') { row.verdict = 'long-running'; rows.push(row); continue; }
    const bgIds = [...new Set([...tail.matchAll(/running in background with ID: (\w+)/g)].map(m => m[1]))];
    const bgFiles = bgIds.map(b => path.join(tasksDir, `${b}.output`)).filter(f => fs.existsSync(f))
      .filter(f => { const s = fs.statSync(f).size; return !/\[exited with code -?\d+\]/.test(readTail(f, s).slice(-300)); });
    const worktrees = [...new Set([...tail.matchAll(/"cwd":"([^"]*\/\.claude\/worktrees\/[^/"]+)/g)].map(m => m[1]))];
    candidates.push({ row, bgFiles, worktrees });
    rows.push(row);
  }
  if (candidates.length) {
    const held = probe.heldFiles([...new Set(candidates.flatMap(c => c.bgFiles))]);
    const needCwd = candidates.some(c => c.worktrees.length);
    const cwds = needCwd ? probe.liveCwds() : [];
    for (const { row, bgFiles, worktrees } of candidates) {
      const bgAlive = bgFiles.some(f => held.has(f) || held.has(fs.realpathSync(f)));
      const wtAlive = worktrees.some(w => cwds.some(c => c === w || c.startsWith(w + '/')));
      row.verdict = bgAlive || wtAlive ? 'long-running' : 'stalled';
    }
  }
  const order = { stalled: 0, 'long-running': 1, active: 2 };
  return rows.sort((a, b) => order[a.verdict] - order[b.verdict] || b.idleMin - a.idleMin);
}

function format(rows) {
  if (!rows.length) return '살펴볼 서브에이전트가 없다(모두 끝났거나 오래전 기록).';
  return rows.map(r => `${r.id}  ${LABEL[r.verdict]}  ${r.idleMin}분 전  ${r.desc}\n    마지막: ${r.last}`).join('\n');
}

function main(argv) {
  const opt = { tasksDir: process.env.CLAUDE_TASKS_DIR, idleMin: 25, sinceHours: 24, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tasks') opt.tasksDir = argv[++i];
    else if (a === '--idle') opt.idleMin = Number(argv[++i]);
    else if (a === '--since') opt.sinceHours = Number(argv[++i]);
    else if (a === '--json') opt.json = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  const rows = scan(opt);
  console.log(opt.json ? JSON.stringify(rows.map(r => ({ ...r, label: LABEL[r.verdict] })), null, 2) : format(rows));
}

module.exports = { scan, format, main };
