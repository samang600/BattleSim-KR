/** 쇼다운 가이드: 포켓몬 티어 · 형식별 규칙. 자료는 쇼다운 사이트의 공개 파일(`/data/formats.js`, `/data/formats-data.js`)을 그때그때 받아 씀
 *  (실행 코드가 아니라 자료만 들어 있는 파일이라 아래 `parseJs` 가 글자로 읽음 — 받은 것을 코드로 실행하지 않음).
 *  규칙 이름·설명 표는 엔진 자료에서 뽑은 `gen/ps-rules.json` (`scripts/gen-ps-rules.cjs`), 자주 보는 규칙은 `RULE_KO` 에 한국어로 */
import { h, Fragment } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { Screen, Modal, MiniSprite } from './ui/core';
import { RAW, toID, speciesKo, moveKo, abilityKo, itemKo } from './data';
import PS_RULES from './gen/ps-rules.json';

const DATA = 'https://play.pokemonshowdown.com/data/';
export interface GFormat { name: string; id: string; section: string; mod?: string; gameType?: string; team?: string; desc?: string; ruleset?: string[]; banlist?: string[]; unbanlist?: string[]; restricted?: string[] }
interface GData { formats: GFormat[]; tiers: { [id: string]: { tier?: string; doublesTier?: string; natDexTier?: string } } }

/** `exports.X = {…};` 꼴의 자료 파일을 글자로 읽음: 따옴표 없는 키·문자열·숫자·true/false/null·배열·객체만. 그 밖의 것이 나오면 실패 */
export function parseJs(src: string): any {
	let i = src.indexOf('=') + 1;
	const ws = () => { while (i < src.length && src.charCodeAt(i) <= 32) i++; };
	const str = (): string => {
		const q = src[i]; let j = i + 1;
		while (j < src.length && src[j] !== q) j += src[j] === '\\' ? 2 : 1;
		const raw = src.slice(i + 1, j); i = j + 1;
		if (!raw.includes('\\')) return raw;
		return JSON.parse('"' + (q === '"' ? raw : raw.replace(/\\'/g, "'").replace(/"/g, '\\"')) + '"');
	};
	const val = (): any => {
		ws(); const c = src[i];
		if (c === '{') {
			i++; const o: any = {};
			for (;;) {
				ws(); if (src[i] === '}') { i++; return o; }
				let k: string;
				if (src[i] === '"' || src[i] === "'") k = str(); else { const m = /^[\w$]+/.exec(src.slice(i, i + 80)); if (!m) throw new Error('key'); k = m[0]; i += k.length; }
				ws(); if (src[i] !== ':') throw new Error(':'); i++;
				o[k] = val(); ws(); if (src[i] === ',') i++;
			}
		}
		if (c === '[') { i++; const a: any[] = []; for (;;) { ws(); if (src[i] === ']') { i++; return a; } a.push(val()); ws(); if (src[i] === ',') i++; } }
		if (c === '"' || c === "'") return str();
		const m = /^(true|false|null|!0|!1|-?\d+(\.\d+)?)/.exec(src.slice(i, i + 30));
		if (!m) throw new Error('value @' + i);
		i += m[0].length;
		return m[0] === 'true' || m[0] === '!0' ? true : m[0] === 'false' || m[0] === '!1' ? false : m[0] === 'null' ? null : +m[0];
	};
	return val();
}

let cache: Promise<GData> | null = null;
export function loadGuide(): Promise<GData> {
	return cache ||= (async () => {
		const [f, t] = await Promise.all(['formats.js', 'formats-data.js'].map(async n => { const r = await fetch(DATA + n); if (!r.ok) throw new Error('자료를 받지 못했어요'); return parseJs(await r.text()); }));
		let section = '';
		const formats: GFormat[] = [];
		for (const x of f as any[]) { if (x.section) { section = x.section; continue; } if (x.name) formats.push({ ...x, id: toID(x.name), section, desc: x.desc ? String(x.desc).replace(/&eacute;/g, 'é').replace(/<[^>]+>/g, '') : undefined }); }
		return { formats, tiers: t };
	})().catch(e => { cache = null; throw e; });
}

