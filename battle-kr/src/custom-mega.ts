/** 커스텀 메가진화 — 기존 포켓몬·커스텀 포켓몬에게 새 메가진화를 줌 (치트 팀 전용)
 *  저장: localStorage `pkbkr:cmegas` = CMega[]. 대상(base)·이름·메가스톤 이름·타입·종족값·메가진화 뒤 특성·모습(빌린 포켓몬, 또는 넣은 그림 — 키 = 메가 id / id-back).
 *  앱 데이터에는 메가 모습(RAW.species `custommegaN`, cm 표시·bo)과 메가스톤(RAW.items `customstoneN`, cm 표시)으로 넣고,
 *  엔진에는 ps/registry.ts registerCustomMegas + engine.ts 가 배틀 직전에 맞춤. HP 는 본가처럼 대상과 같게 고정.
 *  포켓몬마다 2개까지(이미 메가진화가 있는 포켓몬도 2개 더). ai 를 켜면 치트 팀으로 도전할 때 일반 상대도 그 메가스톤을 쥠(data.ts megaStonesFor). */
import { RAW, toID } from './data';
import { load, save, loadTeams, saveTeams } from './store';
import { registerCustomMegas } from './ps/registry';

export interface CMega { id: string; base: string; n: string; stone: string; t: string[]; bs: number[]; ab: string; look: string; /** 종족값 합계 제한(+100) 풀기 */ free?: boolean; /** 일반 트레이너가 사용 */ ai?: boolean }
const KEY = 'cmegas';
export const CMEGA_MAX = 40, CMEGA_PER = 2, CMEGA_BONUS = 100;
const num = (id: string) => id.replace(/\D/g, '');
export const stoneIdOf = (megaId: string) => 'customstone' + num(megaId);
export const megaOfStone = (stoneId: string) => loadCMegas().find(m => stoneIdOf(m.id) === toID(stoneId));
const clamp = (v: any) => Math.max(1, Math.min(255, Math.round(+v) || 1));
const sp = (id: string): any => (RAW.species as any)[id];
const baseStats = (id: string): number[] => { const s = sp(id), g = s?.g?.[9] || (s && Object.values(s.g)[0]); return (g as any)?.bs || [80, 80, 80, 80, 80, 80]; };
export const cmegaBaseStats = baseStats;
/** 대상이 될 수 있는 포켓몬: 기존 포켓몬(배틀 중 모습 제외)과 커스텀 포켓몬 */
export const canMegaBase = (id: string) => { const s = sp(id), g = s?.g?.[9]; return !!s && !!g && !s.cm && !g.bo; };
export function loadCMegas(): CMega[] {
	return load<CMega[]>(KEY, []).filter(m => m && /^custommega\d+$/.test(m.id) && canMegaBase(m.base) && sp(m.look) && !sp(m.look).cm && !sp(m.look).fk);
}
export const megasOf = (base: string) => loadCMegas().filter(m => m.base === toID(base));

export function syncCMegas(list = loadCMegas()) {
	for (const id in RAW.species) if ((RAW.species[id] as any).cm) delete RAW.species[id];
	for (const id in RAW.items) if ((RAW.items[id] as any).cm) delete RAW.items[id];
	const eng: any[] = [];
	for (const m of list) {
		const b = sp(m.base), lk = sp(m.look), lg: any = lk.g[9] || Object.values(lk.g)[0];
		const bs = m.bs.map(clamp); bs[0] = baseStats(m.base)[0];
		const en = 'Custommega' + num(m.id), sid = stoneIdOf(m.id), sen = 'Customstone' + num(m.id);
		(RAW.species as any)[m.id] = { n: m.n, en, num: b.num, base: m.base, cm: 1, look: m.look, tier: 'Illegal',
			g: { 9: { t: m.t.slice(0, 2), bs, ab: [m.ab], fe: 1, bo: 1, req: sid, wt: lg.wt } } };
		(RAW.items as any)[sid] = { n: m.stone, d: `${b.n}에게 지니게 하면 배틀할 때 ${m.n}(으)로 메가진화할 수 있는 커스텀 메가스톤.`, gens: [9], mega: en, megaFrom: [b.en], cm: 1, ...(m.ai ? { ai: 1 } : {}) };
		eng.push({ id: m.id, name: en, base: b.en, types: m.t.slice(0, 2), bs, ability: m.ab, look: lk.en, stoneId: sid, stoneName: sen });
	}
	registerCustomMegas(eng);
}
export function saveCMegas(list: CMega[]) { save(KEY, list); syncCMegas(); }
export function newCMega(base: string): CMega {
	const used = new Set(load<CMega[]>(KEY, []).map(m => m?.id)); let n = 1; while (used.has('custommega' + n)) n++;
	const b = sp(base), g = b.g[9], bs = (g.bs as number[]).slice();
	// 기본: 합계 +100 을 HP 를 뺀 다섯 능력에 20씩
	for (let i = 1; i < 6; i++) bs[i] = Math.min(255, bs[i] + CMEGA_BONUS / 5);
	const nm = String(b.n).slice(0, 10);
	return { id: 'custommega' + n, base: toID(base), n: `메가${nm}`.slice(0, 12), stone: `${nm.slice(0, 8)}나이트`, t: (g.t as string[]).slice(0, 2), bs, ab: g.ab[0], look: b.fk ? b.look : toID(base) };
}
/** 지우기: 이 메가스톤을 쥔 팀의 포켓몬에서는 도구를 뺌 */
export function deleteCMega(id: string) {
	const sid = stoneIdOf(id);
	saveTeams(loadTeams().map(t => t.sets.some(s => toID(s.item) === sid) ? { ...t, sets: t.sets.map(s => toID(s.item) === sid ? { ...s, item: '' } : s) } : t));
	saveCMegas(load<CMega[]>(KEY, []).filter(m => m?.id !== id));
}
/** 대상 포켓몬(커스텀 포켓몬)이 지워질 때 딸린 메가진화도 지움 */
export function dropMegasOf(base: string) { for (const m of load<CMega[]>(KEY, []).filter(x => x?.base === base)) deleteCMega(m.id); }
