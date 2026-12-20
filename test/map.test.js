'use strict';
// 하네스 지도: 모든 스킬 · 에이전트를 빠짐없이 싣고 25줄을 넘지 않는다. rules 출력 끝에 붙는다. rules.md 는 80줄 · 12,000바이트 안이다
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { harnessMap, MAX_LINES } = require('../bin/map');

const ROOT = path.join(__dirname, '..');

test('지도는 스킬 · 에이전트 전부를 싣고 한도 안이다', () => {
  const m = harnessMap(ROOT);
  for (const d of fs.readdirSync(path.join(ROOT, 'skills'))) assert.ok(m.includes(d), d);
  for (const f of fs.readdirSync(path.join(ROOT, 'agents'))) assert.ok(m.includes(f.replace(/\.md$/, '')), f);
  assert.ok(m.trimEnd().split('\n').length <= MAX_LINES, `${m.split('\n').length}줄`);
});

test('새 스킬을 더하면 지도에 저절로 뜬다(생성기 놓침)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hmap-'));
  fs.mkdirSync(path.join(d, 'skills/new-one'), { recursive: true });
  fs.writeFileSync(path.join(d, 'skills/new-one/SKILL.md'), '---\nname: new-one\ndescription: 새 일을 한다. 길게.\n---\n');
  fs.mkdirSync(path.join(d, 'agents'));
  fs.writeFileSync(path.join(d, 'agents/helper.md'), '---\nname: helper\ndescription: 돕는다.\n---\n');
  const m = harnessMap(d);
  assert.match(m, /스킬 new-one: 새 일을 한다/);
  assert.match(m, /에이전트 helper: 돕는다/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('rules 출력 끝에 지도가 붙고 rules.md 는 한도 안이며 지운 wiki 조각이 없다', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin/harness.js'), 'rules'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /## 하네스 지도/);
  const text = fs.readFileSync(path.join(ROOT, 'rules.md'), 'utf8');
  assert.ok(text.split('\n').length - 1 <= 80, '80줄');
  assert.ok(Buffer.byteLength(text) <= 12000, '12,000바이트');
  assert.doesNotMatch(text, /wiki/);
});