// ── 티어 ──
type TierKind = 'tier' | 'doublesTier' | 'natDexTier';
const TIER_ORDER: { [k in TierKind]: string[] } = {
	tier: ['AG', 'Uber', 'OU', 'UUBL', 'UU', 'RUBL', 'RU', 'NUBL', 'NU', 'PUBL', 'PU', 'ZUBL', 'ZU', 'NFE', 'LC'],
	doublesTier: ['DUber', 'DOU', 'DBL', 'DUU', 'NFE', 'LC'],
	natDexTier: ['AG', 'Uber', 'OU', 'UUBL', 'UU', 'RUBL', 'RU', 'NFE', 'LC'],
};
const TIER_KO: { [t: string]: [string, string] } = {
	AG: ['무제한 (Anything Goes)', 'Ubers 에서도 금지된 포켓몬. 제한이 거의 없는 AG 형식에서만 쓸 수 있어요.'],
	Uber: ['우버', '전설의 포켓몬처럼 OU 에서 쓰기엔 너무 강해 금지된 포켓몬. Ubers 형식에서 씁니다.'],
	OU: ['OU (OverUsed)', '표준 싱글의 중심. OU 형식에서 일정 비율 이상 쓰이는 포켓몬이에요.'],
	UUBL: ['UUBL', 'OU 에서 자주 쓰이진 않지만 UU 에서는 너무 강해 금지된 포켓몬 (OU 에서는 사용 가능).'],
	UU: ['UU (UnderUsed)', 'OU 바로 아래 등급. OU·UUBL 포켓몬을 뺀 풀로 겨룹니다.'],
	RUBL: ['RUBL', 'RU 에서 금지된 포켓몬 (UU 에서는 사용 가능).'],
	RU: ['RU (RarelyUsed)', 'UU 아래 등급.'],
	NUBL: ['NUBL', 'NU 에서 금지된 포켓몬 (RU 에서는 사용 가능).'],
	NU: ['NU (NeverUsed)', 'RU 아래 등급.'],
	PUBL: ['PUBL', 'PU 에서 금지된 포켓몬 (NU 에서는 사용 가능).'],
	PU: ['PU', 'NU 아래 등급.'],
	ZUBL: ['ZUBL', 'ZU 에서 금지된 포켓몬 (PU 에서는 사용 가능).'],
	ZU: ['ZU (ZeroUsed)', '가장 아래의 사용률 등급.'],
	NFE: ['NFE', '아직 진화가 남은 포켓몬 (최종 진화가 아님). 따로 등급이 없으면 여기에 들어가요.'],
	LC: ['LC (리틀컵)', '진화하지 않은 첫 단계 포켓몬. 레벨 5 로 겨루는 리틀컵에서 씁니다.'],
	DUber: ['더블 우버', '더블 OU 에서 금지된 포켓몬.'],
	DOU: ['더블 OU', '표준 더블(6대6)의 중심 포켓몬.'],
	DBL: ['DBL', '더블 UU 에서 금지된 포켓몬 (더블 OU 에서는 사용 가능).'],
	DUU: ['더블 UU', '더블 OU 아래 등급.'],
};
const KIND_KO: [TierKind, string][] = [['tier', '싱글'], ['doublesTier', '더블'], ['natDexTier', '전국도감']];
const bare = (t: string) => t.replace(/[()]/g, '');

