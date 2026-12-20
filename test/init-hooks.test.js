// init 이 훅(세션 시작 규칙 · 명령 막는 훅)을 한 번만 단다
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

test('init 은 SessionStart · PreToolUse · PostToolUse · Stop · SubagentStop 훅을 달고 두 번 돌려도 겹치지 않는다', () => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'init-'));
  fs.mkdirSync(path.join(p, '.claude'));
  fs.writeFileSync(path.join(p, '.claude/settings.local.json'), JSON.stringify({ permissions: { deny: ['Bash(git push -f*)'] }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node "/old/place/bin/harness.js" rules' }] }] } }));
  const bin = path.join(__dirname, '..', 'bin', 'harness.js');
  for (let i = 0; i < 2; i++) assert.strictEqual(spawnSync('node', [bin, 'init', p], { encoding: 'utf8' }).status, 0);
  const s = JSON.parse(fs.readFileSync(path.join(p, '.claude/settings.local.json'), 'utf8'));
  assert.deepStrictEqual(s.permissions.deny, ['Bash(git push -f*)']);
  for (const [ev, sub] of [['SessionStart', 'rules'], ['PreToolUse', 'guard pre'], ['PostToolUse', 'guard post'], ['Stop', 'guard stop'], ['SubagentStop', 'guard stop']]) {
    const cmds = s.hooks[ev].flatMap(g => g.hooks.map(h => h.command));
    assert.strictEqual(cmds.filter(c => c.endsWith(`harness.js" ${sub}`)).length, 1, ev);
    assert.ok(!cmds.some(c => c.includes('/old/place/')), ev);
  }
  assert.match(s.hooks.PreToolUse[0].matcher, /Bash/);
});
