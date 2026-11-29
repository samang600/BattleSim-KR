/** 커스텀 포켓몬(페이크몬) — 치트 팀 전용
 *  저장: localStorage `pkbkr:fakemon` = Fakemon[]. 이름·타입·종족값·기본 특성과 「모습」(기준 포켓몬 — 그림·울음소리·무게를 빌림)을 정함.
 *  그림을 직접 넣으면(내 포켓몬 그림 저장소, 키 = 페이크몬 id) 기준 포켓몬 그림 대신 그 그림(뒷모습이 없으면 앞모습).
 *  앱 데이터(RAW.species, fk 표시)와 엔진 도감(ps/registry.ts registerFakemon)에 같은 id 로 넣어, 배틀·화면이 보통 포켓몬처럼 다룸.
 *  무작위 팀·보통 팀의 포켓몬 목록·세대 모드에는 나오지 않음(fk 는 건너뜀). 온라인은 치트 팀을 쓰지 않으므로 해당 없음. */
import { RAW, toID } from './data';
import { load, save, loadTeams, saveTeams } from './store';
import { registerFakemon } from './ps/registry';

export interface Fakemon { id: string; n: string; t: string[]; bs: number[]; ab: string; look: string }
const KEY = 'fakemon';
export const FAKEMON_MAX = 60;
export function loadFakemon(): Fakemon[] { return load<Fakemon[]>(KEY, []).filter(f => f && /^fakemon\d+$/.test(f.id) && RAW.species[f.look] && !(RAW.species[f.look] as any).fk); }
export const isFakemon = (id: string) => !!(RAW.species[toID(id)] as any)?.fk;
const clamp = (v: any) => Math.max(1, Math.min(255, Math.round(+v) || 1));

/** 저장된 목록을 앱 데이터와 엔진 도감에 반영 (시작할 때, 바뀔 때마다) */
export function syncFakemon(list = loadFakemon()) {
	for (const id in RAW.species) if ((RAW.species[id] as any).fk) delete RAW.species[id];
	list.forEach((f, i) => {
		const lk: any = RAW.species[f.look], g: any = lk.g[9] || Object.values(lk.g)[0];
		(RAW.species as any)[f.id] = { n: f.n, en: 'Fakemon' + f.id.slice(7), num: 20001 + i, fk: 1, look: f.look,
			g: { 9: { t: f.t.slice(0, 2), bs: f.bs.map(clamp), ab: [f.ab], fe: 1, wt: g.wt, ls: [] } } };
	});
	registerFakemon(list.map(f => ({ id: f.id, name: 'Fakemon' + f.id.slice(7), types: f.t.slice(0, 2), bs: f.bs.map(clamp), ability: f.ab, look: (RAW.species[f.look] as any).en })));
}
export function saveFakemon(list: Fakemon[]) { save(KEY, list); syncFakemon(list); }
export function newFakemon(): Fakemon {
	const used = new Set(loadFakemon().map(f => f.id)); let n = 1; while (used.has('fakemon' + n)) n++;
	return { id: 'fakemon' + n, n: `커스텀 ${n}`, t: ['Normal'], bs: [80, 80, 80, 80, 80, 80], ab: 'pressure', look: 'ditto' };
}
/** 지우기: 이 포켓몬을 쓰던 팀에서도 뺌 (없는 포켓몬이 팀에 남으면 배틀을 시작할 수 없음) */
export function deleteFakemon(id: string) {
	saveTeams(loadTeams().map(t => t.sets.some(s => toID(s.species) === id) ? { ...t, sets: t.sets.filter(s => toID(s.species) !== id) } : t));
	saveFakemon(loadFakemon().filter(f => f.id !== id));
}
/** 이 포켓몬을 쓰는 팀 수 */
export const fakemonUses = (id: string) => loadTeams().filter(t => t.sets.some(s => toID(s.species) === id)).length;
