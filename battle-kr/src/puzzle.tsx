/** 배틀 퍼즐 (아케이드): 운이 없는 배틀(puzzle-rules.ts)에서 정해진 턴 안에 상대를 모두 쓰러뜨리는 수를 찾음. 문제는 puzzle-data.ts */
import { h, Fragment } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { ask, Screen, MiniSprite, HPBar, StatusBadge, TypeBadge } from './ui/core';
import { InfoScreen } from './ui/screens';
import { battle, BACK, playerName, playerSprite } from './modes';
import { cloneSet, type PSet } from './sets';
import { load, save } from './store';
import { speciesKo, moveKo, itemKo, abilityKo, typeKo } from './data';
import { PUZZLES, openPuzzle, type Puzzle } from './puzzle-data';

declare const __DEV_BUILD__: boolean;
/** 개발자 빌드 전용 (시험 중) */
export const PUZZLE_ON = typeof __DEV_BUILD__ !== 'undefined' && __DEV_BUILD__;

/** 저장 `puzzle`: 문제마다 도전한 횟수 · 풀었는지 · 정답을 보고 풀었는지 */
interface Rec { n: number; ok?: boolean; peek?: boolean }
const loadRec = () => load<{ [id: string]: Rec }>('puzzle', {});
const upd = (id: string, f: (r: Rec) => void) => { const all = loadRec(), r = all[id] || { n: 0 }; f(r); all[id] = r; save('puzzle', all); };
export const puzzleBadge = () => { const r = loadRec(); return `${PUZZLES.filter(z => r[z.id]?.ok).length}/${PUZZLES.length}`; };
const LV = ['', '초급', '중급', '고급'];
/** 이만큼 도전하면 정답을 볼 수 있음 */
const PEEK_AT = 3;

const RULES = ['제한 턴이 끝나기 전에 상대를 모두 쓰러뜨리면 성공',
	'데미지는 늘 최고값이고 기술은 반드시 명중 — 화면의 예상 데미지가 그대로 들어가요',
	'급소·확률로 나오는 추가 효과는 없음 (100% 효과와 확정 급소는 나옴)',
	'상대는 교체하지 않고, 나온 턴부터 적힌 순서대로 기술을 써요. 쓰러지면 다음 순서가 나옵니다',
	'내 포켓몬이 쓰러져 다음을 내보내는 데에는 턴이 들지 않아요'];

/** 문제판: 양쪽 포켓몬의 체력·스피드·기술을 모두 공개 */
function Board({ z }: { z: Puzzle }) {
	const b = useMemo(() => openPuzzle(z).battle, [z.id]);
	const mon = (set: PSet, i: number, foe: boolean) => {
		const p: any = b[foe ? 'p2' : 'p1'].pokemon.find((x: any) => x.set.species === set.species) || b[foe ? 'p2' : 'p1'].pokemon[i], st = z.cfg[foe ? 'p2' : 'p1']?.[i];
		const hp = st?.hp !== undefined ? Math.max(1, Math.ceil(p.maxhp * st.hp / 100)) : p.maxhp;
		return <div class={'pz-mon' + (foe ? ' foe' : '')}>
			<MiniSprite species={set.species} gen={9 as any} size={44} />
			<div class="pz-mon-info">
				<div class="pz-mon-top"><b>{foe ? `${i + 1}. ` : ''}{speciesKo(set.species)}</b>{p.species.types.map((t: string) => <TypeBadge type={t} small />)}{st?.status && <StatusBadge status={st.status} />}</div>
				<div class="pz-hp"><HPBar hp={hp} maxhp={p.maxhp} /><small>{hp}/{p.maxhp} · 스피드 {p.storedStats.spe}</small></div>
				<small>{abilityKo(set.ability)}{set.item ? ` · ${itemKo(set.item)}` : ''}{!foe && set.teraType ? ` · 테라 ${typeKo(set.teraType)}` : ''}</small>
				<div class="pz-moves">{set.moves.map((m, k) => <span>{foe && <i>{k + 1}</i>}{moveKo(m)}</span>)}</div>
			</div>
		</div>;
	};
	return <div class="pz-board">
		<h4>상대 <small>기술은 번호 순서대로</small></h4>{z.foes.map((x, i) => mon(x, i, true))}
		<h4>나 <small>맨 위가 선봉</small></h4>{z.mine.map((x, i) => mon(x, i, false))}
	</div>;
}
const RuleList = () => <ul class="pz-rules">{RULES.map(r => <li>{r}</li>)}</ul>;

