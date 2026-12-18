/**
 * Pokémon Showdown 시뮬레이터는 Node 에서 `require(동적경로)` 로 데이터를 읽는다.
 * 브라우저에서는 그럴 수 없으므로, 필요한 데이터 모듈을 정적으로 묶어 두고
 * 전역 `require` 를 흉내 내 경로 → 모듈을 돌려준다.
 */
import * as base_abilities from '../../../data/abilities';
import { Pokemon } from '../../../sim/pokemon';
import * as base_aliases from '../../../data/aliases';
import * as base_conditions from '../../../data/conditions';
import * as base_formatsdata from '../../../data/formats-data';
import * as base_items from '../../../data/items';
import * as base_moves from '../../../data/moves';
import * as base_natures from '../../../data/natures';
import * as base_pokedex from '../../../data/pokedex';
import * as base_rulesets from '../../../data/rulesets';
import * as base_scripts from '../../../data/scripts';
import * as base_typechart from '../../../data/typechart';

import * as rb_gen9 from '../../../data/random-battles/gen9/teams';

import * as formats from './formats';
import { RAW, maxSpecies, maxMove } from '../data';
import CHAMP from './champions-moves.json';
import { MD_ACC, MD_CHANCE, MD_ABILITIES } from './champions-md';
import { Conditions as CHAMP_CONDITIONS } from '../../../data/mods/champions/conditions';
import { Moves as CHAMP_MOD_MOVES } from '../../../data/mods/champions/moves';
import { Abilities as CHAMP_MOD_ABILITIES } from '../../../data/mods/champions/abilities';
import { Abilities as GEN8_ABILITIES } from '../../../data/mods/gen8/abilities';
import { Abilities as GEN7_ABILITIES } from '../../../data/mods/gen7/abilities';
import { Abilities as GEN6_ABILITIES } from '../../../data/mods/gen6/abilities';

/** 포켓몬 챔피언스 PP: 5→8, 10→12, 15→16, 20 이상→20 (1 같은 특수값은 그대로) */
export function championsPP(pp: number) { return pp >= 20 ? 20 : pp >= 15 ? 16 : pp >= 10 ? 12 : pp >= 5 ? 8 : pp; }

/** Showdown 의 champions 모드 데이터(inherit 방식)를 기본 데이터에 덮어씀. isNonstandard(챔피언스에 없는 것 표시)는 내셔널 도감 규칙이라 무시,
 *  값이 undefined 인 키는 그 동작을 없앰(예: 트림의 '나무열매를 먹어야 함' 제한), condition 은 inherit 이면 합침 */
export function applyChampionsMod(table: { [id: string]: any }, mod: { [id: string]: any }) {
	for (const [id, patch] of Object.entries(mod)) {
		const t = table[id];
		if (!t) continue;
		for (const [k, v] of Object.entries(patch)) {
			if (k === 'inherit' || k === 'isNonstandard') continue;
			if (k === 'condition' && (v as any)?.inherit && t.condition) { const { inherit, ...rest } = v as any; t.condition = { ...t.condition, ...rest }; }
			else t[k] = v;
		}
	}
}

