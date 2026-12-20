'use strict';
// 하네스 지도: skills · agents · bin 명령을 원천에서 읽어 rules 끝에 붙인다. 파일로 두지 않아 낡지 않는다
const fs = require('fs');
const path = require('path');

const MAX_LINES = 25;
const COMMANDS = 'init · rules · cpu · cpu-wait · heavy · stall-check · lessons · guard · speckit-check · speckit-update';

function front(file) {
  const m = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---/);
  const o = {};
  if (m) for (const l of m[1].split('\n')) { const k = l.match(/^(\w+):\s*(.*)$/); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, ''); }
  return o;
}
// 설명 첫 문장만, 길면 자른다
function short(desc, n = 60) {
  const s = (desc || '').split(/(?<=다\.)\s/)[0].replace(/\.$/, '').replace(/^하네스의\s*/, '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function harnessMap(root) {
  const L = ['## 하네스 지도', ''];
  const sk = path.join(root, 'skills');
  const names = fs.existsSync(sk) ? fs.readdirSync(sk).filter(d => fs.existsSync(path.join(sk, d, 'SKILL.md'))).sort() : [];
  const spec = names.filter(d => d.startsWith('speckit-'));
  for (const d of names.filter(d => !d.startsWith('speckit-'))) L.push(`- 스킬 ${d}: ${short(front(path.join(sk, d, 'SKILL.md')).description)}`);
  if (spec.length) L.push(`- Spec Kit 명령(고치지 않음): ${spec.join(' · ')}`);
  const ag = path.join(root, 'agents');
  for (const f of fs.existsSync(ag) ? fs.readdirSync(ag).filter(f => f.endsWith('.md')).sort() : []) {
    L.push(`- 에이전트 ${f.replace(/\.md$/, '')}: ${short(front(path.join(ag, f)).description)}`);
  }
  L.push(`- 명령 bin/harness.js: ${COMMANDS}`);
  return L.join('\n') + '\n';
}

module.exports = { harnessMap, MAX_LINES };
