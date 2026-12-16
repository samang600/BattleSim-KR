/** 커스텀 기술 — 치트 팀 전용. 타입·분류·위력·명중·PP·우선도·대상·성질과 추가 효과(세 개까지)를 정해 만든다.
 *  저장: localStorage `pkbkr:cmoves` = CMove[]. 앱 데이터(RAW.moves, cu 표시)와 엔진 도감(ps/registry.ts registerCustomMoves)에 같은 id(custommove<n>)로 넣음.
 *  연출은 새로 그리지 않고 기존 기술(an)의 애니메이션·효과음을 빌림 — 배틀 화면이 customAnim 으로 바꿔서 재생. */
import { RAW, toID, typeKo } from './data';
import { load, save } from './store';
import { registerCustomMoves, baseMove } from './ps/registry';
import { STATS, STATUSES, WEATHERS, TERRAINS, FLAGS } from './custom-ability';

export interface MFx { k: string; a?: string; n?: number; c?: number }
export interface CMove { id: string; n: string; d?: string; type: string; cat: 'Physical' | 'Special' | 'Status'; bp: number; acc: number; pp: number; pri: number;
	target: 'normal' | 'allAdjacentFoes' | 'self' | 'allAdjacent'; flags: string[]; crit?: boolean; fx: MFx[]; /** 연출을 빌릴 기술 id */ an: string; /** 바탕으로 삼은 기존 기술 id — 그 기술의 고유 효과를 그대로 지니고, 위 수치와 fx 가 덮어쓰거나 더해짐 */ base?: string }
