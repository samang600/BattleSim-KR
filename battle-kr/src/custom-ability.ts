/** 커스텀 특성 — 치트 팀 전용. 「언제 · (조건) → 무엇을」 규칙을 네 줄까지 조합해 만든다.
 *  저장: localStorage `pkbkr:cabilities` = CAbility[]. 앱 데이터(RAW.abilities, cu 표시)와 엔진 도감(ps/registry.ts registerCustomAbilities)에 같은 id(customability<n>)로 넣음.
 *  조건은 기존 특성들이 쓰는 것을 넓게: 기술의 타입·분류·성질(접촉·베기·펀치·깨물기·소리·파동·탄환·바람·춤)·상성·위력, 내 HP·상태이상·도구 유무, 날씨·필드.
 *  예) 원격 = 기술을 쓸 때 → 접촉하지 않게 / 예리함 = 베기 기술을 쓸 때 → 위력 ×1.5 / 불가사의부적 = 효과가 굉장하지 않은 기술을 맞을 때 → 무효
 *      색안경 = 효과가 별로인 기술을 쓸 때 → 위력 ×2 / 근성 = 상태이상일 때 항상 → 공격 ×1.5 / 쓱쓱 = 비일 때 항상 → 스피드 ×2
 *  엔진 쪽 동작은 buildAbility 가 규칙을 쇼다운 특성 이벤트(onStart·onBasePower·onTryHit …)로 옮김. AI 는 이 효과를 모르고 싸움. */
import { RAW, toID, typeKo } from './data';
import { load, save } from './store';
import { registerCustomAbilities } from './ps/registry';

export type When = 'start' | 'end' | 'use' | 'hit' | 'afterhit' | 'ko' | 'always';
export interface MoveFilter { type?: string; cat?: 'Physical' | 'Special' | 'Status'; flag?: string; eff?: 'super' | 'notsuper' | 'resist' | 'neutral'; bp?: number }
export interface StateCond { hp?: 'full' | 'half' | 'third' | 'quarter'; st?: 'any' | 'none' | string; wx?: string; tr?: string; ni?: boolean }
export interface CRule { w: When; f?: MoveFilter; s?: StateCond; e: string; /** 능력·타입·상태이상·날씨·필드 */ a?: string; /** 배율·랭크·% */ n?: number; /** 확률 % */ c?: number }
export interface CAbility { id: string; n: string; d?: string; rules: CRule[]; /** 바탕으로 삼는 기존 특성 id 들 — 그 효과를 그대로 지니고, rules 는 거기에 더해짐 */ base?: string[] }

const KEY = 'cabilities';
export const CAB_MAX = 60, RULE_MAX = 4, BASE_MAX = 3;
/** 바탕으로 고를 수 있는 기존 특성인가 */
export const canBase = (id: string) => { const a: any = (RAW.abilities as any)[id]; return !!a && !a.cu && id !== 'noability'; };
export const basesOf = (a: CAbility) => (a.base || []).filter(canBase).slice(0, BASE_MAX);
export const loadCAbilities = (): CAbility[] => load<CAbility[]>(KEY, []).filter(a => a && /^customability\d+$/.test(a.id) && Array.isArray(a.rules));
export const isCAbility = (id: string) => /^customability\d+$/.test(toID(id));