function Tiers({ data }: { data: GData }) {
	const [kind, setKind] = useState<TierKind>('tier'), [q, setQ] = useState(''), [open, setOpen] = useState('');
	const groups = new Map<string, string[]>();
	for (const [id, v] of Object.entries(data.tiers)) {
		const t = v[kind] || (kind !== 'tier' ? '' : ''); if (!t || t === 'Illegal' || t === 'Unreleased' || !(RAW.species as any)[id]) continue;
		const k = bare(t); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(id);
	}
	const ql = q.trim().toLowerCase().replace(/\s+/g, '');
	const hits = ql ? Object.keys(data.tiers).filter(id => (RAW.species as any)[id] && (id.includes(toID(ql)) && toID(ql) || speciesKo(id).replace(/\s+/g, '').includes(ql))).slice(0, 40) : [];
	const order = [...TIER_ORDER[kind], ...[...groups.keys()].filter(t => !TIER_ORDER[kind].includes(t))];
	return <>
		<div class="seg ps-filter">{KIND_KO.map(([k, l]) => <button class={kind === k ? 'on' : ''} onClick={() => { setKind(k); setOpen(''); }}>{l}</button>)}</div>
		<input class="search ps-search" value={q} placeholder="포켓몬 이름으로 티어 찾기 (예: 한카리아스)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
		{ql ? <>
			{!hits.length && <p class="muted ps-empty">찾는 포켓몬이 없어요</p>}
			{hits.map(id => { const v = data.tiers[id]; return <div class="ps-fmt-box pg-hit"><MiniSprite species={id} size={40} /><span class="grow"><b>{speciesKo(id)}</b>
				<small>싱글 {v.tier || '–'} · 더블 {v.doublesTier || '–'} · 전국도감 {v.natDexTier || '–'}</small></span></div>; })}
			<p class="muted small">괄호가 붙은 등급 (예: (OU))은 사용률 순위에는 없지만 그 등급 형식에서 쓸 수 있다는 뜻이에요. Illegal 은 지금 세대에 나오지 않는 포켓몬.</p>
		</> : order.filter(t => groups.has(t)).map(t => { const list = groups.get(t)!, ko = TIER_KO[t]; return <section class="pg-tier">
			<button class={'ps-row-main' + (open === t ? ' on' : '')} onClick={() => setOpen(open === t ? '' : t)}>
				<b>{open === t ? '▾' : '▸'} {ko ? ko[0] : t} <i class="ps-tag">{list.length}마리</i></b><small>{ko ? ko[1] : ''}</small>
			</button>
			{open === t && <div class="pg-mons">{list.slice(0, 240).map(id => <span><MiniSprite species={id} size={40} /><small>{speciesKo(id)}</small></span>)}</div>}
		</section>; })}
		{!ql && <p class="muted small">9세대 기준, 쇼다운(스모곤)이 사용률과 투표로 정하는 등급입니다. 위 등급의 포켓몬은 아래 등급 형식에서 쓸 수 없고, 아래 등급 포켓몬은 위에서 쓸 수 있어요. 챔피언스 형식은 등급 대신 레귤레이션의 등장 목록을 따릅니다.</p>}
	</>;
}

