// stall-check 시험. 가짜 tasks 폴더를 만들어 세 판정(끝남 · 멈춤 의심 · 오래 도는 중)을 본다.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { scan } = require('../bin/stall-check');

const CLI = path.join(__dirname, '..', 'bin', 'harness.js');
const NOW = Date.now();
const LONG_REPORT = '끝낸 작업 T001 · T002 를 보고해요. 바꾼 파일은 a.js, b.js 이고 시험 12개가 통과했어요. '.repeat(5);

const user = (content, extra = {}) => ({ type: 'user', isSidechain: true, message: { role: 'user', content }, ...extra });
const assistant = (content, extra = {}) => ({ type: 'assistant', isSidechain: true, message: { role: 'assistant', content }, ...extra });
const text = t => [{ type: 'text', text: t }];
const bgLaunch = (toolId, taskId, cwd) => [
  assistant([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: 'until [ -f done ]; do sleep 10; done', run_in_background: true } }], { cwd }),
  user([{ type: 'tool_result', tool_use_id: toolId, content: `Command running in background with ID: ${taskId}. Output is being written to: /x/tasks/${taskId}.output. You will be notified when it completes` }], { cwd }),
];

function makeTasks() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stall-check-'));
  const agent = (id, records, minutesAgo) => {
    const f = path.join(dir, `${id}.output`);
    fs.writeFileSync(f, records.map(r => JSON.stringify({ agentId: id, ...r })).join('\n') + '\n');
    const t = (NOW - minutesAgo * 60000) / 1000;
    fs.utimesSync(f, t, t);
  };
  const bash = (id, body) => fs.writeFileSync(path.join(dir, `${id}.output`), body);
  const wt = '/repo/.claude/worktrees/agent-wt';

  // 끝남: 긴 최종 보고
  agent('adone', [user('끝남 에이전트 지시문'), assistant(text(LONG_REPORT))], 90);
  // 끝남: 보고 끝줄이 기다림이 없다고 말한다
  agent('adone2', [user('끝남2 지시문'), assistant(text(LONG_REPORT + '\n- 이 알림은 지난 감시 안내예요.\n- 돌고 있는 굽기 · 기다림 명령은 없어요.'))], 90);
  // 멈춤 의심: "Waiting." 으로 턴을 끝냈고 띄운 기다림은 끝났다
  bash('bdead', 'line\n\n[exited with code 0]\n');
  agent('astall', [user('멈춤 에이전트 지시문: 굽기를 돌리고 결과를 보고한다'), ...bgLaunch('t1', 'bdead'), assistant(text('굽기가 끝나면 이어갈게요. Waiting.'))], 95);
  // 멈춤 의심: tool_result 뒤 대답 없음, 기다림은 아무도 쥐지 않음
  bash('borphan', 'partial output\n');
  agent('anoans', [user('대답없음 지시문'), ...bgLaunch('t2', 'borphan'), user([{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }])], 40);
  // 오래 도는 중: 기다림이 아직 살아 있다(출력 파일을 쥔 프로세스 있음)
  bash('blive', 'still running\n');
  agent('alive', [user('오래도는 지시문'), ...bgLaunch('t3', 'blive'), assistant(text('기다릴게요.'))], 60);
  // 오래 도는 중: worktree 를 cwd 로 쓰는 프로세스가 살아 있다
  bash('bwt', '');
  agent('awt', [user('worktree 지시문', { cwd: wt }), ...bgLaunch('t4', 'bwt', wt), assistant(text('Waiting.'), { cwd: wt })], 60);
  // 최근에 바뀜: idle 안쪽이라 멈춤이 아니다
  agent('afresh', [user('최근 지시문'), assistant(text('Waiting.'))], 3);
  // JSONL 이 아닌 Bash 출력은 에이전트가 아니다
  bash('bnoise', 'hello\nworld\n');
  return { dir, probe: { heldFiles: files => new Set(files.filter(f => f.endsWith('blive.output'))), liveCwds: () => [wt + '/world-app'] } };
}

const byId = rows => Object.fromEntries(rows.map(r => [r.id, r]));

test('끝남은 빠지고 멈춤 의심 · 오래 도는 중 · 도는 중을 가른다', () => {
  const { dir, probe } = makeTasks();
  const rows = byId(scan({ tasksDir: dir, idleMin: 25, now: NOW, probe }));
  assert.strictEqual(rows.adone, undefined);
  assert.strictEqual(rows.adone2, undefined);
  assert.strictEqual(rows.bnoise, undefined);
  assert.strictEqual(rows.bdead, undefined);
  assert.strictEqual(rows.astall.verdict, 'stalled');
  assert.strictEqual(rows.anoans.verdict, 'stalled');
  assert.strictEqual(rows.alive.verdict, 'long-running');
  assert.strictEqual(rows.awt.verdict, 'long-running');
  assert.strictEqual(rows.afresh.verdict, 'active');
});

test('행에 설명 · 경과 분 · 마지막 글이 있다', () => {
  const { dir, probe } = makeTasks();
  const r = byId(scan({ tasksDir: dir, idleMin: 25, now: NOW, probe })).astall;
  assert.strictEqual(r.desc, '멈춤 에이전트 지시문: 굽기를 돌리고 결과를 보고한다'.slice(0, 40));
  assert.strictEqual(r.idleMin, 95);
  assert.match(r.last, /Waiting/);
});

test('기다림이 끝나지 않았어도 아무 프로세스도 쥐지 않으면 멈춤 의심', () => {
  const { dir } = makeTasks();
  const none = { heldFiles: () => new Set(), liveCwds: () => [] };
  const rows = byId(scan({ tasksDir: dir, idleMin: 25, now: NOW, probe: none }));
  assert.strictEqual(rows.alive.verdict, 'stalled');
  assert.strictEqual(rows.awt.verdict, 'stalled');
});

test('CLI --json 은 CLAUDE_TASKS_DIR 를 읽고 배열을 낸다', () => {
  const { dir } = makeTasks();
  const r = spawnSync('node', [CLI, 'stall-check', '--json', '--idle', '30'], { encoding: 'utf8', env: { ...process.env, CLAUDE_TASKS_DIR: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  const rows = byId(JSON.parse(r.stdout));
  assert.strictEqual(rows.astall.verdict, 'stalled');
  assert.strictEqual(rows.adone, undefined);
});

test('CLI 글 출력에 판정이 보이고 tasks 폴더가 없으면 오류', () => {
  const { dir } = makeTasks();
  const r = spawnSync('node', [CLI, 'stall-check', '--tasks', dir], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /astall.*멈춤 의심/);
  const env = { ...process.env }; delete env.CLAUDE_TASKS_DIR;
  const bad = spawnSync('node', [CLI, 'stall-check'], { encoding: 'utf8', env });
  assert.notStrictEqual(bad.status, 0);
});
