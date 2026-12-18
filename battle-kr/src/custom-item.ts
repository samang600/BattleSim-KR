/** 커스텀 도구 (치트 팀 전용, 개발자 빌드에서 시험 중): 기존 도구를 바탕으로 최대 3개까지 합친 도구.
 *  저장: localStorage `pkbkr:citems` = CItem[]. 앱 데이터에는 RAW.items `customitemN`(cu 표시, gens 는 비워 일반 목록에 안 나옴)으로 넣고,
 *  엔진에는 `ps/registry.ts` 의 `registerCustomItems` 가 바탕 도구들의 이벤트를 합쳐 넣음(`hasItem` 은 바탕 도구도 지닌 것으로 답함).
 *  한 번 쓰고 사라지는 도구(열매 등)를 섞으면, 그것이 쓰이는 순간 도구가 통째로 사라짐 */
import { RAW, toID } from './data';
import { load, save } from './store';
import { registerCustomItems } from './ps/registry';

declare const __DEV_BUILD__: boolean;
export const CITEM_ON = typeof __DEV_BUILD__ !== 'undefined' && __DEV_BUILD__;
export interface CItem { id: string; n: string; d?: string; /** 바탕으로 삼는 기존 도구 id 들 (첫 도구의 그림을 씀) */ base: string[] }
const KEY = 'citems';
export const CITEM_MAX = 40, IBASE_MAX = 3;
/** 바탕으로 쓸 수 있는 기존 도구: 커스텀·볼·메가스톤·Z크리스탈 제외 (메가진화·Z기술은 따로 정해진 짝이 있어 합칠 수 없음) */
export const canBaseItem = (id: string) => { const it: any = (RAW.items as any)[id]; return !!it && !it.cu && !it.cm && !it.ball && !it.mega && !it.zt && it.gens?.length > 0; };
export const ibasesOf = (it: CItem) => (it.base || []).filter(canBaseItem).slice(0, IBASE_MAX);
export const loadCItems = (): CItem[] => CITEM_ON ? load<CItem[]>(KEY, []).filter(a => a && /^customitem\d+$/.test(a.id) && Array.isArray(a.base)) : [];
export const isCItem = (id: string) => /^customitem\d+$/.test(toID(id));
export function autoItemDesc(it: CItem) { const b = ibasesOf(it).map(id => `「${(RAW.items as any)[id].n}」`); return b.length ? `${b.join(' + ')}의 효과를 ${b.length > 1 ? '함께 ' : ''}지닌 도구.` : '효과 없음.'; }
export function syncCItems(list = loadCItems()) {
	const I: any = RAW.items;
	for (const id in I) if (I[id].cu) delete I[id];
	const eng: { id: string; name: string; bases: string[] }[] = [];
	for (const it of list) {
		const bases = ibasesOf(it);
		I[it.id] = { n: it.n, d: it.d?.trim() || autoItemDesc(it), gens: [], sp: bases[0] ? I[bases[0]].sp : 0, cu: 1, kb: bases };
		eng.push({ id: it.id, name: 'Customitem' + it.id.replace(/\D/g, ''), bases });
	}
	registerCustomItems(eng);
}
export function saveCItems(list: CItem[]) { save(KEY, list); syncCItems(list); }
export function newCItem(): CItem {
	const used = new Set(loadCItems().map(a => a.id)); let n = 1; while (used.has('customitem' + n)) n++;
	return { id: 'customitem' + n, n: `커스텀 도구 ${n}`, base: [] };
}