// ── 형식 규칙 ──
/** 자주 보는 규칙의 한국어 이름과 설명 */
const RULE_KO: { [id: string]: [string, string] } = {
	standard: ['표준 규칙 (싱글)', '스모곤 싱글 등급의 기본 묶음: 팀 미리보기, 같은 포켓몬 금지, 잠듦 제한, 일격기·회피 올리기 금지 등'],
	standardag: ['최소 규칙 (AG)', '게임에서 얻을 수 있는 포켓몬·기술만, 팀 미리보기, 끝나지 않는 배틀 금지'],
	standarddoubles: ['표준 규칙 (더블)', '스모곤 더블 등급의 기본 묶음'],
	standardnatdex: ['표준 규칙 (전국도감)', '지난 세대의 포켓몬·기술·메가진화·Z기술을 허용하는 전국도감 묶음'],
	standardoms: ['표준 규칙 (기타 메타)', '기타 메타게임의 기본 묶음'],
	standarddraft: ['표준 규칙 (드래프트)', '드래프트 리그의 기본 묶음'],
	flatrules: ['플랫 룰 (공식 대전 규칙)', '게임 공식 대전: 레벨 50 으로 맞춤, 같은 포켓몬·같은 도구 금지, 환상의 포켓몬과 제한 전설 금지, 6마리를 보여 주고 일부만 선출'],
	limitonerestricted: ['제한 전설 1마리', '제한 전설(패키지 전설 등)을 팀에 1마리까지'],
	limittworestricted: ['제한 전설 2마리', '제한 전설을 팀에 2마리까지'],
	obtainable: ['게임에서 얻을 수 있는 것만', '실제 게임에서 얻을 수 있는 포켓몬·기술·특성·폼만 허용'],
	teampreview: ['팀 미리보기', '배틀 전에 서로의 6마리를 보고 선두를 정함'],
	speciesclause: ['같은 포켓몬 금지', '도감 번호가 같은 포켓몬을 팀에 둘 이상 넣을 수 없음'],
	nicknameclause: ['같은 별명 금지', '팀 안에서 별명이 겹치면 안 됨'],
	itemclause: ['같은 도구 금지', '같은 도구를 여러 마리에게 지니게 할 수 없음 (= 뒤의 숫자까지 허용)'],
	abilityclause: ['같은 특성 제한', '같은 특성을 가진 포켓몬 수 제한 (= 뒤의 숫자까지)'],
	ohkoclause: ['일격기 금지', '땅가르기·절대영도 같은 일격필살 기술 금지'],
	evasionclause: ['회피 올리기 금지', '회피율을 올리는 기술·특성·도구 금지'],
	evasionmovesclause: ['회피 기술 금지', '그림자분신·작아지기 금지'],
	evasionitemsclause: ['회피 도구 금지', '반짝가루·당근향로 금지'],
	evasionabilitiesclause: ['회피 특성 금지', '모래숨기·눈숨기 금지'],
	sleepclausemod: ['잠듦 제한', '상대 포켓몬을 한 번에 1마리까지만 잠재울 수 있음 (이미 잠든 포켓몬이 있으면 실패)'],
	sleepmovesclause: ['잠재우는 기술 금지', '상대를 잠재우는 기술 자체를 금지'],
	gravitysleepclause: ['중력 + 잠재우기 금지', '중력과 명중률 낮은 잠재우기 기술의 조합 금지'],
	endlessbattleclause: ['끝나지 않는 배틀 금지', '배틀이 끝나지 않게 만드는 조합 금지'],
	batonpassclause: ['바톤터치 제한', '바톤터치를 가진 포켓몬은 1마리까지, 능력 변화 넘기기 제한'],
	hppercentagemod: ['HP 퍼센트 표시', '상대 HP 를 퍼센트로 보여 줌'],
	cancelmod: ['선택 취소 허용', '상대가 고르기 전까지 내 선택을 취소할 수 있음'],
	illusionlevelmod: ['일루전 레벨 맞춤', '일루전으로 변한 포켓몬의 레벨도 변한 대상의 것으로 보임'],
	potd: ['오늘의 포켓몬', '서버가 정한 오늘의 포켓몬이 무작위 팀에 들어갈 수 있음'],
	littlecup: ['리틀컵', '진화하지 않은 첫 단계 포켓몬만, 레벨 5'],
	notfullyevolved: ['미진화만', '아직 진화가 남은 포켓몬만'],
	sametypeclause: ['한 타입 통일', '팀 전원이 타입 하나를 공유해야 함 (모노타입)'],
	forcemonotype: ['타입 지정', '팀 전원이 정해진 타입이어야 함'],
	megarayquazaclause: ['메가레쿠쟈 금지', '레쿠쟈의 메가진화 금지'],
	dynamaxclause: ['다이맥스 금지', '다이맥스를 쓸 수 없음 (거다이맥스 폼은 가능)'],
	terastalclause: ['테라스탈 금지', '테라스탈을 쓸 수 없음'],
	zmoveclause: ['Z기술 금지', 'Z기술을 쓸 수 없음'],
	openteamsheets: ['팀 시트 공개', '서로 동의하면 배틀 전에 팀의 기술·도구·특성·테라타입을 보여 줌 (노력치·성격은 숨김)'],
	forceopenteamsheets: ['팀 시트 공개 (필수)', '배틀 전에 서로의 팀 시트를 반드시 공개'],
	vgctimer: ['VGC 타이머', '공식 대회 시간: 팀 미리보기 90초, 내 시간 7분, 턴마다 55초'],
	teratypepreview: ['테라타입 미리보기', '팀 미리보기에서 테라타입도 보임'],
	bestof: ['다전제', '= 뒤의 숫자만큼의 판 중 과반을 먼저 이기면 승리'],
	adjustlevel: ['레벨 맞춤', '모든 포켓몬의 레벨을 = 뒤의 숫자로 맞춤'],
	adjustleveldown: ['레벨 내려 맞춤', '= 뒤의 숫자보다 높은 레벨은 그 숫자로 내림'],
	maxlevel: ['최고 레벨', '= 뒤의 숫자까지'], minlevel: ['최저 레벨', '= 뒤의 숫자부터'], defaultlevel: ['기본 레벨', '레벨을 적지 않으면 = 뒤의 숫자'],
	maxteamsize: ['팀 최대 마릿수', '= 뒤의 숫자까지'], minteamsize: ['팀 최소 마릿수', '= 뒤의 숫자부터'], pickedteamsize: ['선출 마릿수', '데려온 팀에서 = 뒤의 숫자만큼 골라 싸움 (Auto 는 형식에 따라)'],
	evlimit: ['노력치 합계', '= 뒤의 숫자까지 (Auto 는 세대의 기본값)'], maxmovecount: ['기술 칸 수', '= 뒤의 숫자까지'],
	onevsone: ['1대1', '1마리만 골라 겨룸'], twovstwo: ['2대2', '2마리만 골라 겨룸'],
	minsourcegen: ['얻은 세대 제한', '= 뒤의 세대 이후에 얻은 포켓몬만 (공식 대전의 출신 표시)'],
	natdexmod: ['전국도감 모드', '지난 세대의 포켓몬·기술·메가진화·Z기술이 돌아옴'],
	inversemod: ['역배틀', '타입 상성이 뒤집힘'],
	dctimer: ['접속 끊김 타이머', '접속이 끊기면 따로 시간을 잼'], blitz: ['블리츠 타이머', '아주 짧은 제한 시간'],
	speciesrevealclause: ['폼 공개', '겉모습이 같은 폼도 팀 미리보기에서 구분해 보여 줌'],
	evlimits: ['노력치 제한', '능력치마다 노력치 범위를 정함'],
};
const rules = PS_RULES as { [id: string]: { n: string; d?: string; r?: string[]; b?: string[] } };
/** 규칙 한 줄 → [표시 이름, 설명, 딸린 규칙] */
function ruleInfo(raw: string): { name: string; desc: string; off: boolean; sub: string[]; ban: string[] } {
	const off = raw.startsWith('!'); let s = off ? raw.replace(/^!+/, '') : raw;
	const [nm, v] = s.split(/\s*=\s*/); const id = toID(nm), ko = RULE_KO[id], en = rules[id];
	const name = (ko ? ko[0] : en?.n || nm) + (v ? ` = ${v === 'Auto' ? '자동' : v}` : '');
	return { name, desc: ko ? ko[1] : en?.d || '', off, sub: en?.r || [], ban: en?.b || [] };
}
const BAN_KO: { [t: string]: string } = { Mythical: '환상의 포켓몬', 'Restricted Legendary': '제한 전설', 'Sub-Legendary': '준전설', Legendary: '전설의 포켓몬', Paradox: '패러독스 포켓몬', 'Ultra Beast': '울트라비스트', Unreleased: '미공개', Unobtainable: '얻을 수 없는 것', Nonexistent: '없는 것', Past: '지난 세대 전용', Future: '다음 세대 전용', LGPE: '레츠고 전용', CAP: 'CAP (창작 포켓몬)', 'All Pokemon': '모든 포켓몬', 'All Items': '모든 도구', 'All Moves': '모든 기술', 'All Abilities': '모든 특성', NFE: '미진화(NFE)' };
/** 금지 목록의 한 항목 → 한국어 (포켓몬·기술·특성·도구 이름을 찾아 옮김, 등급 이름은 그대로) */
function banKo(raw: string): string {
	return raw.split(/\s*\+\s*/).map(part => {
		const m = /^(pokemon|move|ability|item|pokemontag|basepokemon):\s*(.+)$/i.exec(part); const t = m ? m[2] : part, kind = m ? m[1].toLowerCase() : '';
		if (BAN_KO[t]) return BAN_KO[t];
		const base = t.replace(/-Base$/, ''), id = toID(base), R = RAW as any;
		if ((!kind || kind === 'pokemon' || kind === 'basepokemon') && R.species[id]) return speciesKo(id) + (t.endsWith('-Base') ? ' (기본 폼)' : '');
		if ((!kind || kind === 'move') && R.moves[id]) return moveKo(id);
		if ((!kind || kind === 'ability') && R.abilities[id]) return abilityKo(id);
		if ((!kind || kind === 'item') && R.items[id]) return itemKo(id);
		return t;
	}).join(' + ');
}
const MOD_KO: [RegExp, string][] = [[/^champions/, '포켓몬 챔피언스'], [/^gen9$/, '9세대 (스칼렛·바이올렛)'], [/^gen8bdsp/, '8세대 BDSP'], [/^gen8/, '8세대 (소드·실드)'], [/^gen7letsgo/, '레츠고'], [/^gen7/, '7세대 (썬·문)'], [/^gen6/, '6세대 (XY·ORAS)'],
	[/^gen5/, '5세대 (BW)'], [/^gen4/, '4세대 (DPPt·HGSS)'], [/^gen3/, '3세대 (RSE·FRLG)'], [/^gen2/, '2세대 (금·은·크리스탈)'], [/^gen1/, '1세대 (적·녹·청·피카츄)'], [/^gen9legendsza/, '레전즈 Z-A']];
