// 쇼다운 가이드용: 규칙(ruleset) 이름·설명·딸린 규칙 표를 엔진 자료에서 뽑음 → src/gen/ps-rules.json
// 먼저 저장소 루트에서 `node build` (dist/data/rulesets.js 가 있어야 함)
const fs = require('fs'), path = require('path');
const { Rulesets } = require(path.join(__dirname, '../../dist/data/rulesets.js'));
const out = {};
for (const [id, r] of Object.entries(Rulesets)) {
	if (!r.name) continue;
	const e = { n: r.name };
	if (r.desc) e.d = String(r.desc).replace(/&eacute;/g, 'é').replace(/<[^>]+>/g, '');
	if (r.ruleset && r.ruleset.length) e.r = r.ruleset;
	if (r.banlist && r.banlist.length) e.b = r.banlist;
	out[id] = e;
}
const file = path.join(__dirname, '../src/gen/ps-rules.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(Object.keys(out).length, '규칙 →', file, fs.statSync(file).size, 'bytes');