// ── 고를 수 있는 것 ──
export const WHENS: [When, string][] = [['start', '등장했을 때'], ['end', '턴이 끝날 때'], ['use', '기술을 쓸 때'], ['hit', '기술을 맞을 때'], ['afterhit', '기술을 맞은 뒤'], ['ko', '상대를 쓰러뜨렸을 때'], ['always', '항상']];
export const FLAGS: [string, string][] = [['contact', '접촉'], ['slicing', '베기'], ['punch', '펀치'], ['bite', '깨물기'], ['sound', '소리'], ['pulse', '파동'], ['bullet', '탄환·폭탄'], ['wind', '바람'], ['dance', '춤']];
export const EFFS: [string, string][] = [['super', '효과가 굉장한'], ['notsuper', '효과가 굉장하지 않은'], ['resist', '효과가 별로인'], ['neutral', '효과가 보통인']];
export const CATS: [string, string][] = [['Physical', '물리'], ['Special', '특수'], ['Status', '변화']];
export const HPS: [string, string][] = [['full', 'HP가 가득'], ['half', 'HP 절반 이하'], ['third', 'HP 1/3 이하'], ['quarter', 'HP 1/4 이하']];
export const STATUSES: [string, string][] = [['psn', '독'], ['tox', '맹독'], ['brn', '화상'], ['par', '마비'], ['slp', '잠듦'], ['frz', '얼음']];
export const WEATHERS: [string, string][] = [['sunnyday', '쾌청'], ['raindance', '비'], ['sandstorm', '모래바람'], ['snowscape', '눈']];
export const TERRAINS: [string, string][] = [['electricterrain', '일렉트릭필드'], ['grassyterrain', '그래스필드'], ['psychicterrain', '사이코필드'], ['mistyterrain', '미스트필드']];
export const STATS: [string, string][] = [['atk', '공격'], ['def', '방어'], ['spa', '특수공격'], ['spd', '특수방어'], ['spe', '스피드'], ['accuracy', '명중률'], ['evasion', '회피율']];
const BATTLE_STATS = STATS.slice(0, 5);
/** 효과: [id, 이름, 쓸 수 있는 「언제」, 값 종류(a: 고르는 것, n: 숫자, c: 확률)] */
export interface EffDef { id: string; name: string; on: When[]; a?: 'stat' | 'bstat' | 'type' | 'status' | 'weather' | 'terrain'; n?: 'mult' | 'rank' | 'pct' | 'plus'; c?: boolean; def?: Partial<CRule> }
export const EFFECTS: EffDef[] = [
	{ id: 'boost', name: '내 능력 랭크', on: ['start', 'end', 'afterhit', 'ko'], a: 'stat', n: 'rank', def: { a: 'atk', n: 1 } },
	{ id: 'foeboost', name: '상대 능력 랭크', on: ['start', 'afterhit'], a: 'stat', n: 'rank', def: { a: 'atk', n: -1 } },
	{ id: 'heal', name: '내 HP 회복', on: ['start', 'end', 'afterhit', 'ko'], n: 'pct', def: { n: 12 } },
	{ id: 'weather', name: '날씨를 바꿈', on: ['start'], a: 'weather', def: { a: 'raindance' } },
	{ id: 'terrain', name: '필드를 깖', on: ['start'], a: 'terrain', def: { a: 'grassyterrain' } },
	{ id: 'power', name: '기술 위력', on: ['use'], n: 'mult', def: { n: 1.5 } },
	{ id: 'accuracy', name: '기술 명중률', on: ['use'], n: 'mult', def: { n: 1.3 } },
	{ id: 'priority', name: '우선도', on: ['use'], n: 'plus', def: { n: 1 } },
	{ id: 'crit', name: '급소율 단계', on: ['use'], n: 'plus', def: { n: 1 } },
	{ id: 'stab', name: '자속 보정을 2배로', on: ['use'] },
	{ id: 'nocontact', name: '접촉하지 않는 기술로', on: ['use'] },
	{ id: 'settype', name: '기술 타입을 바꿈', on: ['use'], a: 'type', def: { a: 'Fairy' } },
	{ id: 'breaker', name: '상대 특성을 무시', on: ['use'] },
	{ id: 'taken', name: '받는 데미지', on: ['hit'], n: 'mult', def: { n: 0.75 } },
	{ id: 'immune', name: '무효', on: ['hit'] },
	{ id: 'absorb', name: '무효 · HP 회복', on: ['hit'], n: 'pct', def: { n: 25 } },
	{ id: 'absorbboost', name: '무효 · 내 능력 랭크', on: ['hit'], a: 'stat', n: 'rank', def: { a: 'spa', n: 1 } },
	{ id: 'hurt', name: '상대에게 데미지', on: ['afterhit'], n: 'pct', def: { n: 12 } },
	{ id: 'inflict', name: '상대를 상태이상으로', on: ['afterhit'], a: 'status', c: true, def: { a: 'par', c: 30 } },
	{ id: 'stat', name: '내 능력', on: ['always'], a: 'bstat', n: 'mult', def: { a: 'atk', n: 1.5 } },
	{ id: 'nostatus', name: '상태이상에 걸리지 않음', on: ['always'], a: 'status', def: { a: 'all' } },
	{ id: 'nodrop', name: '상대가 내 능력을 떨어뜨릴 수 없음', on: ['always'] },
	{ id: 'sturdy', name: 'HP가 가득일 때 일격에 쓰러지지 않음', on: ['always'] },
];
export const effDef = (id: string) => EFFECTS.find(e => e.id === id);
export const newRule = (w: When = 'start'): CRule => { const e = EFFECTS.find(x => x.on.includes(w))!; return { w, e: e.id, ...(e.def || {}) }; };
const lab = (l: [string, string][], k?: string) => l.find(x => x[0] === k)?.[1] || '';