/** 정답을 글로: 실제로 배틀을 돌려 턴마다 내 선택과, 그 턴에 일어난 일(상대 행동·쓰러짐·등장)을 순서대로 적음 */
function solution(z: Puzzle): { pick: string; ev: { t: string; foe: boolean }[] }[] {
	const s = openPuzzle(z), out: { pick: string; ev: { t: string; foe: boolean }[] }[] = [];
	for (const c of z.sol) {
		const req: any = s.p1Request, m = /^(move|switch) (\d)/.exec(c); if (!m) break;
		const turn = `${s.battle.turn}턴`;
		const pick = m[1] === 'move' ? `${turn}: ${/tera/.test(c) ? '테라스탈 + ' : ''}${moveKo(req.active[0].moves[+m[2] - 1].move)}` : `${req.forceSwitch ? '이어서' : turn}: ${req.side.pokemon[+m[2] - 1].ident.slice(4)}(으)로 교체`;
		const lines = s.choose(c); if (!lines) break;
		const ev: { t: string; foe: boolean }[] = [];
		for (const l of lines) {
			const [, k, who = '', x = ''] = l.split('|'), foe = who.startsWith('p2'), n = who.slice(5);
			if (k === 'move') ev.push({ foe, t: `${n}의 ${moveKo(x)}` });
			else if ((k === '-fail' || k === '-immune' || k === 'cant') && ev.length) ev[ev.length - 1].t += k === '-immune' ? ' (효과 없음)' : k === '-fail' ? ' (실패)' : '';
			else if (k === 'faint') ev.push({ foe, t: `${n} 쓰러짐` });
			else if (k === 'switch') ev.push({ foe, t: `${n} 등장` });
		}
		out.push({ pick, ev });
	}
	return out;
}

function PuzzleIntro({ z, onGo, onShow, onBack }: { z: Puzzle; onGo: () => void; /** 정답을 배틀 화면으로 재생 */ onShow: () => void; onBack: () => void }) {
	const [open, setOpen] = useState<'' | 'rule' | 'hint' | 'sol'>('');
	const r = loadRec()[z.id], can = !!r?.ok || (r?.n || 0) >= PEEK_AT;
	const tab = (k: 'rule' | 'hint' | 'sol', l: string, off = false) => <button class={open === k ? 'on' : ''} disabled={off} onClick={() => { if (k === 'sol' && !r?.ok) upd(z.id, x => { x.peek = true; }); setOpen(open === k ? '' : k); }}>{l}</button>;
	return <Screen top title={z.name} onBack={onBack} cls="pz-scr">
		<div class="pz-goal"><span class={'pz-lv l' + z.lv}>{LV[z.lv]}</span><b>{z.cfg.limit}턴 안에 모두 쓰러뜨리세요</b></div>
		<Board z={z} />
		<div class="seg pz-tabs">{tab('rule', '규칙')}{tab('hint', '힌트')}{tab('sol', can ? '정답' : `정답 (${Math.min(PEEK_AT, r?.n || 0)}/${PEEK_AT})`, !can)}</div>
		{open === 'rule' && <RuleList />}
		{open === 'hint' && <p class="pz-note">{z.hint}</p>}
		{open === 'sol' && <div class="pz-note sol">{solution(z).map(x => <div><b>{x.pick}</b><small>{x.ev.map((e, i) => <>{i > 0 && ' ▸ '}<span class={e.foe ? 'foe' : ''}>{e.t}</span></>)}</small></div>)}
			<button class="btn small" onClick={onShow}>정답을 배틀로 보기</button></div>}
		<button class="btn primary big pz-go" onClick={onGo}>도전</button>
	</Screen>;
}

