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
const replay = (z: Puzzle, path: string[]) => { const s = openPuzzle(z, true); for (const c of path) if (!s.choose(c)) return null; return s; };
/** 쓴 기믹과 쓴 포켓몬 ('포켓몬 기믹', 없으면 '') */
export function gimmickOf(z: Puzzle, path: string[]): string {
	const s = openPuzzle(z, true);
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

/** 난이도 재기: k 턴 앞까지만 내다보고(그 안에서 쓰러뜨린 수 → 깎은 체력이 가장 큰 수를 고름) 매 턴 두었을 때 이기는가.
 *  이기는 데 필요한 가장 작은 k 를 돌려줌 (max 까지 안 되면 max + 1). 클수록 눈앞의 이득이 함정 */
export function needDepth(z: Puzzle, max = 3): number {
	const value = (s: Session) => s.ended && s.winner === '나' ? 1e6 : s.ended ? -1e6 : s.battle.p2.pokemon.reduce((a: number, p: any) => a - (p.fainted ? 0 : 100 + p.hp / p.maxhp * 100), 0) + s.battle.p1.pokemon.reduce((a: number, p: any) => a + (p.fainted ? 0 : 20 + p.hp / p.maxhp * 10), 0);
	/** 이 길에서 until 턴이 될 때까지 둔 것 중 가장 좋은 값 */
	const look = (path: string[], s: Session, until: number): number => {
		if (s.ended || (s.battle.turn >= until && !s.p1Request?.forceSwitch)) return value(s);
		let best = -Infinity; const os = opts(s);
		os.forEach((o, i) => { const t = i ? replay(z, path) : s; if (t?.choose(o)) best = Math.max(best, look([...path, o], t, until)); });
		return best;
	};
	for (let k = 1; k <= max; k++) {
		let path: string[] = [];
		for (let g = 0; g < 16; g++) {
			const s = replay(z, path)!; if (s.ended) { if (s.winner === '나') return k; break; }
			const until = s.battle.turn + k; let bv = -Infinity, best = '';
			for (const o of opts(s)) { const t = replay(z, path)!; if (!t.choose(o)) continue; const v = look([...path, o], t, until); if (v > bv) { bv = v; best = o; } }
			if (!best) break; path = [...path, best];
		}
	}
	return max + 1;
}
/** 이긴 길에서 「쓰러뜨릴 수 있는데 일부러 안 쓰러뜨린 턴」의 수 */
export function declined(z: Puzzle, path: string[]): number {
	let n = 0; const alive = (s: Session) => s.battle.p2.pokemon.filter((p: any) => !p.fainted).length;
	path.forEach((c, i) => {
		const pre = path.slice(0, i), s = replay(z, pre)!; if (s.p1Request?.forceSwitch) return; const a = alive(s), t = replay(z, [...pre, c])!;
		if (alive(t) < a) return;
		if (opts(s).some(o => { const u = replay(z, pre)!; return u.choose(o) && alive(u) < a; })) n++;
	});
	return n;
}