// ── 설명 문구 ──
function filterText(f?: MoveFilter) {
	if (!f) return '';
	return [f.eff ? lab(EFFS, f.eff) : '', f.bp ? `위력 ${f.bp} 이하의` : '', f.type ? `${typeKo(f.type)}타입` : '', f.cat ? lab(CATS, f.cat) : '', f.flag ? lab(FLAGS, f.flag) : ''].filter(Boolean).join(' ');
}
function stateText(s?: StateCond) {
	if (!s) return '';
	return [s.hp ? lab(HPS, s.hp) + (s.hp === 'full' ? '일 때' : '일 때') : '', s.st ? (s.st === 'any' ? '상태이상일 때' : s.st === 'none' ? '상태이상이 아닐 때' : `${lab(STATUSES, s.st)} 상태일 때`) : '',
		s.wx ? `날씨가 ${lab(WEATHERS, s.wx)}일 때` : '', s.tr ? `${lab(TERRAINS, s.tr)}일 때` : '', s.ni ? '도구가 없을 때' : ''].filter(Boolean).join(' · ');
}
export function whenText(r: CRule) {
	const f = filterText(r.f), st = stateText(r.s);
	const base = r.w === 'use' ? `${f ? f + ' ' : ''}기술을 쓸 때` : r.w === 'hit' ? `${f ? f + ' ' : ''}기술을 맞을 때` : r.w === 'afterhit' ? `${f ? f + ' ' : ''}기술을 맞은 뒤` : r.w === 'always' ? (st ? '' : '항상') : lab(WHENS as any, r.w);
	return [st, base].filter(Boolean).join(' · ');
}
const sign = (n: number) => (n > 0 ? '+' : '') + n;
export function whatText(r: CRule): [string, string] {
	const d = effDef(r.e); if (!d) return ['', ''];
	const a = d.a === 'stat' || d.a === 'bstat' ? lab(STATS, r.a) : d.a === 'type' ? typeKo(r.a || '') + '타입' : d.a === 'status' ? (r.a === 'all' ? '모든 상태이상' : lab(STATUSES, r.a)) : d.a === 'weather' ? lab(WEATHERS, r.a) : d.a === 'terrain' ? lab(TERRAINS, r.a) : '';
	const v = d.n === 'mult' ? `×${r.n}` : d.n === 'rank' || d.n === 'plus' ? sign(r.n || 0) : d.n === 'pct' ? `${r.n}%` : '';
	const name = r.e === 'boost' ? `내 ${a}` : r.e === 'foeboost' ? `상대 ${a}` : r.e === 'stat' ? `내 ${a}` : r.e === 'weather' ? `날씨를 ${a}(으)로` : r.e === 'terrain' ? `${a}를 깖` : r.e === 'settype' ? `기술이 ${a}이 됨` : r.e === 'inflict' ? `${r.c || 100}% 확률로 상대를 ${a} 상태로`
		: r.e === 'nostatus' ? `${a}에 걸리지 않음` : r.e === 'absorbboost' ? `무효 · 내 ${a}` : d.name;
	return [name, v];
}
export function autoDesc(a: CAbility) {
	const b = basesOf(a).map(id => `「${(RAW.abilities as any)[id].n}」`).join(' + ');
	const r = a.rules.map(r => { const [n, v] = whatText(r); return `${whenText(r)} ${n}${v ? ' ' + v : ''}.`; }).join(' ');
	return [b ? `${b}의 효과.` : '', r].filter(Boolean).join(' ') || '효과 없음.';
}