/** 포켓몬 챔피언스 기술 사양 적용 (basePower·accuracy·type·secondary·self·boosts·flags·target·critRatio·ignoreAbility) */
export function applyChampionsMoves(Moves: { [id: string]: any }) {
	// 1) Showdown champions 모드의 기술 변경 (위력·명중·PP·앙코르·사슬묶기·저주·배수의진·속이다 첫 턴 제한 등)
	applyChampionsMod(Moves, CHAMP_MOD_MOVES as any);
	// 2) 앱 자체 목록 (Serebii 'Updated Attacks' — 겹치는 기술은 값이 같음)
	for (const [id, patch] of Object.entries(CHAMP as { [id: string]: any })) {
		if (id.startsWith('_')) continue;
		const m = Moves[id];
		if (!m) continue;
		for (const [k, v] of Object.entries(patch)) {
			if (k === 'secondary') { const sec = { ...(m.secondary || {}) }; for (const [sk, sv] of Object.entries(v as any)) if (sv !== '__keep__') sec[sk] = sv; m.secondary = sec; }
			else if (k === 'flags') m.flags = { ...(m.flags || {}), ...(v as any) };
			else if (k === 'self') m.self = { ...(m.self || {}), ...(v as any) };
			else m[k] = v;
		}
	}
	// PP: 챔피언스는 PP업 없이 5→8, 10→12, 15→16, 20 이상→20 (Pokébase 자료)
	for (const m of Object.values(Moves)) {
		if (!m || typeof m.pp !== 'number') continue;
		m.pp = championsPP(m.pp);
		m.noPPBoosts = true;
	}
	// 은혜갚기·화풀이: 친밀도와 관계없이 항상 102 (시뮬레이터가 요청 문자열에 콜백 값을 붙이므로 콜백은 남겨 둠)
	for (const id of ['return', 'frustration']) if (Moves[id]) { Moves[id].basePower = 102; Moves[id].basePowerCallback = () => 102; }
	// 소금절이: 매 턴 1/16 (물·강철 타입은 1/8) — 본가는 1/8·1/4
	if (Moves.saltcure?.condition) {
		Moves.saltcure.condition.onResidual = function (this: any, pokemon: any) {
			this.damage(pokemon.baseMaxhp / (pokemon.hasType(['Water', 'Steel']) ? 8 : 16));
		};
	}
}

/** 포켓몬 챔피언스 상태이상 (Showdown 의 champions 모드와 같음):
 *  마비 — 행동 불능 1/8 (본가 1/4) / 잠듦 — 2~3턴 (2턴째에 깰 확률 1/3, 본가 1~3턴) / 얼음 — 최대 3턴, 매 턴 1/4 로 녹음 (본가 1/5, 상한 없음)
 *  화상·독·맹독 등 지속 데미지는 본가와 같아 그대로 */
export function applyChampionsConditions(Conditions: { [id: string]: any }) {
	for (const [id, patch] of Object.entries(CHAMP_CONDITIONS as { [id: string]: any })) {
		if (!Conditions[id]) continue;
		const { inherit, ...rest } = patch;
		Object.assign(Conditions[id], rest);
	}
}

// ── 규칙의 포켓몬 풀에 따른 데이터 모드 ──
// 기본(gen9) = 스칼렛·바이올렛 사양 그대로. krchamp = 포켓몬 챔피언스 사양(전국도감 '최신'·챔피언스 풀),
// kr8·kr7·kr6 = 그 세대의 종족값·타입·특성·기술 수치, krmax = 무제한(세대 중 가장 강한 사양) (배틀 처리 방식은 9세대 그대로)
const cloneTable = (t: { [id: string]: any }) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v && typeof v === 'object' ? { ...v, ...(v.condition ? { condition: { ...v.condition } } : {}) } : v]));
// krchampc = 레귤레이션 M-C 까지의 사양(챔피언스 M-A/B/C 룰), krchamp = M-D 조정(champions-md.ts)을 얹은 최신 사양(전국도감·챔피언스 M-D)
const champMovesC = cloneTable((base_moves as any).Moves); applyChampionsMoves(champMovesC);
const champMoves = cloneTable(champMovesC);
for (const [id, acc] of Object.entries(MD_ACC)) if (champMoves[id]) champMoves[id].accuracy = acc;
for (const [id, ch] of Object.entries(MD_CHANCE)) if (champMoves[id]?.secondary) champMoves[id].secondary = { ...champMoves[id].secondary, chance: ch };
const champConditions = cloneTable((base_conditions as any).Conditions); applyChampionsConditions(champConditions);
const champAbilitiesC = cloneTable((base_abilities as any).Abilities); applyChampionsMod(champAbilitiesC, CHAMP_MOD_ABILITIES as any);
const champAbilities = cloneTable(champAbilitiesC);
for (const [id, patch] of Object.entries(MD_ABILITIES)) if (champAbilities[id]) Object.assign(champAbilities[id], patch);

