/** 배틀 퍼즐 풀이기: 내 선택을 모두 넣어 보며(같은 엔진·같은 규칙) 이기는 길을 셈. 시험(test/selfplay.html)에서 문제를 만들고 검증할 때 씀 — 앱에는 들어가지 않음 */
import type { Session } from './engine';
import { openPuzzle, type Puzzle } from './puzzle-data';

export interface Solved { /** 이긴 길 */ wins: string[][]; /** 살펴본 길(끝까지) */ lines: number; /** 가장 센 기술만 눌렀을 때 이기는가 */ greedy: boolean }
const opts = (s: Session): string[] => {
	const req: any = s.p1Request; if (!req || req.wait) return [];
	const bench = req.side.pokemon.map((p: any, i: number) => !p.active && !/ fnt$/.test(p.condition) ? `switch ${i + 1}` : '').filter(Boolean);
	if (req.forceSwitch) return bench.length ? bench : ['pass'];
	const a = req.active[0], out: string[] = [];
	a.moves.forEach((m: any, i: number) => {
		if (m.disabled || m.pp === 0) return;
		out.push(`move ${i + 1}`);
		if (a.canTerastallize) out.push(`move ${i + 1} terastallize`);
		for (const [k, g] of [['canMegaEvo', 'mega'], ['canMegaEvoX', 'megax'], ['canMegaEvoY', 'megay'], ['canDynamax', 'dynamax']]) if (a[k]) out.push(`move ${i + 1} ${g}`);
		if (a.canZMove?.[i]) out.push(`move ${i + 1} zmove`);
	});
	return a.trapped ? out : [...out, ...bench];
};
const replay = (z: Puzzle, path: string[]) => { const s = openPuzzle(z); for (const c of path) if (!s.choose(c)) return null; return s; };
/** 쓴 기믹과 쓴 포켓몬 ('포켓몬 기믹', 없으면 '') */
export function gimmickOf(z: Puzzle, path: string[]): string {
	const s = openPuzzle(z);
	for (const c of path) { const g = /^move \d (\w+)$/.exec(c)?.[1]; if (g) return `${s.battle.p1.active[0].set.species} ${g}`; s.choose(c); }
	return '';
}
/** stop: 이긴 길이 나올 때마다 불러 true 면 그만 찾음 (문제 만들 때 빨리 버리기) */
export function solve(z: Puzzle, maxLines = 20000, stop?: (wins: string[][]) => boolean): Solved {
	const out: Solved = { wins: [], lines: 0, greedy: false }; let halt = false;
	// 첫 갈래는 지금 세션을 그대로 이어서 쓰고, 나머지 갈래만 처음부터 다시 돌림
	const walk = (path: string[], s: Session | null) => {
		if (!s || halt || out.lines >= maxLines) return;
		if (s.ended) { out.lines++; if (s.winner === '나') { out.wins.push(path); if (stop?.(out.wins)) halt = true; } return; }
		// 한 턴에 한 마리까지만 쓰러뜨릴 수 있음(다음 포켓몬은 턴이 끝난 뒤 나옴): 남은 턴보다 상대가 많으면 이길 수 없음
		if (s.battle.p2.pokemon.filter((p: any) => !p.fainted).length > z.cfg.limit - s.battle.turn + 1 && !s.p1Request?.forceSwitch) { out.lines++; return; }
		const os = opts(s); if (!os.length || path.length > 14) { out.lines++; return; }
		os.forEach((o, i) => { if (halt) return; const t = i ? replay(z, path) : s; if (out.lines < maxLines && t?.choose(o)) walk([...path, o], t); });
	};
	walk([], replay(z, []));
	// 욕심쟁이: 매번 상대 체력을 가장 많이 깎는 선택
	let path: string[] = []; if (halt) return out;
	for (let g = 0; g < 14; g++) {
		const s = replay(z, path)!; if (s.ended) { out.greedy = s.winner === '나'; break; }
		const foe = (x: Session) => x.battle.p2.pokemon.reduce((a: number, p: any) => a + p.hp, 0);
		let best = '', bv = Infinity;
		for (const o of opts(s)) { const t = replay(z, [...path, o]); if (!t) continue; const v = t.ended && t.winner === '나' ? -1 : foe(t) + (t.battle.p1.active[0]?.fainted ? 0.5 : 0); if (v < bv) { bv = v; best = o; } }
		if (!best) break; path = [...path, best];
	}
	return out;
}