function PuzzleList({ onPick, onBack }: { onPick: (z: Puzzle) => void; onBack: () => void }) {
	const rec = loadRec(), done = PUZZLES.filter(z => rec[z.id]?.ok).length;
	return <Screen top title="배틀 퍼즐" onBack={onBack} cls="pz-scr">
		<p class="hint">운이 전혀 없는 배틀이에요. 상대가 무엇을 할지 모두 알려 주니, 정해진 턴 안에 이기는 수를 찾아보세요. ({done}/{PUZZLES.length} 해결)</p>
		{[1, 2, 3].map(lv => <section><h3 class="pz-sec">{LV[lv]}</h3>{PUZZLES.filter(z => z.lv === lv).map(z => { const r = rec[z.id];
			return <button class={'pz-row' + (r?.ok ? ' done' : '')} onClick={() => onPick(z)}>
				<span class="pz-no">{PUZZLES.indexOf(z) + 1}</span>
				<span class="grow"><b>{z.name}</b><small>{z.cfg.limit}턴 · {z.mine.length} 대 {z.foes.length}{r?.n ? ` · 도전 ${r.n}회` : ''}</small></span>
				<span class="pz-foes">{z.foes.map(x => <MiniSprite species={x.species} gen={9 as any} size={32} />)}</span>
				{r?.ok && <em>해결{r.peek ? '' : ' ★'}</em>}
			</button>; })}</section>)}
	</Screen>;
}

export async function runPuzzles() {
	while (true) {
		let z = await ask<Puzzle | typeof BACK>(r => <PuzzleList onPick={r} onBack={() => r(BACK)} />);
		if (z === BACK) return;
		puzzle: while (true) {
			const cur = z as Puzzle;
			const act0 = await ask<'go' | 'show' | 'back'>(r => <PuzzleIntro z={cur} onGo={() => r('go')} onShow={() => r('show')} onBack={() => r('back')} />);
			if (act0 === 'back') break;
			while (true) {
				let step = 0;
				const res = await battle({ ...(act0 === 'show' ? { auto: () => cur.sol[step++] || null, autoMsg: '정답을 보는 중…' } : {}), gen: 9 as any, doubles: false, aiSkill: 1, noRecord: true, ruleId: cur.rule, puzzle: cur.cfg, puzzleInfo: () => <><p class="pz-note">{cur.cfg.limit}턴 안에 모두 쓰러뜨리세요</p><Board z={cur} /><RuleList /></>,
					label: `퍼즐 ${PUZZLES.indexOf(cur) + 1}`, bg: 'factory',
					p1: { name: playerName(), team: cur.mine.map(cloneSet), sprite: playerSprite() }, p2: { name: '상대', team: cur.foes.map(cloneSet), sprite: 'scientist' } });
				if (act0 === 'show') { if (res.retry) continue; continue puzzle; }   // 정답 재생: 도전 횟수·해결에 넣지 않음
				upd(cur.id, r => { r.n++; if (res.win) r.ok = true; });
				if (res.retry) continue;
				const next = PUZZLES[PUZZLES.indexOf(cur) + 1];
				const act = await ask<'again' | 'next' | 'view' | 'list'>(r => res.win
					? <InfoScreen title="배틀 퍼즐" heading="정답!" lines={[`「${cur.name}」 해결 · 도전 ${loadRec()[cur.id].n}회`]} actions={[...(next ? [{ label: '다음 문제', onClick: () => r('next' as const) }] : []), { label: '다시 풀기', kind: 'ghost' as const, onClick: () => r('again') }, { label: '문제 목록', kind: 'ghost' as const, onClick: () => r('list') }]} />
					: <InfoScreen title="배틀 퍼즐" heading="실패…" lines={['다른 순서를 생각해 보세요.']} actions={[{ label: '바로 다시', onClick: () => r('again') }, { label: '문제 다시 보기', kind: 'ghost' as const, onClick: () => r('view') }, { label: '문제 목록', kind: 'ghost' as const, onClick: () => r('list') }]} />);
				if (act === 'again') continue;
				if (act === 'next') { z = next; continue puzzle; }
				if (act === 'view') continue puzzle;
				break puzzle;
			}
		}
	}
}