/** 바탕 기술로 쓸 수 있는가 (엔진에 있고 Z·다이맥스 기술이 아님) */
export const canBaseMove = (id: string) => { const b = baseMove(toID(id)); return !!b && !!(RAW.moves as any)[toID(id)] && !b.isZ && !b.isMax; };
/** 바탕 기술의 값으로 채운 커스텀 기술 (이름·설명은 그대로) */
export function fromBase(m: CMove, id0: string): CMove {
	const id = toID(id0), b = baseMove(id); if (!b || !canBaseMove(id)) return m;
	const st = b.category === 'Status';
	return { ...m, base: id, an: id, type: b.type, cat: b.category, bp: st ? 0 : Math.max(1, Math.min(250, b.basePower || 1)), acc: b.accuracy === true ? 0 : b.accuracy, pp: Math.min(40, b.pp || 5), pri: b.priority || 0,
		target: TARGETS.some(t => t[0] === b.target) ? b.target : 'normal', flags: FLAGS.map(f => f[0]).filter(f => b.flags?.[f]), crit: !!b.willCrit, fx: [] };
}
/** 바탕 기술의 대상이 고를 수 있는 넷 밖이면(자기 편 전체·필드 등) 바탕 것을 그대로 씀 */
export const baseTargetLocked = (m: CMove) => { const b = m.base ? baseMove(m.base) : null; return !!b && !TARGETS.some(t => t[0] === b.target); };
const KEY = 'cmoves';
export const CMOVE_MAX = 80, MFX_MAX = 3;
export const loadCMoves = (): CMove[] => load<CMove[]>(KEY, []).filter(m => m && /^custommove\d+$/.test(m.id));
export const isCMove = (id: string) => /^custommove\d+$/.test(toID(id));
export const TARGETS: [CMove['target'], string][] = [['normal', '1마리'], ['allAdjacentFoes', '상대쪽'], ['self', '자신'], ['allAdjacent', '모두']];
export const MOVE_FLAGS: [string, string][] = FLAGS;
/** 추가 효과: [id, 이름, 값 종류, 확률을 쓰는가, 기본값] */
export interface MFxDef { id: string; name: string; a?: 'stat' | 'status' | 'weather' | 'terrain'; n?: 'rank' | 'pct' | 'hits'; c?: boolean; def?: Partial<MFx>; /** 변화 기술에서만 / 공격 기술에서만 */ only?: 'status' | 'attack' }
export const MFX: MFxDef[] = [
	{ id: 'status', name: '상대를 상태이상으로', a: 'status', c: true, def: { a: 'brn', c: 30 } },
	{ id: 'foeboost', name: '상대 능력 랭크', a: 'stat', n: 'rank', c: true, def: { a: 'def', n: -1, c: 100 } },
	{ id: 'selfboost', name: '내 능력 랭크', a: 'stat', n: 'rank', c: true, def: { a: 'spe', n: 1, c: 100 } },
	{ id: 'flinch', name: '상대를 풀죽게', c: true, def: { c: 30 }, only: 'attack' },
	{ id: 'confuse', name: '상대를 혼란시킴', c: true, def: { c: 30 } },
	{ id: 'drain', name: '준 데미지만큼 HP 회복', n: 'pct', def: { n: 50 }, only: 'attack' },
	{ id: 'recoil', name: '준 데미지만큼 반동', n: 'pct', def: { n: 33 }, only: 'attack' },
	{ id: 'multihit', name: '연속 공격', n: 'hits', def: { n: 2 }, only: 'attack' },
	{ id: 'heal', name: '내 HP 회복', n: 'pct', def: { n: 50 }, only: 'status' },
	{ id: 'weather', name: '날씨를 바꿈', a: 'weather', def: { a: 'sunnyday' } },
	{ id: 'terrain', name: '필드를 깖', a: 'terrain', def: { a: 'electricterrain' } },
];
export const mfxDef = (id: string) => MFX.find(x => x.id === id);
export const newMFx = (cat: CMove['cat']): MFx => { const d = MFX.find(x => x.only !== (cat === 'Status' ? 'attack' : 'status'))!; return { k: d.id, ...(d.def || {}) }; };
const lab = (l: [string, string][], k?: string) => l.find(x => x[0] === k)?.[1] || '';
const sign = (n: number) => (n > 0 ? '+' : '') + n;
export function mfxText(f: MFx, cat: CMove['cat']): [string, string, string] {
	const d = mfxDef(f.k); if (!d) return ['', '', ''];
	const when = d.c && cat !== 'Status' && (f.c || 100) < 100 ? `${f.c}% 확률로` : cat === 'Status' ? '쓰면' : d.c ? '맞히면' : f.k === 'multihit' ? '한 번에' : '맞히면';
	const a = d.a === 'stat' ? lab(STATS, f.a) : d.a === 'status' ? lab(STATUSES, f.a) : d.a === 'weather' ? lab(WEATHERS, f.a) : d.a === 'terrain' ? lab(TERRAINS, f.a) : '';
	const what = f.k === 'status' ? `상대를 ${a} 상태로` : f.k === 'foeboost' ? `상대 ${a}` : f.k === 'selfboost' ? `내 ${a}` : f.k === 'weather' ? `날씨를 ${a}(으)로` : f.k === 'terrain' ? `${a}를 깖` : f.k === 'multihit' ? '연속 공격' : d.name;
	const v = d.n === 'rank' ? sign(f.n || 0) : d.n === 'pct' ? `${f.n}%` : d.n === 'hits' ? (f.n === 25 ? '2~5회' : `${f.n}회`) : '';
	return [when, what, v];
}
export function autoMoveDesc(m: CMove) {
	const fx = m.fx.map(f => { const [w, n, v] = mfxText(f, m.cat); return `${w} ${n}${v ? ' ' + v : ''}.`; }).join(' ');
	const head = m.cat === 'Status' ? '' : `${typeKo(m.type)}타입의 ${m.cat === 'Physical' ? '물리' : '특수'} 공격.${m.crit ? ' 반드시 급소에 맞는다.' : ''}${m.pri ? ` 우선도 ${sign(m.pri)}.` : ''} `;
	const base = m.base && (RAW.moves as any)[m.base] ? `「${(RAW.moves as any)[m.base].n}」의 효과. ` : '';
	return (head + base + fx).trim() || '효과 없음.';
}
export function newCMove(): CMove {
	const used = new Set(loadCMoves().map(m => m.id)); let n = 1; while (used.has('custommove' + n)) n++;
	return { id: 'custommove' + n, n: `커스텀 기술 ${n}`, type: 'Normal', cat: 'Physical', bp: 80, acc: 100, pp: 15, pri: 0, target: 'normal', flags: ['contact'], fx: [], an: 'tackle' };
}
const clamp = (v: any, a: number, b: number, d: number) => { const x = Math.round(+v); return isNaN(x) ? d : Math.max(a, Math.min(b, x)); };
/** 값 다듬기 (저장·엔진에 넣기 전) */
export function tidyMove(m: CMove): CMove {
	const cat = m.cat, st = cat === 'Status';
	return { ...m, bp: st ? 0 : clamp(m.bp, 1, 250, 80), acc: clamp(m.acc, 0, 100, 100), pp: clamp(m.pp, 1, 40, 15), pri: clamp(m.pri, -7, 5, 0), flags: (m.flags || []).filter(f => MOVE_FLAGS.some(x => x[0] === f) && !(st && f === 'contact' && false)),
		fx: (m.fx || []).filter(f => { const d = mfxDef(f.k); return d && d.only !== (st ? 'attack' : 'status'); }).slice(0, MFX_MAX), an: RAW.moves[toID(m.an)] && !isCMove(m.an) ? toID(m.an) : 'tackle', base: m.base && canBaseMove(m.base) && (baseMove(toID(m.base)).category === 'Status') === st ? toID(m.base) : undefined };
}
function buildMove(m0: CMove): any {
	const m = tidyMove(m0), st = m.cat === 'Status';
	const mv: any = { num: 9000 + +m.id.slice(10), name: 'Custom Move ' + m.id.slice(10), type: m.type, category: m.cat, basePower: m.bp, accuracy: m.acc ? m.acc : true, pp: m.pp, priority: m.pri, target: m.target,
		flags: { protect: 1, mirror: 1, ...(st ? {} : { metronome: 1 }), ...Object.fromEntries(m.flags.map(f => [f, 1])) }, secondary: null, rating: 3, noPPBoosts: true };
	const B = m.base ? baseMove(m.base) : null;
	if (B) {   // 바탕 기술: 고유 효과(이벤트·상태·장판 등)를 그대로 두고 수치만 덮어씀
		const own = { num: mv.num, name: mv.name, type: mv.type, category: mv.category, accuracy: mv.accuracy, pp: mv.pp, priority: mv.priority, noPPBoosts: true, rating: 3 };
		for (const k of Object.keys(mv)) delete mv[k];
		Object.assign(mv, B, own, { flags: { ...(B.flags || {}) } });
		delete mv.isNonstandard; delete mv.desc; delete mv.shortDesc;
		if (!st && !(B.basePowerCallback && !B.basePower)) mv.basePower = m.bp;
		for (const [f] of MOVE_FLAGS) { if (m.flags.includes(f)) mv.flags[f] = 1; else delete mv.flags[f]; }
		if (!baseTargetLocked(m)) mv.target = m.target;
	} else
	if (m.target === 'self') { delete mv.flags.protect; delete mv.flags.mirror; mv.flags.snatch = 1; }
	if (m.crit && !st) mv.willCrit = true;
	const secs: any[] = B ? (B.secondaries ? [...B.secondaries] : B.secondary ? [B.secondary] : []) : [], selfB: any = {}, foeB: any = {};
	const foeTarget = m.target !== 'self';
	for (const f of m.fx) {
		const c = Math.max(1, Math.min(100, f.c || 100)), n = f.n || 0;
		if (f.k === 'drain') mv.drain = [Math.max(1, Math.min(100, n || 50)), 100];
		else if (f.k === 'recoil') mv.recoil = [Math.max(1, Math.min(100, n || 33)), 100];
		else if (f.k === 'multihit') mv.multihit = n === 25 ? [2, 5] : Math.max(2, Math.min(5, n || 2));
		else if (f.k === 'heal') { mv.heal = [Math.max(1, Math.min(100, n || 50)), 100]; mv.flags.heal = 1; }
		else if (f.k === 'weather') mv.weather = f.a || 'sunnyday';
		else if (f.k === 'terrain') mv.terrain = f.a || 'electricterrain';
		else if (st) {   // 변화 기술: 확률 없이 바로
			if (f.k === 'status' && foeTarget) mv.status = f.a || 'brn';
			else if (f.k === 'confuse' && foeTarget) mv.volatileStatus = 'confusion';
			else if (f.k === 'foeboost' && foeTarget) foeB[f.a || 'def'] = Math.max(-6, Math.min(6, n || -1));
			else if (f.k === 'selfboost') selfB[f.a || 'spe'] = Math.max(-6, Math.min(6, n || 1));
		} else {         // 공격 기술: 추가 효과
			if (f.k === 'status') secs.push({ chance: c, status: f.a || 'brn' });
			else if (f.k === 'flinch') secs.push({ chance: c, volatileStatus: 'flinch' });
			else if (f.k === 'confuse') secs.push({ chance: c, volatileStatus: 'confusion' });
			else if (f.k === 'foeboost') secs.push({ chance: c, boosts: { [f.a || 'def']: Math.max(-6, Math.min(6, n || -1)) } });
			else if (f.k === 'selfboost') secs.push({ chance: c, self: { boosts: { [f.a || 'spe']: Math.max(-6, Math.min(6, n || 1)) } } });
		}
	}
	if (st) {
		if (m.target === 'self') { if (Object.keys(selfB).length) mv.boosts = selfB; }
		else { if (Object.keys(foeB).length) mv.boosts = foeB; if (Object.keys(selfB).length) mv.self = { ...(mv.self || {}), boosts: selfB }; }
	}
	if (secs.length === 1) { mv.secondary = secs[0]; delete mv.secondaries; } else if (secs.length > 1) { delete mv.secondary; mv.secondaries = secs; }
	return mv;
}
export function syncCMoves(list = loadCMoves()) {
	const M: any = RAW.moves;
	for (const id in M) if (M[id].cu) delete M[id];
	for (const m0 of list) { const m = tidyMove(m0); M[m.id] = { n: m.n, d: m.d?.trim() || autoMoveDesc(m), cu: 1, an: m.an, g: { 9: [m.type, m.cat, m.bp, m.acc, m.pp, m.pri, baseTargetLocked(m) ? baseMove(m.base!).target : m.target, m.flags.includes('contact') ? 1 : 0] } }; }
	registerCustomMoves(Object.fromEntries(list.map(m => [m.id, buildMove(m)])));
}
export function saveCMoves(list: CMove[]) { save(KEY, list.map(tidyMove)); syncCMoves(); }
/** 배틀 연출: 커스텀 기술이면 연출을 빌린 기술의 영어 이름 (아니면 null) */
export function customAnim(nameOrId: string): string | null { const m: any = RAW.moves[toID(nameOrId)]; return m?.cu ? m.an || 'tackle' : null; }