const GAME_KO: { [k: string]: string } = { singles: '싱글', doubles: '더블', triples: '트리플', multi: '멀티 (2대2 태그)', freeforall: '배틀로얄 (4인)', rotation: '로테이션' };

export function FormatRules({ f, onClose }: { f: GFormat; onClose: () => void }) {
	const [open, setOpen] = useState('');
	const rs = (f.ruleset || []).filter(r => !/^[-+*^]/.test(r)), inline = (f.ruleset || []).filter(r => /^[-+*^]/.test(r));
	const bans = [...(f.banlist || []), ...inline.filter(r => r[0] === '-').map(r => r.slice(1))], unb = [...(f.unbanlist || []), ...inline.filter(r => r[0] === '+').map(r => r.slice(1))];
	const chips = (list: string[], cls: string) => <div class="pg-chips">{list.map(b => <span class={cls}>{banKo(b)}</span>)}</div>;
	return <Modal title={f.name.replace(/^\[Gen (\d+)( [^\]]+)?\] /, '[$1세대$2] ')} onClose={onClose}>
		<div class="pg-rules">
			<p class="pg-meta">{[MOD_KO.find(([re]) => re.test(f.mod || ''))?.[1] || f.mod, GAME_KO[f.gameType || 'singles'] || f.gameType, f.team ? '무작위로 주어지는 팀' : '내 팀으로'].filter(Boolean).join(' · ')}</p>
			{f.desc && <p class="pg-desc">{f.desc}</p>}
			<h4>규칙</h4>
			{!rs.length && <p class="muted small">따로 정한 규칙이 없어요</p>}
			{rs.map(r => { const x = ruleInfo(r), more = x.sub.length + x.ban.length > 0; return <div class={'pg-rule' + (x.off ? ' off' : '')}>
				<button disabled={!more} onClick={() => setOpen(open === r ? '' : r)}><b>{x.off ? '(해제) ' : ''}{x.name}{more && <i>{open === r ? '▾' : '▸'}</i>}</b>{x.desc && <small>{x.desc}</small>}</button>
				{open === r && <div class="pg-sub">{x.sub.map(s => { const y = ruleInfo(s); return <span><b>{y.off ? '(해제) ' : ''}{y.name}</b>{y.desc && <small> — {y.desc}</small>}</span>; })}
					{x.ban.length > 0 && <span><b>금지</b><small> — {x.ban.map(banKo).join(', ')}</small></span>}</div>}
			</div>; })}
			{bans.length > 0 && <><h4>금지 <small>{bans.length}</small></h4>{chips(bans, 'ban')}</>}
			{unb.length > 0 && <><h4>금지에서 풀림 <small>{unb.length}</small></h4>{chips(unb, 'unban')}</>}
			{(f.restricted || []).length > 0 && <><h4>제한 <small>형식에 따라 수가 제한되거나 특별 규칙의 대상</small></h4>{chips(f.restricted!, 'res')}</>}
			<p class="muted small">쇼다운 서버의 지금 자료를 옮긴 것입니다. 금지 목록의 OU·Uber 같은 이름은 그 등급의 포켓몬 전체를 뜻해요 (티어 탭에서 확인).</p>
		</div>
	</Modal>;
}

