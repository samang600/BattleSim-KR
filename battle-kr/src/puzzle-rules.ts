/** 배틀 퍼즐의 엔진 규칙: 운이 하나도 없는 배틀. engine.ts 의 Session 이 cfg.puzzle 이 있을 때만 씀.
 *  - 데미지 난수는 늘 최고값, 급소는 확정 급소 기술만, 100% 미만의 추가 효과·확률 특성·확률 도구는 나오지 않음
 *  - 기술은 늘 명중 (방어로 막기·타입 무효는 그대로), 방어 계열은 연달아 쓰면 두 번째부터 실패, 연속기는 최소 횟수, 잠듦은 한 턴만 쉼
 *  - 상대는 교체하지 않고, 나온 턴부터 기술 칸 순서대로 하나씩 씀(끝까지 가면 처음부터). 쓰러지면 다음 순서의 포켓몬이 나옴
 *  - 제한 턴이 끝날 때까지 상대를 모두 쓰러뜨리지 못하면 짐
 *  값은 모두 JSON 으로 저장할 수 있는 것만 (리플레이가 같은 규칙으로 다시 돌 수 있게) */
export interface PuzzleMonState { /** 시작 체력 % (올림) */ hp?: number; status?: 'brn' | 'par' | 'psn' | 'tox' }
export interface PuzzleCfg { /** 제한 턴 */ limit: number; p1?: PuzzleMonState[]; p2?: PuzzleMonState[] }

/** 배틀을 만들자마자(선수 등록 전) 부름 */
export function applyPuzzleRules(battle: any, cfg: PuzzleCfg) {
	const rnd = battle.prng;
	// random(100) 은 추가 효과 판정(값 < 확률이면 발동) → 99, random(16) 은 데미지 난수(100 - 값) → 0
	rnd.random = (from?: number, to?: number) => from === undefined ? 0 : to === undefined ? (from === 100 ? 99 : 0) : from;
	rnd.randomChance = (n: number, d: number) => n >= d;
	rnd.sample = (items: any[]) => items[0];
	rnd.shuffle = () => {};
	// 덧댄 함수는 열거되지 않게 (상태 복제 sim/state 가 함수 값을 만나면 멈춤 — 예상 데미지가 복제를 씀)
	const patch = (k: string, f: any) => Object.defineProperty(battle, k, { value: f, enumerable: false, configurable: true, writable: true });
	const run = battle.runEvent.bind(battle);
	patch('runEvent', (id: string, ...rest: any[]) => { const r = run(id, ...rest); return id === 'Accuracy' && typeof r === 'number' ? true : r; });
	const end = battle.endTurn.bind(battle);
	patch('endTurn', () => {
		if (battle.turn >= cfg.limit) { battle.add('-message', `제한 ${cfg.limit}턴이 지났다…`); battle.win('p2'); return; }
		return end();
	});
	// 시작 상태(체력·상태이상)는 첫 포켓몬이 나오기 전에 넣음
	const start = battle.start.bind(battle);
	patch('start', () => {
		for (const sd of ['p1', 'p2'] as const) (cfg[sd] || []).forEach((st, i) => {
			const p = battle[sd]?.pokemon[i]; if (!p || !st) return;
			if (st.hp !== undefined) p.hp = Math.max(1, Math.min(p.maxhp, Math.ceil(p.maxhp * st.hp / 100)));
			if (st.status) { p.status = st.status; p.statusState = battle.initEffectState({ id: st.status, target: p, ...(st.status === 'tox' ? { stage: 0 } : {}) }); }
		});
		return start();
	});
}

/** 상대의 선택: 기술 칸 순서대로 (못 쓰는 기술은 건너뜀), 쓰러지면 순서대로 다음 포켓몬 */
export function puzzleFoeChoice(battle: any, req: any): string {
	if (req.forceSwitch) {
		const i = req.side.pokemon.findIndex((p: any) => !p.active && !/ fnt$/.test(p.condition));
		return i < 0 ? 'pass' : `switch ${i + 1}`;
	}
	const a = req.active?.[0]; if (!a) return 'default';
	const n = a.moves.length, at = Math.max(0, (battle.p2.active[0]?.activeTurns || 1) - 1);
	for (let k = 0; k < n; k++) { const j = (at + k) % n; if (!a.moves[j].disabled && a.moves[j].pp !== 0) return `move ${j + 1}`; }
	return 'move 1';
}