const ABIL = (base_abilities as any).Abilities as { [id: string]: { name: string } };
/** 세대마다 배틀 성능이 다른 특성: 쇼다운의 gen8·gen7·gen6 모드에서 동작(이벤트 함수)을 바꾼 특성을 모두 가져와
 *  그 세대 이하 룰에 세대 순서대로 겹쳐 적용 (쇼다운의 gen6 ← gen7 ← gen8 상속과 같음). 설명은 data.ts ABIL_ERA_DESC */
const GEN_ABIL: { [g: number]: { [id: string]: any } } = { 8: GEN8_ABILITIES as any, 7: GEN7_ABILITIES as any, 6: GEN6_ABILITIES as any };
const NOT_BEHAVIOR = new Set(['inherit', 'rating', 'flags', 'isNonstandard', 'num', 'name', 'desc', 'shortDesc', 'isBreakable', 'isPermanent', 'suppressWeather']);
/** 노말스킨 6세대: Z기술·다이맥스 기술까지 노말로 바꿔서 제외 */
const ABIL_SKIP = new Set(['normalize']);
/** 무제한(너프 없음): 이 특성은 더 강했던 세대의 동작 */
const MAX_ABIL: { [id: string]: number } = { intrepidsword: 8, dauntlessshield: 8, protean: 8, libero: 8, transistor: 8, disguise: 7,
	galewings: 6, aerilate: 6, pixilate: 6, refrigerate: 6, parentalbond: 6, prankster: 6 };