function Formats({ data, first }: { data: GData; first?: string }) {
	const [q, setQ] = useState(''), [sel, setSel] = useState<GFormat | null>(() => data.formats.find(f => f.id === first) || null);
	const ql = q.trim().toLowerCase();
	const list = data.formats.filter(f => !ql || f.name.toLowerCase().includes(ql));
	const groups: [string, GFormat[]][] = [];
	for (const f of list) { const g = groups.find(x => x[0] === f.section); if (g) g[1].push(f); else groups.push([f.section, [f]]); }
	return <>
		<input class="search ps-search" value={q} placeholder="형식 검색 (OU, VGC, Champions…)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
		{!groups.length && <p class="muted ps-empty">해당하는 형식이 없어요</p>}
		{groups.slice(0, ql ? 99 : 99).map(([g, fs]) => <section>
			<h3 class="sec">{g} <small class="muted">{fs.length}</small></h3>
			{fs.map(f => <div class="ps-row"><button class="ps-row-main" onClick={() => setSel(f)}>
				<b>{f.name.replace(/^\[Gen (\d+)( [^\]]+)?\] /, '[$1세대$2] ')}</b>
				<small>{[GAME_KO[f.gameType || 'singles'], `규칙 ${(f.ruleset || []).length}`, (f.banlist || []).length ? `금지 ${(f.banlist || []).length}` : ''].filter(Boolean).join(' · ')}</small>
			</button></div>)}
		</section>)}
		{sel && <FormatRules f={sel} onClose={() => setSel(null)} />}
	</>;
}

/** 가이드 화면. first = 바로 열 형식 id */
export function Guide({ onBack, first }: { onBack: () => void; first?: string }) {
	const [tab, setTab] = useState<'tier' | 'fmt'>(first ? 'fmt' : 'tier');
	const [data, setData] = useState<GData | null>(null), [err, setErr] = useState('');
	const get = () => { setErr(''); loadGuide().then(setData, e => setErr(String(e?.message || e))); };
	useEffect(get, []);
	return <Screen top title="쇼다운 가이드" onBack={onBack} cls="wide-scr ps-scr">
		<div class="seg ps-tabs">{([['tier', '포켓몬 티어'], ['fmt', '형식별 규칙']] as const).map(([k, l]) => <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
		{err ? <div class="ps-box col"><span>자료를 받지 못했어요 — 인터넷 연결을 확인해 주세요</span><button class="btn ps-wide" onClick={get}>다시 받기</button></div>
			: !data ? <p class="muted ps-empty">쇼다운 서버에서 자료를 받는 중…</p>
			: tab === 'tier' ? <Tiers data={data} /> : <Formats data={data} first={first} />}
	</Screen>;
}
