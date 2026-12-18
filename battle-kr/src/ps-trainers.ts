/** 쇼다운 스프라이트 서버의 트레이너 그림 전체 목록(`gen/ps-trainers.json` — play.pokemonshowdown.com/sprites/trainers/ 의 파일 이름)과 한국어 이름 붙이기.
 *  교환소의 「쇼다운 그림 모음」과 쇼다운 모드의 내 트레이너 그림 고르기가 같이 씀 */
import PS_TRAINERS from './gen/ps-trainers.json';
import TRAINER_CLASSES from './gen/trainer-classes.json';
import { NAMED, namedSprite } from './trainers';
import { PLAYER_SPRITES } from './trainer-lines';

export const PS_TRAINER_IDS = PS_TRAINERS as string[];
const SUFFIX: [RegExp, (m: RegExpExecArray) => string][] = [
	[/^gen(\d)$/, m => `${m[1]}세대`], [/^gen1rb$/, () => '1세대 적·녹'], [/^gen1(two)?$/, () => '1세대'], [/^gen2jp$/, () => '2세대 일본판'], [/^gen3jp$/, () => '3세대 일본판'], [/^gen3rs$/, () => '3세대 루비·사파이어'],
	[/^gen4dp$/, () => '4세대 DP'], [/^gen4pt$/, () => '4세대 Pt'], [/^gen5bw$/, () => '5세대 BW'], [/^gen5bw2$/, () => '5세대 BW2'], [/^gen6xy$/, () => '6세대 XY'], [/^gen6oras$/, () => '6세대 ORAS'],
	[/^masters(\d*)$/, m => `마스터즈${m[1] ? ' ' + m[1] : ''}`], [/^lgpe$/, () => '레츠고'], [/^usum$/, () => '울트라썬·문'], [/^conquest$/, () => '노부나가의 야망'], [/^anime(\d*)$/, m => `애니메이션${m[1] ? ' ' + m[1] : ''}`],
	[/^lza$/, () => 'Z-A'], [/^pwt$/, () => 'PWT'], [/^contest$/, () => '콘테스트'], [/^league$/, () => '리그'], [/^casual$/, () => '평상복'], [/^festival$/, () => '축제'], [/^unite$/, () => '유나이트'], [/^go$/, () => 'GO'],
	[/^rse?$/, () => '루비·사파이어'], [/^e$/, () => '에메랄드'], [/^s$/, () => '스칼렛'], [/^v$/, () => '바이올렛'], [/^champion$/, () => '챔피언'], [/^(\d)$/, m => m[1]],
];
let base: Map<string, string> | null = null;
/** 일반 트레이너 직함의 그림 이름 (acetrainer …) — 이것으로 시작하는 다른 그림에 직함을 붙임 */
const classKeys = new Set<string>();
function names(): Map<string, string> {
	if (base) return base;
	base = new Map();
	for (const c of (TRAINER_CLASSES as any).classes as any[]) for (const [list, sex] of [[c.sprites_m, ''], [c.sprites_f, c.sprites_m?.length ? ' ♀' : '']] as [string[], string][])
		for (const sp of list || []) { const b = sp.replace(/-.*$/, ''); if (!base.has(b)) { base.set(b, c.name + sex); classKeys.add(b); } if (!base.has(sp)) base.set(sp, c.name + sex); }
	for (const t of NAMED) { const sp = namedSprite(t); if (!base.has(sp)) base.set(sp, t.name); const b = sp.replace(/-.*$/, ''); if (!base.has(b)) base.set(b, t.name); if (!base.has(t.id)) base.set(t.id, t.name); }
	for (const p of PLAYER_SPRITES) { base.set(p.id, p.name); const b = p.id.replace(/-.*$/, ''); if (!base.has(b)) base.set(b, p.name); }
	return base;
}
/** 다른 곳에서 아는 이름을 더함 (교환소의 「그 밖의 인물」) */
export function addTrainerNames(list: [string, string][]) { const m = names(); for (const [sp, n] of list) { m.set(sp, n); const b = sp.replace(/-.*$/, ''); if (!m.has(b)) m.set(b, n); } }
/** 그림 이름 → 보여 줄 이름: 아는 인물·직함이면 한국어 + (판), 모르면 영어 이름 그대로 */
export function psTrainerName(id: string): string {
	const m = names();
	if (m.has(id)) return m.get(id)!;
	const parts = id.split('-');
	let b = m.get(parts[0]) || '';
	if (!b) {   // 아는 이름으로 시작하면 (acetrainersnow → 엘리트 트레이너 + snow) — 짧은 이름은 잘못 맞기 쉬워 6자 이상만
		let best = ''; for (const k of classKeys) if (k.length >= 6 && k.length > best.length && parts[0].startsWith(k)) best = k;
		const rest = parts[0].slice(best.length);
		b = best ? `${m.get(best)}${rest === 'f' ? ' ♀' : rest === 'm' ? ' ♂' : /^\d$/.test(rest) ? ' ' + rest : ` (${rest})`}` : parts[0];
	}
	const tags = parts.slice(1).map(s => { for (const [re, f] of SUFFIX) { const x = re.exec(s); if (x) return f(x); } return s; });
	return tags.length ? `${b} (${tags.join(' ')})` : b;
}
/** 교환소 묶음 이름: 그림이 어느 판의 것인지 */
export function psTrainerGroup(id: string): string {
	const s = id.split('-').slice(1).join('-');
	const g = /gen(\d)/.exec(s);
	if (g) return `쇼다운 그림 모음 · ${g[1]}세대풍`;
	if (/masters/.test(s)) return '쇼다운 그림 모음 · 마스터즈풍';
	if (/lgpe|usum|lza|conquest|unite|go$/.test(s)) return '쇼다운 그림 모음 · 외전';
	return s ? '쇼다운 그림 모음 · 다른 옷' : '쇼다운 그림 모음 · 기본';
}