/** 엔진 본체에서 세대를 보고 처리하는 6세대 동작을 특성으로 흉내 */
const GEN6_EXTRA: { [id: string]: any } = {
	// 부모유대: 두 번째 공격 1/4 → 1/2 (본체가 1/4 로 줄이므로 위력 2배)
	parentalbond: { inherit: true, onBasePowerPriority: 8, onBasePower(this: any, bp: number, pokemon: any, target: any, move: any) { if (move.multihitType === 'parentalbond' && move.hit > 1) return this.chainModify(2); } },
	// 짓궂은마음: 악타입에게도 통함 (본체의 악타입 무효는 pranksterBoosted 표시로 판단)
	prankster: { inherit: true, onModifyPriority(priority: number, pokemon: any, target: any, move: any) { if (move?.category === 'Status') return priority + 1; } },
};
function abilityAt(id: string, era: number) {
	if (ABIL_SKIP.has(id)) return null;
	const parts = [8, 7, 6].filter(g => g >= era).map(g => GEN_ABIL[g][id]).filter(a => a && Object.keys(a).some(k => !NOT_BEHAVIOR.has(k)));
	const extra = era <= 6 ? GEN6_EXTRA[id] : null;
	if (!parts.length && !extra) return null;
	const o: any = Object.assign({}, ...parts, extra || {}, { inherit: true });
	for (const k of NOT_BEHAVIOR) if (k !== 'inherit') delete o[k];
	return o;
}
function eraAbilities(era: '8' | '7' | '6' | 'max') {
	const out: { [id: string]: any } = {};
	const ids = new Set([...[8, 7, 6].flatMap(g => Object.keys(GEN_ABIL[g])), ...Object.keys(GEN6_EXTRA)]);
	for (const id of ids) {
		const a = era === 'max' ? (MAX_ABIL[id] ? abilityAt(id, MAX_ABIL[id]) : null) : abilityAt(id, +era);
		if (a) out[id] = a;
	}
	// 7세대 탈: 잠꼬대로 나온 구르기·아이스볼은 기술 상태가 없을 수 있음 → 만들어 줌 (9세대 엔진에서 오류 방지)
	if (out.disguise?.onDamage) {
		const orig = out.disguise.onDamage;
		out.disguise.onDamage = function (this: any, damage: number, target: any, source: any, effect: any) {
			if (effect && ['rollout', 'iceball'].includes(effect.id) && source && !source.volatiles?.[effect.id]) source.volatiles[effect.id] = { contactHitCount: 1 };
			return orig.call(this, damage, target, source, effect);
		};
	}
	return out;
}
/** 세대 모드: dex.json 의 세대 차이(e)로 종족·기술을 덮어씀 */
function eraMod(era: '8' | '7' | '6' | 'max') {
	const Pokedex: { [id: string]: any } = {}, Moves: { [id: string]: any } = {};
	for (const [id, sp] of Object.entries(RAW.species)) {
		if ((sp as any).fk) continue;
		const e = era === 'max' ? (sp.e ? maxSpecies(sp, sp.g[9]) : undefined) : sp.e?.[era];
		if (!e || !(base_pokedex as any).Pokedex[id]) continue;
		const patch: any = { inherit: true };
		if (e.bs) patch.baseStats = { hp: e.bs[0], atk: e.bs[1], def: e.bs[2], spa: e.bs[3], spd: e.bs[4], spe: e.bs[5] };
		if (e.t) patch.types = e.t;
		if (e.ab) { const keys = ['0', '1', 'H', 'S', '2', '3', '4', '5']; patch.abilities = Object.fromEntries(e.ab.map((a, i) => [keys[i], ABIL[a]?.name || a])); }
		Pokedex[id] = patch;
	}
	for (const [id, mv] of Object.entries(RAW.moves)) {
		const t = era === 'max' ? (mv.e ? maxMove(mv) : undefined) : mv.e?.[era];
		if (!t || !(base_moves as any).Moves[id]) continue;
		Moves[id] = { inherit: true, type: t[0], category: t[1], basePower: t[2], accuracy: t[3] === 0 ? true : t[3], pp: t[4], priority: t[5], target: t[6] };
	}
	// 8세대(소드·실드) 사양: 다이아이스는 싸라기눈 (9세대 이후 기본은 설경)
	if (era === '8') Moves.maxhailstorm = { ...(Moves.maxhailstorm || { inherit: true }), self: { onHit(this: any, source: any) { if (!source.volatiles['dynamax']) return; this.field.setWeather('hail'); } } };
	// 무제한: 상태이상(마비 1/8·잠듦 2~3턴·얼음 최대 3턴)·날씨·필드는 챔피언스 방식 (날씨·필드는 9세대와 같음)
	const extra = era === 'max' ? { conditions: { Conditions: champConditions } } : {};
	const Abilities = eraAbilities(era);
	if (era === 'max') {
		// 무제한: 챔피언스 M-D 의 명중률 상향과 특성 조정도 적용 (스톤샤워 풀죽음 30%는 낮추지 않음 — 너프 없음)
		for (const [id, acc] of Object.entries(MD_ACC)) { const cur = Moves[id]?.accuracy ?? (base_moves as any).Moves[id]?.accuracy; if (cur !== true) Moves[id] = { ...(Moves[id] || { inherit: true }), accuracy: Math.max(cur || 0, acc) }; }
		for (const [id, patch] of Object.entries(MD_ABILITIES)) Abilities[id] = { ...(Abilities[id] || {}), inherit: true, ...patch };
	}
	return { scripts: { Scripts: { inherit: 'gen9', gen: 9 } }, pokedex: { Pokedex }, moves: { Moves }, abilities: { Abilities }, ...extra };
}
const ERA_MODS = { kr8: eraMod('8'), kr7: eraMod('7'), kr6: eraMod('6'), krmax: eraMod('max') };
/** 커스텀 포켓몬(fakemon.ts)을 엔진 도감에: 기본 도감 표에 넣어 두고(아직 읽지 않은 모드가 물려받음), 이미 읽은 도감은 engine.ts 가 배틀 직전에 맞춤 */
export const FAKEMON_DEX: { [id: string]: any } = {};
export function registerFakemon(list: { id: string; name: string; types: string[]; bs: number[]; ability: string; look: string }[]) {
	const P: any = (base_pokedex as any).Pokedex;
	for (const id of Object.keys(FAKEMON_DEX)) { delete FAKEMON_DEX[id]; delete P[id]; }
	list.forEach((f, i) => { const L: any = P[f.look.toLowerCase().replace(/[^a-z0-9]/g, '')] || P.ditto;
		FAKEMON_DEX[f.id] = P[f.id] = { num: 20001 + i, name: f.name, types: f.types, baseStats: { hp: f.bs[0], atk: f.bs[1], def: f.bs[2], spa: f.bs[3], spd: f.bs[4], spe: f.bs[5] },
			abilities: { 0: (base_abilities as any).Abilities[f.ability]?.name || 'Pressure' }, heightm: L.heightm, weightkg: L.weightkg, color: L.color, eggGroups: ['Undiscovered'], gen: 9 }; });
}
/** 커스텀 메가진화(custom-mega.ts): 메가 모습은 도감에, 메가스톤은 도구 표에 — 대상 포켓몬 이름 그대로를 열쇠로 해서 폼(리전 폼 등)에도 줄 수 있음 */
export const CMEGA_DEX: { [id: string]: any } = {};
export const CMEGA_ITEMS: { [id: string]: any } = {};
export function registerCustomMegas(list: { id: string; name: string; base: string; types: string[]; bs: number[]; ability: string; look: string; stoneId: string; stoneName: string }[]) {
	const P: any = (base_pokedex as any).Pokedex, I: any = (base_items as any).Items, A: any = (base_abilities as any).Abilities;
	for (const id of Object.keys(CMEGA_DEX)) { delete CMEGA_DEX[id]; delete P[id]; }
	for (const id of Object.keys(CMEGA_ITEMS)) { delete CMEGA_ITEMS[id]; delete I[id]; }
	list.forEach((m, i) => { const L: any = P[m.look.toLowerCase().replace(/[^a-z0-9]/g, '')] || P.ditto;
		CMEGA_DEX[m.id] = P[m.id] = { num: 21001 + i, name: m.name, baseSpecies: m.base, forme: 'Mega', types: m.types, baseStats: { hp: m.bs[0], atk: m.bs[1], def: m.bs[2], spa: m.bs[3], spd: m.bs[4], spe: m.bs[5] },
			abilities: { 0: A[m.ability]?.name || 'Pressure' }, heightm: L.heightm, weightkg: L.weightkg, color: L.color, eggGroups: ['Undiscovered'], requiredItem: m.stoneName, gen: 9 };
		CMEGA_ITEMS[m.stoneId] = I[m.stoneId] = { name: m.stoneName, spritenum: 0, megaStone: { [m.base]: m.name }, itemUser: [m.base], num: 21001 + i, gen: 9,
			onTakeItem(this: any, item: any, source: any) { return !item.megaStone?.[source.baseSpecies.name] && !item.megaStone?.[source.baseSpecies.baseSpecies]; } }; });
}
/** 커스텀 특성(custom-ability.ts)을 엔진 도감에: 기본 특성 표에 넣어 두고, 이미 읽은 도감은 engine.ts 가 배틀 직전에 맞춤 */
export const CUSTOM_ABILITIES: { [id: string]: any } = {};
/** 커스텀 특성이 바탕으로 삼은 기존 특성들 (id → 기존 특성 id 들). `hasAbility` 가 바탕 특성도 지닌 것으로 답하게 함 */
export const CUSTOM_BASES: { [id: string]: string[] } = {};
const AB_META = new Set(['name', 'num', 'rating', 'desc', 'shortDesc', 'gen', 'isNonstandard', 'inherit', 'flags', 'kbase']);
/** 여러 특성의 같은 이벤트를 차례로 부름: 막는 답(null·false)이 나오면 거기서 끝, 숫자를 고쳐 돌려주면 다음 것에 그 값을 넘김 */
function composeHandlers(fns: Function[]) {
	if (fns.length === 1) return fns[0];
	return function (this: any, ...args: any[]) {
		let ret: any;
		for (const f of fns) {
			const r = f.apply(this, args);
			if (r === null || r === false) return r;
			if (r !== undefined) { ret = r; if (typeof args[0] === 'number' && typeof r === 'number') args[0] = r; }
		}
		return ret;
	};
}
/** 바탕 특성들(기존 특성)의 효과 + 직접 만든 규칙(own) → 특성 하나 */
function mergeAbility(own: any, bases: string[], A: any): any {
	const parts = [...bases.map(id => A[id]).filter(Boolean), own];
	if (parts.length === 1) return own;
	const out: any = { ...own, flags: {} }, fns: { [k: string]: Function[] } = {};
	for (const k of Object.keys(out)) if (typeof out[k] === 'function') delete out[k];
	for (const part of parts) {
		Object.assign(out.flags, part.flags || {});
		for (const k of Object.keys(part)) {
			if (AB_META.has(k)) continue;
			if (typeof part[k] === 'function') (fns[k] ||= []).push(part[k]);
			else if (part === own || out[k] === undefined) out[k] = part[k];
		}
	}
	for (const k in fns) out[k] = composeHandlers(fns[k]);
	return out;
}
let hasAbilityPatched = false;
function patchHasAbility() {
	if (hasAbilityPatched) return; hasAbilityPatched = true;
	const P: any = Pokemon.prototype, orig = P.hasAbility;
	P.hasAbility = function (this: any, ability: string | string[]) {
		if (orig.call(this, ability)) return true;
		const bases = CUSTOM_BASES[this.ability]; if (!bases) return false;
		const ids = (Array.isArray(ability) ? ability : [ability]).map(x => String(x).toLowerCase().replace(/[^a-z0-9]+/g, ''));
		return ids.some(id => bases.includes(id)) && !this.ignoringAbility();
	};
}
export function registerCustomAbilities(table: { [id: string]: any }) {
	const A: any = (base_abilities as any).Abilities;
	for (const id of Object.keys(CUSTOM_ABILITIES)) { delete CUSTOM_ABILITIES[id]; delete A[id]; delete CUSTOM_BASES[id]; }
	for (const id in table) {
		const bases: string[] = (table[id].kbase || []).filter((b: string) => A[b] && !/^customability\d+$/.test(b));
		if (bases.length) { CUSTOM_BASES[id] = bases; patchHasAbility(); }
		CUSTOM_ABILITIES[id] = A[id] = mergeAbility(table[id], bases, A);
	}
}
/** 커스텀 도구(custom-item.ts): 바탕 도구들의 이벤트를 합친 도구. `hasItem` 은 바탕 도구도 지닌 것으로 답함 (무거운부츠·방진고글처럼 엔진이 도구 이름으로 묻는 효과) */
export const CUSTOM_ITEMS: { [id: string]: any } = {};
export const CITEM_BASES: { [id: string]: string[] } = {};
let hasItemPatched = false;
function patchHasItem() {
	if (hasItemPatched) return; hasItemPatched = true;
	const P: any = Pokemon.prototype, orig = P.hasItem;
	P.hasItem = function (this: any, item: string | string[]) {
		if (orig.call(this, item)) return true;
		const bases = CITEM_BASES[this.item]; if (!bases) return false;
		const ids = (Array.isArray(item) ? item : [item]).map(x => String(x).toLowerCase().replace(/[^a-z0-9]+/g, ''));
		return ids.some(id => bases.includes(id)) && !this.ignoringItem();
	};
	// 풍선·검은철구는 엔진이 도구 이름을 직접 비교해서 따로 맞춤
	const grounded = P.isGrounded;
	P.isGrounded = function (this: any, negateImmunity = false) {
		const r = grounded.call(this, negateImmunity), bases = CITEM_BASES[this.item];
		if (!bases || this.ignoringItem()) return r;
		if (bases.includes('ironball')) return true;
		if (r === true && bases.includes('airballoon') && !('gravity' in this.battle.field.pseudoWeather) && !('ingrain' in this.volatiles) && !('smackdown' in this.volatiles)) return false;
		return r;
	};
}
export function registerCustomItems(list: { id: string; name: string; bases: string[] }[]) {
	const I: any = (base_items as any).Items;
	for (const id of Object.keys(CUSTOM_ITEMS)) { delete CUSTOM_ITEMS[id]; delete I[id]; delete CITEM_BASES[id]; }
	list.forEach((it, i) => {
		const bases = it.bases.filter(b => I[b] && !/^custom(item|stone)\d+$/.test(b));
		if (bases.length) { CITEM_BASES[it.id] = bases; patchHasItem(); }
		const merged = mergeAbility({ name: it.name, num: 22001 + i, gen: 9 }, bases, I);
		delete merged.megaStone; delete merged.megaEvolves; delete merged.zMove; delete merged.zMoveType; delete merged.zMoveFrom; delete merged.itemUser; delete merged.forcedForme;
		CUSTOM_ITEMS[it.id] = I[it.id] = { ...merged, name: it.name, num: 22001 + i, gen: 9, isNonstandard: undefined };
	});
}
/** 커스텀 기술(custom-move.ts)도 같은 식으로 */
export const CUSTOM_MOVES: { [id: string]: any } = {};
/** 엔진의 기존 기술 데이터 (커스텀 기술의 바탕) */
export const baseMove = (id: string): any => { const m = (base_moves as any).Moves[id]; return m && !/^custommove\d+$/.test(id) ? m : null; };
export function registerCustomMoves(table: { [id: string]: any }) {
	const M: any = (base_moves as any).Moves;
	for (const id of Object.keys(CUSTOM_MOVES)) { delete CUSTOM_MOVES[id]; delete M[id]; }
	for (const id in table) CUSTOM_MOVES[id] = M[id] = table[id];
}
export const MODS: string[] = ['krchamp', 'krchampc', ...Object.keys(ERA_MODS)];
const MOD_FILES: { [path: string]: any } = {
	'/ps/data/mods/krchamp/scripts': { Scripts: { inherit: 'gen9', gen: 9 } },
	'/ps/data/mods/krchamp/moves': { Moves: champMoves },
	'/ps/data/mods/krchamp/conditions': { Conditions: champConditions },
	'/ps/data/mods/krchamp/abilities': { Abilities: champAbilities },
	'/ps/data/mods/krchampc/scripts': { Scripts: { inherit: 'gen9', gen: 9 } },
	'/ps/data/mods/krchampc/moves': { Moves: champMovesC },
	'/ps/data/mods/krchampc/conditions': { Conditions: champConditions },
	'/ps/data/mods/krchampc/abilities': { Abilities: champAbilitiesC },
	...Object.fromEntries(Object.entries(ERA_MODS).flatMap(([m, files]) => Object.entries(files).map(([f, v]) => [`/ps/data/mods/${m}/${f}`, v]))),
};