// ── 앱 데이터·엔진에 반영 ──
export function syncCAbilities(list = loadCAbilities()) {
	const A: any = RAW.abilities;
	for (const id in A) if (A[id].cu) delete A[id];
	for (const a of list) A[a.id] = { n: a.n, d: a.d?.trim() || autoDesc(a), gen: 9, cu: 1 };
	registerCustomAbilities(Object.fromEntries(list.map(a => [a.id, buildAbility(a)])));
}
export function saveCAbilities(list: CAbility[]) { save(KEY, list); syncCAbilities(list); }
export function newCAbility(): CAbility {
	const used = new Set(loadCAbilities().map(a => a.id)); let n = 1; while (used.has('customability' + n)) n++;
	return { id: 'customability' + n, n: `커스텀 특성 ${n}`, rules: [newRule('start')] };
}

// ── 규칙 → 쇼다운 특성 ──
const HP_FRAC: { [k: string]: number } = { half: 1 / 2, third: 1 / 3, quarter: 1 / 4 };
function buildAbility(a: CAbility): any {
	const R = a.rules.filter(r => effDef(r.e)?.on.includes(r.w)).slice(0, RULE_MAX);
	const of = (w: When, e?: string) => R.filter(r => r.w === w && (!e || r.e === e));
	/** 내 상태 조건 */
	const state = (b: any, pk: any, s?: StateCond) => {
		if (!s) return true;
		if (s.hp === 'full' && pk.hp < pk.maxhp) return false;
		if (s.hp && s.hp !== 'full' && pk.hp > pk.maxhp * HP_FRAC[s.hp]) return false;
		if (s.st === 'any' && !pk.status) return false;
		if (s.st === 'none' && pk.status) return false;
		if (s.st && s.st !== 'any' && s.st !== 'none' && pk.status !== s.st && !(s.st === 'psn' && pk.status === 'tox')) return false;
		if (s.wx) { const w = pk.effectiveWeather(); const ok = s.wx === 'sunnyday' ? ['sunnyday', 'desolateland'] : s.wx === 'raindance' ? ['raindance', 'primordialsea'] : s.wx === 'snowscape' ? ['snowscape', 'hail'] : [s.wx]; if (!ok.includes(w)) return false; }
		if (s.tr && !b.field.isTerrain(s.tr)) return false;
		if (s.ni && pk.item) return false;
		return true;
	};
	/** 기술 조건 (def: 맞는 쪽 — 상성 계산) */
	const mv = (b: any, move: any, user: any, target: any, f?: MoveFilter) => {
		if (!f) return true;
		if (f.type && move.type !== f.type) return false;
		if (f.cat && move.category !== f.cat) return false;
		if (f.bp && !(move.basePower > 0 && move.basePower <= f.bp)) return false;
		if (f.flag) { if (f.flag === 'contact' ? !(user && target ? b.checkMoveMakesContact(move, user, target) : move.flags?.contact) : !move.flags?.[f.flag]) return false; }
		if (f.eff) {
			if (move.category === 'Status' || !target || move.type === '???') return false;
			let tm = 0; try { tm = target.runEffectiveness(move); } catch { return false; }
			if (f.eff === 'super' ? tm <= 0 : f.eff === 'notsuper' ? tm > 0 : f.eff === 'resist' ? tm >= 0 : tm !== 0) return false;
		}
		return true;
	};
	const run = (b: any, r: CRule, self: any, foe?: any) => {
		if (r.e === 'boost') b.boost({ [r.a || 'atk']: r.n || 1 }, self, self);
		else if (r.e === 'foeboost') { for (const t of foe ? [foe] : self.adjacentFoes()) { if (t.volatiles?.['substitute'] && !foe) b.add('-immune', t); else b.boost({ [r.a || 'atk']: r.n || -1 }, t, self, null, true); } }
		else if (r.e === 'heal') b.heal(self.baseMaxhp * (r.n || 12) / 100, self, self);
		else if (r.e === 'weather') b.field.setWeather(r.a || 'raindance');
		else if (r.e === 'terrain') b.field.setTerrain(r.a || 'grassyterrain');
		else if (r.e === 'hurt' && foe) b.damage(foe.baseMaxhp * (r.n || 12) / 100, foe, self);
		else if (r.e === 'inflict' && foe) { if (b.randomChance(Math.max(1, Math.min(100, r.c || 100)), 100)) foe.trySetStatus(r.a || 'par', self); }
	};
	const ab: any = { name: 'Custom Ability ' + a.id.slice(13), num: 9000 + +a.id.slice(13), flags: {}, rating: 3, kbase: basesOf(a) };
	if (of('start').length) ab.onStart = function (this: any, pk: any) { let shown = false; for (const r of of('start')) if (state(this, pk, r.s)) { if (!shown && (r.e === 'foeboost')) { this.add('-ability', pk, ab.name, 'boost'); shown = true; } run(this, r, pk); } };
	if (of('end').length) { ab.onResidualOrder = 28; ab.onResidualSubOrder = 2; ab.onResidual = function (this: any, pk: any) { if (!pk.hp) return; for (const r of of('end')) if (state(this, pk, r.s)) run(this, r, pk); }; }
	if (of('ko').length) ab.onSourceAfterFaint = function (this: any, _l: number, _t: any, source: any, effect: any) { if (effect && effect.effectType === 'Move') for (const r of of('ko')) if (state(this, source, r.s)) run(this, r, source); };
	if (of('afterhit').length) ab.onDamagingHit = function (this: any, _d: number, target: any, source: any, move: any) { for (const r of of('afterhit')) if (state(this, target, r.s) && mv(this, move, source, target, r.f)) run(this, r, target, source); };
	// 기술을 쓸 때
	const use = (e: string) => of('use', e);
	if (use('power').length) { ab.onBasePowerPriority = 21; ab.onBasePower = function (this: any, _bp: number, user: any, target: any, move: any) { for (const r of use('power')) if (state(this, user, r.s) && mv(this, move, user, target, r.f)) this.chainModify(r.n || 1); }; }
	if (use('accuracy').length) ab.onSourceModifyAccuracy = function (this: any, acc: any, target: any, source: any, move: any) { if (typeof acc !== 'number') return; for (const r of use('accuracy')) if (state(this, source, r.s) && mv(this, move, source, target, r.f)) this.chainModify(r.n || 1); };
	if (use('priority').length) ab.onModifyPriority = function (this: any, pr: number, pk: any, _t: any, move: any) { let p = pr; for (const r of use('priority')) if (state(this, pk, r.s) && mv(this, move, pk, null, { ...r.f, eff: undefined })) p += r.n || 1; return p; };
	if (use('crit').length) ab.onModifyCritRatio = function (this: any, cr: number, user: any, target: any, move: any) { let c = cr; for (const r of use('crit')) if (state(this, user, r.s) && mv(this, move, user, target, r.f)) c += r.n || 1; return c; };
	if (use('stab').length) ab.onModifySTAB = function (this: any, stab: number, source: any, target: any, move: any) { for (const r of use('stab')) if (state(this, source, r.s) && mv(this, move, source, target, r.f) && (move.forceSTAB || source.hasType(move.type))) return stab === 2 ? 2.25 : 2; };
	if (use('settype').length) { ab.onModifyTypePriority = -1; ab.onModifyType = function (this: any, move: any, pk: any) { for (const r of use('settype')) if (state(this, pk, r.s) && move.category !== 'Status' && !move.isZ && !(move.isMax && move.category !== 'Status' && false) && mv(this, move, pk, null, { ...r.f, eff: undefined })) { move.type = r.a || 'Normal'; break; } }; }
	if (use('nocontact').length || use('breaker').length) ab.onModifyMove = function (this: any, move: any, pk: any) {
		for (const r of use('nocontact')) if (state(this, pk, r.s) && mv(this, move, null, null, { ...r.f, eff: undefined })) delete move.flags['contact'];
		for (const r of use('breaker')) if (state(this, pk, r.s) && mv(this, move, null, null, { ...r.f, eff: undefined })) move.ignoreAbility = true;
	};
	// 기술을 맞을 때
	const hit = (e: string) => of('hit', e);
	if (hit('taken').length) ab.onSourceModifyDamage = function (this: any, _d: number, source: any, target: any, move: any) { for (const r of hit('taken')) if (state(this, target, r.s) && mv(this, move, source, target, r.f)) this.chainModify(r.n || 1); };
	const blocks = [...hit('immune'), ...hit('absorb'), ...hit('absorbboost')];
	if (blocks.length) ab.onTryHit = function (this: any, target: any, source: any, move: any) {
		if (target === source || move.id === 'struggle') return;
		for (const r of blocks) {
			if (!state(this, target, r.s)) continue;
			// 상성 조건만 있는 무효(불가사의부적 꼴)는 변화 기술을 막지 않음. 조건이 하나도 없으면 공격 기술만 막음
			if (!r.f && move.category === 'Status') continue;
			if (!mv(this, move, source, target, r.f)) continue;
			if (r.e === 'absorb') { if (!this.heal(target.baseMaxhp * (r.n || 25) / 100)) this.add('-immune', target, '[from] ability: ' + ab.name); }
			else if (r.e === 'absorbboost') { if (!this.boost({ [r.a || 'spa']: r.n || 1 })) this.add('-immune', target, '[from] ability: ' + ab.name); }
			else this.add('-immune', target, '[from] ability: ' + ab.name);
			return null;
		}
	};
	// 항상
	const al = (e: string) => of('always', e);
	const EV: { [k: string]: string } = { atk: 'onModifyAtk', def: 'onModifyDef', spa: 'onModifySpA', spd: 'onModifySpD', spe: 'onModifySpe' };
	for (const st of Object.keys(EV)) { const rs = al('stat').filter(r => (r.a || 'atk') === st); if (!rs.length) continue;
		ab[EV[st]] = function (this: any, _v: number, pk: any) { for (const r of rs) if (state(this, pk, r.s)) this.chainModify(r.n || 1); }; }
	if (al('nostatus').length) {
		const blocked = (b: any, pk: any, id: string) => al('nostatus').some(r => state(b, pk, r.s) && (r.a === 'all' || r.a === id || (r.a === 'psn' && id === 'tox')));
		ab.onSetStatus = function (this: any, status: any, target: any, _s: any, effect: any) { if (!blocked(this, target, status.id)) return; if (effect?.status) this.add('-immune', target, '[from] ability: ' + ab.name); return false; };
		ab.onUpdate = function (this: any, pk: any) { if (pk.status && blocked(this, pk, pk.status)) { this.add('-activate', pk, 'ability: ' + ab.name); pk.cureStatus(); } };
	}
	if (al('nodrop').length) ab.onTryBoost = function (this: any, boost: any, target: any, source: any, effect: any) {
		if (source && target === source) return; if (!al('nodrop').some(r => state(this, target, r.s))) return;
		let shown = false; for (const i in boost) if (boost[i] < 0) { delete boost[i]; shown = true; }
		if (shown && !effect?.secondaries && effect?.id !== 'octolock') this.add('-fail', target, 'unboost', '[from] ability: ' + ab.name, '[of] ' + target);
	};
	if (al('sturdy').length) { ab.onDamagePriority = -30; ab.onDamage = function (this: any, damage: number, target: any, _s: any, effect: any) {
		if (target.hp === target.maxhp && damage >= target.hp && effect && effect.effectType === 'Move') { this.add('-ability', target, ab.name); return target.hp - 1; } }; }
	return ab;
}
export { BATTLE_STATS };
