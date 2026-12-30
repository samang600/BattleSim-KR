/** 배틀 퍼즐의 예상 데미지: 지금까지의 선택으로 같은 배틀을 처음부터 다시 만든 뒤, 그 기술을 골랐을 때 이번 턴이 실제로 어떻게 되는지 봄.
 *  퍼즐에는 운이 없고 상대의 선택도 정해져 있어서 결과가 그대로 들어맞음 (상대가 먼저 방어하거나 능력치를 올리는 것까지 반영) */
import { Session } from './engine';
import { toSimTeam, type PSet } from './sets';
import type { PuzzleCfg } from './puzzle-rules';

export function puzzlePreview(z: { ruleId?: string; cfg: PuzzleCfg; mine: PSet[]; foes: PSet[] }, past: string[], choice: string): string {
	const s = new Session({ gen: 9 as any, doubles: false, aiSkill: 1, seed: [1, 2, 3, 4], ruleId: z.ruleId, puzzle: z.cfg, quick: true,
		p1: { name: '나', team: toSimTeam(z.mine) as any }, p2: { name: '상대', team: toSimTeam(z.foes) as any } });
	s.start();
	for (const c of past) if (!s.choose(c)) return '';
	let hp = s.battle.p2.active[0]?.hp || 0, dealt = 0, mine = false, hit = false, mask = false;
	const lines = s.choose(choice); if (!lines) return '';
	const done = () => hp <= 0 ? 'KO 확정' : `${dealt} (남음 ${hp})`;
	for (const l of lines) {
		const [, k, who = '', x = '', y = ''] = l.split('|'), foe = who.startsWith('p2');
		if (k === 'move') { if (mine) break; mine = !foe; continue; }
		if (!mine) {
			if (!foe && k === 'faint') return '먼저 쓰러짐';
			if (!foe && k === 'cant') return '못 움직임';
			if (foe && k === 'switch') hp = parseInt(y, 10) || 0;
			if (foe && (k === '-damage' || k === '-heal')) hp = parseInt(x, 10) || 0;
			continue;
		}
		if (k === '' || k === 'upkeep' || k === 'switch') break;   // 기술이 끝나고 턴 끝 처리(먹다남은음식 등)
		if (foe && k === '-damage') { const n = /fnt/.test(x) ? 0 : parseInt(x, 10) || 0; dealt += hp - n; hp = n; if (!y) hit = true; }
		else if (foe && k === '-heal') hp = parseInt(x, 10) || 0;
		else if (foe && k === '-activate' && /Disguise/.test(x)) mask = true;   // 연속기는 첫 발만 막힘
		else if (foe && k === '-activate' && /Protect|Bunker|Shield|Guard|Obstruct|Trap/i.test(x)) return '방어에 막힘';
		else if (!foe && k === '-fail' && !hit) return '실패';
		else if (k === '-miss') return '빗나감';
	}
	return hit ? done() : mask ? '탈이 막음' : '';
}