const REGISTRY: { [path: string]: any } = {
	'/ps/data/abilities': base_abilities,
	'/ps/data/aliases': base_aliases,
	'/ps/data/conditions': base_conditions,
	'/ps/data/formats-data': base_formatsdata,
	'/ps/data/items': base_items,
	'/ps/data/moves': base_moves,
	'/ps/data/natures': base_natures,
	'/ps/data/pokedex': base_pokedex,
	'/ps/data/rulesets': base_rulesets,
	'/ps/data/scripts': base_scripts,
	'/ps/data/typechart': base_typechart,

	'/ps/data/random-battles/gen9/teams': rb_gen9,

	'/ps/config/formats': formats,
	...MOD_FILES,
};

function normalize(p: string, from = '/ps/sim') {
	const parts = (p.startsWith('/') ? p : from + '/' + p).split('/');
	const out: string[] = [];
	for (const part of parts) {
		if (!part || part === '.') continue;
		if (part === '..') out.pop();
		else out.push(part);
	}
	return '/' + out.join('/').replace(/\.(ts|js)$/, '');
}

function notFound(p: string) {
	const e: any = new Error(`Cannot find module '${p}'`);
	e.code = 'MODULE_NOT_FOUND';
	return e;
}

const fakeRequire: any = (p: string) => {
	if (p === 'node:crypto' || p === 'crypto') return globalThis.crypto;
	const key = normalize(p);
	const mod = REGISTRY[key];
	if (!mod) throw notFound(p);
	return mod;
};
fakeRequire.resolve = (p: string) => {
	const key = normalize(p);
	if (!REGISTRY[key]) throw notFound(p);
	return key;
};

(globalThis as any).__psRequire = fakeRequire;
