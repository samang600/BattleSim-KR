/** 공용 UI 조각과 화면 전환 도우미 */
import ANI_INDEX from '../gen/ani-index.json';
import ANI_FLOAT from '../gen/ani-float.json';
import { aniLocalBase } from '../offline';
import { h, render, type ComponentChildren, type VNode } from 'preact';
import { useState, useRef, useLayoutEffect, useEffect } from 'preact/hooks';
import { spriteId, typeKo, speciesData, toID, RAW, type Gen } from '../data';
import { loadSettings } from '../store';
import { partBase } from '../offline';
import SPRITE_PAD from '../gen/sprite-pad.json';
import SPRITE_SCALE from '../gen/sprite-scale.json';
import ZA_MEGA from '../gen/za-mega-ids.json';
import ICON_INDEX from '../gen/icon-index.json';
import { getUserSprite, userSpriteKey } from '../user-sprites';
/** 정지 도트 그림의 아래 투명 여백(px) [앞, 뒤] — 발판에 딱 서도록 그만큼 내림 (scripts/sprite-pad.py) */
const PAD = SPRITE_PAD as { [id: string]: number[] };
/** 메가진화 등 바뀐 모습이 기본 모습보다 작아 보이지 않게 하는 배율 [정지 도트, 3D] (scripts/sprite-scale.py) */
const SCALE = SPRITE_SCALE as { [id: string]: number[] };

// ── 화면 전환: 모드 진행 코드를 async 함수로 쓰기 위한 도우미 ──
let setViewFn: ((v: VNode | null) => void) | null = null;
export function bindView(fn: (v: VNode | null) => void) { setViewFn = fn; }
export function show(node: VNode | null) { setViewFn?.(node); }
/** render(resolve) 가 그린 화면에서 resolve 가 불릴 때까지 기다림 */
/** 배틀 중 '메인 메뉴로' — 진행 중인 모드를 끝낸다 */
export class QuitToMenu extends Error { constructor() { super('quit'); } }
let aborting = false;
export function abortMode() { aborting = true; }
export function resetAbort() { aborting = false; }
export function ask<T>(render: (resolve: (v: T) => void) => VNode): Promise<T> {
	if (aborting) return Promise.reject(new QuitToMenu());
	return new Promise<T>(resolve => {
		let done = false;
		const once = (v: T) => { if (!done) { done = true; resolve(v); } };
		show(render(once));
	});
}

// ── 타입 색 ──
export const TYPE_COLOR: { [t: string]: string } = {
	Normal: '#9fa19f', Fire: '#e62829', Water: '#2980ef', Electric: '#d9b400', Grass: '#3fa129', Ice: '#3dcef3',
	Fighting: '#ff8000', Poison: '#9141cb', Ground: '#915121', Flying: '#81b9ef', Psychic: '#ef4179', Bug: '#91a119',
	Rock: '#afa981', Ghost: '#704170', Dragon: '#5060e1', Dark: '#624d4e', Steel: '#60a1b8', Fairy: '#ef70ef', Stellar: '#2b3a96', '???': '#68a090',
};

export function TypeBadge({ type, small }: { type: string; small?: boolean }) {
	return <span class={'type' + (small ? ' small' : '')} style={{ background: TYPE_COLOR[type] || '#888' }}>{typeKo(type)}</span>;
}

const SPRITE_HOST = 'https://play.pokemonshowdown.com/sprites';
/** 그림이 있는 곳: 내장(--full 빌드) 또는 내려받은 오프라인 묶음. 없으면 '' (인터넷) */
export const spriteBase = () => partBase('sprites');
/** 목록 아이콘용 정지 그림 주소 */
export const gen5Icon = (id: string) => (spriteBase() ? `${spriteBase()}gen5/${id}.png` : `${SPRITE_HOST}/gen5/${id}.png`);
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** 도구 아이콘 (쇼다운 아이템 아이콘 시트, 24×24) */
export function ItemIcon({ item, size = 24 }: { item: string; size?: number }) {
	const n = RAW.items[toID(item)]?.sp;
	if (!item || n === undefined) return <span class="item-icon none" style={{ width: size, height: size }} />;
	const k = size / 24;
	return <span class="item-icon" style={{ width: size, height: size, backgroundImage: spriteBase() ? `url(${spriteBase()}itemicons-sheet.png), url(${SPRITE_HOST}/itemicons-sheet.png)` : `url(${SPRITE_HOST}/itemicons-sheet.png)`,
		backgroundPosition: `${-(n % 16) * 24 * k}px ${-Math.floor(n / 16) * 24 * k}px`, backgroundSize: `${384 * k}px ${1152 * k}px` }} />;
}

/** 물리/특수/변화 아이콘 */
export function CatIcon({ cat }: { cat: string }) {
	const label = cat === 'Physical' ? '물리' : cat === 'Special' ? '특수' : '변화';
	return <span class={'cat-icon ' + cat.toLowerCase()} title={label}>{label}</span>;
}

// ── 움직이는 도트 그림: scripts/make-ani-sprites.py 가 만든 움직이는 WebP ──
// 웹: GitHub Pages 의 /ani/ 에서 그때그때 받음. 앱: 설정에서 묶음(zip)을 받아 두면 그곳(files/offline/ani…)에서, 아니면 인터넷에서
export const ANI_BASE = 'https://samang600.github.io/BattleSim-KR/ani/';
const ANI_IDS = new Set((ANI_INDEX as any).ids as string[]);
const ANI_NO = { back: new Set((ANI_INDEX as any).noBack as string[]), shiny: new Set(((ANI_INDEX as any).noShiny || []) as string[]), backShiny: new Set(((ANI_INDEX as any).noBackShiny || []) as string[]) };
const NONE = new Set<string>();
declare const __ANI_FIX__: Record<string, string>;
/** 손질한 움직이는 도트 (묶음 원본이 통통 튀어 보이는 그림 — scripts/calm-ani.py) */
const ANI_FIX: Record<string, string> = typeof __ANI_FIX__ === 'object' ? __ANI_FIX__ : {};
// 손질한 그림이 있으면 묶음에 없던 그림(메테노 코어)도 움직이는 도트로, 묶음에 없다고 적힌 뒷모습·이로치도 있는 것으로
for (const k of Object.keys(ANI_FIX)) { const m = /^(.*?)(-back)?(-shiny)?$/.exec(k)!; ANI_IDS.add(m[1]); (m[3] ? (m[2] ? ANI_NO.backShiny : ANI_NO.shiny) : m[2] ? ANI_NO.back : NONE).delete(m[1]); }
/** 배틀 밖에서 보이는 모습: 메테노는 배틀에 나오면 바로 유성의 모습이 되므로(리밋실드) 목록·팀 화면에서는 유성의 모습으로 보여 줌.
 *  쇼다운 데이터의 'Minior' 는 껍질이 벗겨진 코어라서, 배틀 화면(live)에서만 그 그림을 씀 */
export function shownSpecies(species: string): string { return toID(species) === 'minior' ? 'Minior-Meteor' : species; }
/** 이 그림의 움직이는 도트 주소 (설정이 꺼져 있거나 없는 그림이면 '') */
export function aniDotUrl(id: string, back: boolean, shiny: boolean, settings = loadSettings()): string {
	if (!settings.aniDot || settings.animatedSprites) return '';
	if (!ANI_IDS.has(id) || (shiny ? (back ? ANI_NO.backShiny : ANI_NO.shiny) : back ? ANI_NO.back : NONE).has(id)) return '';
	const fix = ANI_FIX[`${id}${back ? '-back' : ''}${shiny ? '-shiny' : ''}`];
	if (fix) return fix;
	const local = aniLocalBase(back, shiny);
	if (local) return `${local}${id}.webp`;
	return online() ? `${ANI_BASE}${back ? 'back' : 'front'}${shiny ? '-shiny' : ''}/${id}.webp` : '';
}
const isAniDot = (url: string) => url.startsWith('data:image/webp') || url.startsWith(ANI_BASE) || /\/ani(front|back)(shiny)?\/[^/]+\.webp$/.test(url);
const preloaded: { [url: string]: HTMLImageElement } = {};
/** 배틀 시작 전에 그림을 미리 받아 둔다 (교체 때 그림이 늦게 뜨는 것 방지) */
export function preloadSprite(species: string, back: boolean, shiny?: boolean) {
	const settings = loadSettings();
	const id = spriteId(species);
	const sh = shiny ? '-shiny' : '';
	const dot = aniDotUrl(id, back, !!shiny, settings);
	if ((!settings.animatedSprites && !dot) || !online() || dot.startsWith('file:')) return; // 앱 안의 그림은 받을 필요 없음
	const url = dot || `${SPRITE_HOST}/ani${back ? '-back' : ''}${sh}/${id}.gif`;
	if (preloaded[url]) return;
	const im = new Image(); im.decoding = 'async'; im.src = url; preloaded[url] = im;
}

/** 포켓몬 그림 (인터넷 연결 시 쇼다운 스프라이트, 실패하면 이름 카드) */
/** 움직이는 그림(GIF·WebP)을 속도를 바꿔 그리는 캔버스: rate 0.5 = 절반 속도, 0 = 첫 장면에서 멈춤.
 *  브라우저의 ImageDecoder 로 장면을 하나씩 꺼내 그림 — 못 쓰는 환경이거나 그림을 못 받으면 onFail 로 보통 그림(<img>)으로 돌아감 */
function AnimCanvas({ src, rate, cls, st, alt, onFail }: { src: string; rate: number; cls: string; st: any; alt: string; onFail: () => void }) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		let dead = false, timer = 0, dec: any = null;
		(async () => {
			try {
				const r = await fetch(src); if (!r.ok) throw new Error('fetch');
				const type = /webp/.test(src.slice(0, 40)) || /\.webp(\?|$)/.test(src) ? 'image/webp' : 'image/gif';
				dec = new (window as any).ImageDecoder({ data: await r.arrayBuffer(), type });
				await dec.tracks.ready; await dec.completed;
				const n = dec.tracks.selectedTrack?.frameCount || 1;
				let i = 0;
				const step = async () => {
					if (dead) return;
					const { image } = await dec.decode({ frameIndex: i });
					const cv = ref.current;
					if (dead || !cv) { image.close(); return; }
					if (cv.width !== image.displayWidth || cv.height !== image.displayHeight) { cv.width = image.displayWidth; cv.height = image.displayHeight; }
					const g = cv.getContext('2d'); if (g) { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(image, 0, 0); }
					cv.style.visibility = 'visible';
					const dur = Math.max(20, (image.duration || 80000) / 1000); image.close();
					if (rate > 0 && n > 1) { i = (i + 1) % n; timer = window.setTimeout(step, dur / rate); }
				};
				await step();
			} catch {
				if (dead) return;
				// 그림을 직접 읽을 수 없는 곳(다른 사이트의 그림): 멈춤만은 첫 장면을 그려서 해 줌, 느리게는 보통 그림으로
				if (rate > 0) { onFail(); return; }
				const im = new Image();
				im.onload = () => { const cv = ref.current; if (dead || !cv) return; cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d')?.drawImage(im, 0, 0); cv.style.visibility = 'visible'; };
				im.onerror = () => { if (!dead) onFail(); };
				im.src = src;
			}
		})();
		return () => { dead = true; clearTimeout(timer); try { dec?.close(); } catch { /* 이미 닫힘 */ } };
	}, [src, rate]);
	return <canvas ref={ref} width={1} height={1} class={cls} style={{ ...st, visibility: 'hidden' }} aria-label={alt} />;
}
export function Sprite({ species: species0, back, shiny, gen = 5, size = 96, anim, cls, tera, rate = 1, live }: {
	species: string; /** 배틀 화면의 포켓몬: 지금 모습 그대로 (메테노 코어) */ live?: boolean; back?: boolean; shiny?: boolean; gen?: Gen; size?: number; anim?: boolean; cls?: string; /** 테라스탈 타입: 그림 모양대로 반투명 보석 결을 겹침 */ tera?: string;
	/** 움직이는 그림의 속도 (상태 이상: 0.5 = 느리게, 0 = 멈춤). 1 이면 보통 그림 그대로 */ rate?: number;
}) {
	const species = live ? species0 : shownSpecies(species0);
	const [noCanvas, setNoCanvas] = useState(false);
	const settings = loadSettings();
	const id = species === 'substitute' ? 'substitute' : spriteId(species);
	const useAnim = (anim ?? settings.animatedSprites);
	const dot = anim === false ? '' : aniDotUrl(id, !!back, !!shiny, settings);
	const candidates = dot ? [dot, ...spriteCandidates(species, id, !!back, !!shiny, useAnim, gen)] : spriteCandidates(species, id, !!back, !!shiny, useAnim, gen);
	const [idx, setIdx] = useState(0);
	const [key, setKey] = useState(id + back + shiny + gen + useAnim + !!dot);
	const curKey = id + back + shiny + gen + useAnim + !!dot;
	if (key !== curKey) { setKey(curKey); setIdx(0); }
	if (idx >= candidates.length && id === 'substitute') {
		return <div class={'sub-doll ' + (cls || '')}>대타</div>;
	}
	if (idx >= candidates.length) {
		const s = speciesData(toID(species), gen);
		const color = TYPE_COLOR[s?.t[0] || 'Normal'];
		return <div class={'sprite-fallback ' + (cls || '')} style={{ width: size, height: size, borderColor: color }}>
			<span style={{ color }}>{(s?.n || species).slice(0, 4)}</span>
		</div>;
	}
	const cur = candidates[idx] || '';
	// 배틀 그림: 정지 도트 그림이면 측정해 둔 바닥 여백을, 움직이는 그림이면 대략값을 CSS 변수로
	const us = cur.startsWith('data:') ? getUserSprite(userSpriteKey(id, !!back, !!shiny)) : null;
	const isDot = isAniDot(cur);   // 움직이는 도트: 발이 그림 맨 아래(여백 0), 크기 그대로
	const pad = (cls === 'front' || cls === 'back') ? isDot ? 0 : us?.src === cur ? us.pad : (/\/gen5(-back)?(-shiny)?\/[^/]+\.png$/.test(cur) || cur.startsWith('data:image/png') || cur.includes(`/${(ZA_MEGA as any)[id]}.png`) ? (PAD[id]?.[back ? 1 : 0] ?? 8) : 4) : undefined;
	// 배틀 그림 크기 보정: 바뀐 모습 배율 × (3D 설정인데 3D 그림이 없어 도트 그림으로 나오면 3D 그림 크기에 맞춰 1.3배)
	const isAni = /\.gif$/.test(cur) || cur.startsWith('data:image/gif');
	// 앱에 넣은 큰 정지 그림(96칸보다 크고 여백 없이 잘린 그림): 다른 도트 그림과 키를 맞추고 발판에 그대로 세움
	const fit = cur.startsWith('data:image/png') && cur === CUSTOM_SPRITES[`${id}${back ? '-back' : ''}${shiny ? '-shiny' : ''}`] ? CUSTOM_FIT[id] : undefined;
	const ks = isDot ? 1 : fit && pad !== undefined ? fit : pad !== undefined ? (cur.includes(`/${id}.`) || cur.includes(`/${(ZA_MEGA as any)[id]}.png`) ? SCALE[id]?.[isAni ? 1 : 0] ?? 1 : 1) * (useAnim && !isAni ? 1.3 : 1) : 1;
	// 움직이는 도트는 그림 안에서 이미 떠서 오르내림(프레임 아래 빈 줄의 중간값) → 띄우는 높이(16)에서 그만큼 빼서 정지 도트와 같은 높이로
	const gap = isDot ? (ANI_FLOAT as any)[toID(species)]?.[back ? 1 : 0] : undefined;
	const st = { maxWidth: size, maxHeight: size, objectFit: 'contain', ...(pad !== undefined ? { '--pad': (fit ? 0 : pad) + 'px' } : {}), ...(ks !== 1 ? { '--ks': ks } : {}),
		...(gap ? { '--fy': `calc(var(--s) * ${Math.max(0, 16 - gap)}px)` } : {}) } as any;
	// 테라스탈: 그림 모양대로 반투명 보석 결을 겹치는 SVG 필터 (TeraFilters) — 다른 사이트 그림에도 쓸 수 있음
	const st2 = tera ? { ...st, filter: `url(#tera-${tera})` } : st, cn = 'sprite ' + (cls || '') + (isDot ? ' anidot' : '');
	// 상태 이상: 움직이는 그림이면 속도를 늦추거나 멈춰서 그림 (못 하면 보통 그림)
	if (rate !== 1 && (isAni || isDot) && !noCanvas && typeof (window as any).ImageDecoder === 'function') return <AnimCanvas key={cur + rate} src={cur} rate={rate} cls={cn} st={st2} alt={species} onFail={() => setNoCanvas(true)} />;
	return <img class={cn} src={cur} alt={species} loading="lazy" style={st2} onError={() => setIdx(idx + 1)} draggable={false} />;
}

/** 그림 후보 순서: 온라인이면 움직이는 그림 → 앱 안의 정지 그림 → 서버 정지 그림, 오프라인이면 앱 안의 그림부터 */
declare const __CUSTOM_SPRITES__: Record<string, string>;
/** 직접 만든 그림 (build.mjs 가 src/sprites-custom 에서 넣음): 앞모습만 있으면 뒷모습은 평소 그림 */
export const CUSTOM_SPRITES: Record<string, string> = typeof __CUSTOM_SPRITES__ === 'object' ? __CUSTOM_SPRITES__ : {};
declare const __CUSTOM_ANIM__: Record<string, string>;
/** 앱에 넣은 움직이는 그림 (서버에 없는 모습 — 메가지가르데) */
const CUSTOM_FIT: Record<string, number> = { 'zygarde-mega': 0.75 };
const CUSTOM_ANIM: Record<string, string> = typeof __CUSTOM_ANIM__ === 'object' ? __CUSTOM_ANIM__ : {};
function spriteCandidates(species: string, id: string, back: boolean, shiny: boolean, useAnim: boolean, gen: Gen): string[] {
	const b = back ? '-back' : '', sh = shiny ? '-shiny' : '';
	// 사용자가 넣은 그림: 정지 도트 그림이면 가장 먼저, 3D 그림 설정이면 다른 그림을 못 받을 때(이름 카드 대신)
	const fk = /^(fakemon|custommega)\d+$/.test(id);   // 커스텀 포켓몬에 넣은 그림: 뒷모습·색이 다른 모습이 없으면 앞모습, 그림 설정과 관계없이 그 그림
	// 앞·뒤를 따로 넣을 수 있음: 그쪽 그림이 없으면 — 뒷모습은 앞모습 그림, 앞모습은 빌린 포켓몬의 모습
	const user = (getUserSprite(userSpriteKey(id, back, shiny)) || (fk ? getUserSprite(userSpriteKey(id, back, false)) || (back ? getUserSprite(id) : null) : null))?.src;
	if (fk && user) return [user];
	if (fk) { const lk = (RAW.species as any)[id]?.look; if (lk) return spriteCandidates(lk, spriteId(lk), back, shiny, useAnim, gen); }
	const custom = CUSTOM_SPRITES[`${id}${b}${sh}`];
	if (user && !useAnim) return [user];
	// 앱에 넣은 도트 그림(9세대 진짜 뒷모습 등): 정지 그림 설정이면 그것, 3D 그림 설정이면 3D 그림이 먼저(못 받으면 도트)
	const canim = useAnim ? CUSTOM_ANIM[`${id}${b}${sh}`] : undefined;
	if (custom) { const l = canim ? [canim, custom] : useAnim && online() ? [`${SPRITE_HOST}/ani${b}${sh}/${id}.gif`, custom] : [custom]; return user ? [...l, user] : l; }
	const withUser = (l: string[]) => user ? [...l, user] : l;
	const sb = spriteBase();
	if (id === 'substitute') return sb ? [`${sb}substitutes/gen5${b}/substitute.png`, `${SPRITE_HOST}/substitutes/gen5${b}/substitute.png`] : [`${SPRITE_HOST}/substitutes/gen5${b}/substitute.png`];
	const local = [`${sb}gen5${b}${sh}/${id}.png`];
	// 앱에 없는 모습(일부 Z-A 메가 등)은 기본 모습으로
	const base = speciesData(toID(species), 9 as Gen)?.base;
	if (base) local.push(`${sb}gen5${b}${sh}/${spriteId(base)}.png`);
	const remote: string[] = [];
	if (useAnim) remote.push(`${SPRITE_HOST}/ani${b}${sh}/${id}.gif`, `${SPRITE_HOST}/gen5ani${b}${sh}/${id}.gif`);
	if (gen === 4) remote.push(`${SPRITE_HOST}/gen4${b}${sh}/${id}.png`);
	// 레전즈 Z-A 메가: 쇼다운 서버에 뒷모습이 없거나 흐릿해서 PokeAPI 도트 그림 (앱 오프라인 묶음과 같은 그림, scripts/fetch-za-megas.py)
	const za = (ZA_MEGA as { [id: string]: number })[id];
	const remoteStatic = za ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${back ? 'back/' : ''}${shiny ? 'shiny/' : ''}${za}.png` : `${SPRITE_HOST}/gen5${b}${sh}/${id}.png`;
	if (!sb) { const rb = base ? [`${SPRITE_HOST}/gen5${b}${sh}/${spriteId(base)}.png`] : []; return withUser(useAnim ? [...remote, remoteStatic, ...rb] : [remoteStatic, ...rb]); }
	if (!online()) return withUser([...local, remoteStatic]);
	return withUser(useAnim ? [...remote, local[0], remoteStatic, ...local.slice(1)] : [local[0], remoteStatic, ...local.slice(1)]);
}

/** 목록·카드용 썸네일: 96px 도트 그림에서 그림이 있는 영역만 잘라 가능하면 1:1(축소 없이)로 보여 뭉개지지 않게 */
/** snap: 배율을 1 또는 1/2 로만 (어중간한 배율로 줄이면 도트 굵기가 들쭉날쭉해짐) */
export function CropSprite({ species: species0, gen = 5, size = 64, shiny, cls, snap }: { species: string; gen?: Gen; size?: number; shiny?: boolean; cls?: string; snap?: boolean }) {
	const species = shownSpecies(species0), id = spriteId(species);
	const e = PAD[id] || PAD[spriteId(speciesData(toID(species), 9 as Gen)?.base || '')];
	const ub = getUserSprite(userSpriteKey(id, false, !!shiny))?.bb;   // 목록 썸네일은 늘 정지 그림 → 사용자 그림이면 그 영역
	const [x, y, w, h] = ub || (e && e.length >= 6 ? e.slice(2) : [0, 0, 96, 96]);
	let k = Math.min(1, (size - 2) / Math.max(w, h));
	if (snap) k = k >= 1 ? 1 : 0.5;
	const tx = Math.round((size - w * k) / 2 - x * k), ty = Math.round((size - h * k) / 2 - y * k);
	return <span class={'crop ' + (cls || '')} style={{ width: size, height: size, '--t': `translate(${tx}px, ${ty}px) scale(${k})` } as any}>
		<Sprite species={species} gen={gen} size={96} anim={false} shiny={shiny} />
	</span>;
}
/** 목록용 작은 아이콘 */
export function MiniSprite({ species, gen = 5, size = 40, shiny }: { species: string; gen?: Gen; size?: number; shiny?: boolean }) {
	return <CropSprite species={species} gen={gen} size={size} shiny={shiny} cls="mini" />;
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ComponentChildren }) {
	return <header class="bar">
		{onBack ? <button class="icon-btn" onClick={onBack} aria-label="뒤로">‹</button> : <span class="icon-gap" />}
		<h1>{title}</h1>
		<div class="bar-right">{right}</div>
	</header>;
}

export function Screen({ title, onBack, right, children, cls, top }: {
	title: string; onBack?: () => void; right?: ComponentChildren; children: ComponentChildren; cls?: string;
	/** 열릴 때 맨 위부터 보이기 (기술·도구 고르기 등 목록 화면) */
	top?: boolean;
}) {
	useLayoutEffect(() => { if (top) window.scrollTo(0, 0); }, []);
	return <div class={'screen ' + (cls || '')}>
		<Header title={title} onBack={onBack} right={right} />
		<main class="content">{children}</main>
	</div>;
}

/** 작은 도트 아이콘 (쇼다운 박스 아이콘 40×30, public/pokeicons.png · scripts/fetch-icons.py) */
export function pokeIconNum(species: string): number {
	const id = toID(shownSpecies(species)), idx = (ICON_INDEX as any).idx as { [k: string]: number };
	if (idx[id]) return idx[id];
	const sp = RAW.species[id];
	if ((sp as any)?.fk || (sp as any)?.cm) return pokeIconNum((sp as any).look);   // 커스텀 포켓몬: 기준 포켓몬의 아이콘
	const base = sp?.base ? toID(sp.base) : '';
	if (base && idx[base]) return idx[base];
	const num = sp?.num || 0;
	return num > 0 && num <= 1025 ? num : 0;
}
export function PokeIcon({ species, cls }: { species: string; cls?: string }) {
	const n = pokeIconNum(species);
	return <span class={'poke-icon' + (cls ? ' ' + cls : '')} style={{ backgroundPosition: `-${(n % 12) * 40}px -${Math.floor(n / 12) * 30}px` }} aria-hidden="true" />;
}
export function HPBar({ hp, maxhp, showText }: { hp: number; maxhp: number; showText?: boolean }) {
	const pct = maxhp ? Math.max(0, Math.min(100, hp / maxhp * 100)) : 0;
	const color = pct > 50 ? 'var(--hp-good)' : pct > 20 ? 'var(--hp-mid)' : 'var(--hp-low)';
	return <div class="hpbar">
		<div class="hpbar-fill" style={{ width: pct + '%', background: color }} />
		{showText && <span class="hpbar-text">{hp}/{maxhp}</span>}
	</div>;
}

export const STATUS_LABEL: { [s: string]: [string, string] } = {
	brn: ['화상', '#e0632e'], par: ['마비', '#c9a800'], slp: ['잠듦', '#8a8a9a'], frz: ['얼음', '#3cb8d8'],
	psn: ['독', '#9a4ac0'], tox: ['맹독', '#7a2aa0'], fnt: ['기절', '#555'],
};
export function StatusBadge({ status }: { status?: string }) {
	if (!status || !STATUS_LABEL[status]) return null;
	const [label, color] = STATUS_LABEL[status];
	return <span class="status" style={{ background: color }}>{label}</span>;
}

export function Modal({ onClose, children, title }: { onClose: () => void; children: ComponentChildren; title?: string }) {
	// 닫힐 때도 열릴 때처럼 짧게 줄어들며 사라지게: 어디서 닫든(닫기 버튼·바깥 누름·상태 변경) 사라지기 직전 모습을 복사해 남겨 둠
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const el = ref.current, parent = el?.parentNode;
		return () => {
			if (!el || !parent || !(parent as Node).isConnected) return;
			const ghost = el.cloneNode(true) as HTMLElement;
			ghost.classList.add('closing');
			parent.appendChild(ghost);
			setTimeout(() => ghost.remove(), 120);
		};
	}, []);
	return <div class="modal-bg" ref={ref} onClick={onClose}>
		<div class="modal" onClick={e => e.stopPropagation()}>
			{title && <div class="modal-title"><b>{title}</b><button class="icon-btn" onClick={onClose} aria-label="닫기">×</button></div>}
			<div class="modal-body">{children}</div>
		</div>
	</div>;
}

let toastTimer: any;
export function toast(msg: string) {
	let el = document.getElementById('toast');
	if (!el) {
		el = document.createElement('div');
		el.id = 'toast';
		document.body.appendChild(el);
	}
	el.textContent = msg;
	el.className = 'show';
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => { el!.className = ''; }, 2200);
}

/** 확인 대화상자 */
export function confirmBox(title: string, body: string, ok = '확인', cancel = '취소'): Promise<boolean> {
	return new Promise(resolve => {
		const host = document.createElement('div');
		document.body.appendChild(host);
		const close = (v: boolean) => { render(null, host); host.remove(); resolve(v); };
		render(
			<Modal onClose={() => close(false)} title={title}>
				<p class="pre">{body}</p>
				<div class="row end">
					{cancel && <button class="btn ghost" onClick={() => close(false)}>{cancel}</button>}
					<button class="btn primary" onClick={() => close(true)}>{ok}</button>
				</div>
			</Modal>, host);
	});
}
void h;

// ── 전체화면 (웹 전용: 안드로이드 앱은 이미 전체화면이고, 아이폰 사파리는 Fullscreen API 가 없어 버튼을 숨김) ──
const fsDoc = document as any;
const fsElement = () => fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement || null;
/** 이 환경에서 전체화면 버튼을 보여 줄지 */
export const canFullscreen = () => !(window as any).BattleSimNative && !!(fsDoc.fullscreenEnabled || fsDoc.webkitFullscreenEnabled);
export async function toggleFullscreen() {
	try {
		if (fsElement()) await (fsDoc.exitFullscreen || fsDoc.webkitExitFullscreen).call(fsDoc);
		else {
			const el = document.documentElement as any;
			await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' });
		}
	} catch { toast('이 브라우저에서는 전체화면을 쓸 수 없습니다'); }
}
/** 전체화면 여부 (Esc 등으로 빠져나와도 따라감) */
export function useFullscreen(): boolean {
	const [on, setOn] = useState(!!fsElement());
	useEffect(() => {
		const f = () => setOn(!!fsElement());
		document.addEventListener('fullscreenchange', f); document.addEventListener('webkitfullscreenchange', f);
		return () => { document.removeEventListener('fullscreenchange', f); document.removeEventListener('webkitfullscreenchange', f); };
	}, []);
	return on;
}
/** 화면 위쪽 막대에 넣는 전체화면 버튼 (지원하지 않으면 그리지 않음) */
export function FullscreenButton({ cls = 'icon-btn' }: { cls?: string }) {
	const on = useFullscreen();
	if (!canFullscreen()) return null;
	return <button class={cls + ' pix-btn fs-btn' + (on ? ' on' : '')} onClick={e => { e.stopPropagation(); toggleFullscreen(); }} aria-label={on ? '전체화면 끄기' : '전체화면'} title={on ? '전체화면 끄기' : '전체화면'}>
		<span class="pix-ico fs" aria-hidden="true" />
	</button>;
}

/** ◀ 이름 ▶ 으로 넘기며 고르는 작은 상자 (배틀 전 음악·배경). bg 가 있으면 상자 뒤에 그 그림을 깔아 미리 보여 줌 */
export function ArrowPicker({ label, items, value, onChange, bg, icon }: {
	label: string; items: [string, string][]; value: string; onChange: (k: string) => void; bg?: (k: string) => VNode; icon?: string;
}) {
	const i = Math.max(0, items.findIndex(x => x[0] === value));
	const go = (d: number) => onChange(items[(i + d + items.length) % items.length][0]);
	return <div class={'win pick-panel' + (bg ? ' has-bg' : '')}>
		{bg && <div class="pick-bg">{bg(items[i][0])}</div>}
		<button class="pick-arrow" aria-label={label + ' 이전'} onClick={() => go(-1)}><i class="tri l" /></button>
		<div class="pick-mid">
			<span class="ap-label">{label}</span>
			<b class="ap-name">{icon && <span class="ap-icon">{icon}</span>}{items[i][1]}</b>
		</div>
		<button class="pick-arrow" aria-label={label + ' 다음'} onClick={() => go(1)}><i class="tri r" /></button>
	</div>;
}

/** 테라스탈 보석 결 필터 (타입별 하나씩, 배틀 화면에 한 번 넣음): 삼각 면 무늬 + 타입 색을 그림 모양(알파)대로 잘라 반투명하게 겹침 */
/** 반짝임 띠: 계단식 대각선 흰 띠 (가운데 진하게) — 그림 위를 왼쪽 위에서 오른쪽 아래로 지나감 */
const TERA_SHINE = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='120' shape-rendering='crispEdges'><polygon points='16,0 20,0 4,120 0,120' fill='white' fill-opacity='.4'/><polygon points='20,0 26,0 10,120 4,120' fill='white' fill-opacity='.9'/><polygon points='26,0 29,0 13,120 10,120' fill='white' fill-opacity='.4'/><polygon points='33,0 35,0 19,120 17,120' fill='white' fill-opacity='.55'/></svg>");
/** 반짝이는 점(✦): 결정 면 위에 작은 별이 번갈아 깜박임 */
const TERA_SPARK = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' shape-rendering='crispEdges'><g fill='white'><rect x='5' y='3' width='1' height='5'/><rect x='3' y='5' width='5' height='1'/><rect x='20' y='18' width='1' height='3'/><rect x='19' y='19' width='3' height='1'/></g></svg>");
const TERA_FACET = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' shape-rendering='crispEdges'><polygon points='0,0 8,0 0,8' fill='white' fill-opacity='.7'/><polygon points='8,0 16,0 16,8 8,8' fill='white' fill-opacity='.25'/><polygon points='0,8 8,8 0,16' fill='white' fill-opacity='.45'/><polygon points='16,8 16,16 8,16' fill='white' fill-opacity='.6'/></svg>");
export function TeraFilters() {
	return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
		<defs>{glowFilter('dmax-glow', '#ff2a40', 4, 4, '.18;.5;.18', '1.6s', true)}
		{Object.entries({ ...TYPE_COLOR, Stellar: '#2b3a96' }).map(([t, c]) => <filter id={'tera-' + t} x="-0.2" y="-0.2" width="1.4" height="1.4" color-interpolation-filters="sRGB">
			{glowRings(c, 1, 2, '.2;.45;.2', '2.4s')}
			<feImage href={TERA_FACET} x="0" y="0" width="16" height="16" result="t" />
			<feTile in="t" result="pat" />
			<feFlood flood-color={c} result="col" />
			<feBlend in="pat" in2="col" mode="screen" result="tex" />
			<feComposite in="tex" in2="SourceAlpha" operator="in" result="cut" />
			<feComponentTransfer in="cut" result="half"><feFuncA type="linear" slope="0.38" /></feComponentTransfer>
			{/* 빛나는 띠가 2.4초마다 그림 위를 대각선으로 훑고 지나감 (그림 모양대로 잘림) */}
			<feImage href={TERA_SHINE} y="-12" width="40" height="120" result="sh"><animate attributeName="x" values="-50;-50;-40;-30;-20;-10;0;10;20;30;40;50;60;70;80" keyTimes="0;0.450;0.489;0.529;0.568;0.607;0.646;0.686;0.725;0.764;0.804;0.843;0.882;0.921;0.961" dur="2.4s" repeatCount="indefinite" calcMode="discrete" /></feImage>
			<feComposite in="sh" in2="SourceAlpha" operator="in" result="shine" />
			{/* 반짝이는 별: 그림 모양 안에서 깜박임 */}
			<feImage href={TERA_SPARK} x="0" y="0" width="28" height="28" result="sp0" />
			<feTile in="sp0" result="spt" />
			<feComposite in="spt" in2="SourceAlpha" operator="in" result="sp1" />
			<feComponentTransfer in="sp1" result="spark"><feFuncA type="linear" slope="0"><animate attributeName="slope" values="0;0;.9;0;0;.6;0" dur="1.8s" repeatCount="indefinite" calcMode="discrete" /></feFuncA></feComponentTransfer>
			<feMerge><feMergeNode in="ring2" /><feMergeNode in="ring1" /><feMergeNode in="SourceGraphic" /><feMergeNode in="half" /><feMergeNode in="shine" /><feMergeNode in="spark" /></feMerge>
		</filter>)}</defs>
	</svg>;
}

/** 바깥 빛: 그림 테두리를 r1·r2 칸 넓힌 두 겹 띠(흐림 없이 계단식), 진하기가 values 대로 천천히 점멸 */
function glowRings(color: string, r1: number, r2: number, values: string, dur: string) {
	return <>
		<feMorphology in="SourceAlpha" operator="dilate" radius={r1} result="d1" />
		<feMorphology in="SourceAlpha" operator="dilate" radius={r2} result="d2" />
		<feFlood flood-color={color} result="gc" />
		<feComposite in="gc" in2="d1" operator="in" result="g1" />
		<feComposite in="g1" in2="SourceAlpha" operator="out" result="g1o" />
		<feComposite in="gc" in2="d2" operator="in" result="g2" />
		<feComposite in="g2" in2="d1" operator="out" result="g2o" />
		<feComponentTransfer in="g1o" result="ring1"><feFuncA type="linear" slope=".4"><animate attributeName="slope" values={values.split(';').map(v => String(+v * 1.4)).join(';')} dur={dur} repeatCount="indefinite" /></feFuncA></feComponentTransfer>
		<feComponentTransfer in="g2o" result="ring2"><feFuncA type="linear" slope=".2"><animate attributeName="slope" values={values} dur={dur} repeatCount="indefinite" /></feFuncA></feComponentTransfer>
	</>;
}
/** single: 바깥 빛 한 줄만 (다이맥스) */
function glowFilter(id: string, color: string, r1: number, r2: number, values: string, dur: string, single: boolean) {
	return <filter id={id} x="-0.25" y="-0.25" width="1.5" height="1.5" color-interpolation-filters="sRGB">
		{glowRings(color, r1, r2, values, dur)}
		<feMerge>{!single && <feMergeNode in="ring2" />}<feMergeNode in="ring1" /><feMergeNode in="SourceGraphic" /></feMerge>
	</filter>;
}

// ── 꾹 눌러 끌어서 순서 바꾸기 ──
// 같은 group 의 칸끼리: 0.35초 누르고 있으면 칸이 들리고, 끌어다 놓은 칸의 자리로 옮겨짐 (onMove(from, to)).
// 누르자마자 움직이면(스크롤) 끌기가 시작되지 않고, 끌고 난 뒤의 클릭은 한 번 무시함.
let dragOn = false;
export function dragSort(group: string, idx: number, onMove: (from: number, to: number) => void, canDrag = true) {
	// 손가락 아래의 칸. 칸 사이 틈이나 목록 끝의 빈 곳에 놓아도 되게, 바로 아래에 없으면 가장 가까운 칸(48px 안)
	const over = (x: number, y: number) => {
		const hit = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>(`[data-dg="${group}"]`);
		if (hit) return hit;
		const all = [...document.querySelectorAll<HTMLElement>(`[data-dg="${group}"]`)];
		let best: HTMLElement | null = null, bd = 48, top = Infinity, bot = -Infinity, l = Infinity, r2 = -Infinity;
		for (const e of all) { const r = e.getBoundingClientRect(); const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = e; }
			top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); l = Math.min(l, r.left); r2 = Math.max(r2, r.right); }
		// 목록의 맨 아래보다 더 아래(또는 맨 위보다 더 위)에 놓으면 맨 끝(맨 앞) 칸으로
		if (!best && all.length && x >= l && x <= r2) best = y > bot ? all[all.length - 1] : y < top ? all[0] : null;
		return best;
	};
	return {
		'data-dg': group, 'data-di': idx,
		onContextMenu: (e: Event) => e.preventDefault(),
		onTouchMove: (e: TouchEvent) => { if (dragOn && e.cancelable) e.preventDefault(); },
		onPointerDown: (e: PointerEvent) => {
			if (!canDrag || dragOn || (e.pointerType === 'mouse' && e.button !== 0)) return;
			const el = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY;
			let ghost: HTMLElement | null = null, cur: HTMLElement | null = null, lx = x0, ly = y0, raf = 0;
			// 끌다가 화면(또는 스크롤되는 창)의 위·아래 끝에 가까이 가면 그쪽으로 저절로 스크롤 — 끝에 가까울수록 빠르게
			let sc: HTMLElement | null = el.parentElement;
			while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight + 4)) sc = sc.parentElement;
			const EDGE = 72;
			const auto = () => {
				raf = requestAnimationFrame(auto);
				const r = sc ? sc.getBoundingClientRect() : null, top = Math.max(0, r ? r.top : 0), bot = Math.min(window.innerHeight, r ? r.bottom : window.innerHeight);
				const d = ly < top + EDGE ? -(top + EDGE - ly) : ly > bot - EDGE ? ly - (bot - EDGE) : 0;
				if (!d) return;
				const v = Math.sign(d) * Math.min(18, 3 + Math.abs(d) / 5);
				if (sc) sc.scrollTop += v; else window.scrollBy(0, v);
				mark(over(lx, ly));
			};
			const place = () => { if (ghost) ghost.style.transform = `translate(${Math.round(lx - ghost.offsetWidth / 2)}px, ${Math.round(ly - ghost.offsetHeight * 0.7)}px)`; };
			const begin = () => {
				dragOn = true; timer = 0;
				const r = el.getBoundingClientRect();
				ghost = el.cloneNode(true) as HTMLElement; ghost.removeAttribute('data-dg');
				// 칸의 모양은 부모 선택자에 걸린 스타일일 수 있어, 화면에 보이던 모양을 그대로 옮겨 줌
				const cs = getComputedStyle(el);
				for (const k of ['background', 'borderStyle', 'borderWidth', 'borderImage', 'borderColor', 'clipPath', 'color', 'font', 'display', 'alignItems', 'justifyContent', 'flexDirection', 'gap', 'padding', 'textAlign'] as const) (ghost.style as any)[k] = (cs as any)[k];
				ghost.classList.add('drag-ghost'); ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
				document.body.appendChild(ghost); place();
				el.classList.add('drag-src'); document.body.classList.add('dragging');
				try { navigator.vibrate?.(12); } catch {}
				raf = requestAnimationFrame(auto);
			};
			let timer: any = setTimeout(begin, 350);
			const mark = (t: HTMLElement | null) => { if (t === cur) return; cur?.classList.remove('drag-over'); cur = t && t !== el ? t : null; cur?.classList.add('drag-over'); };
			const move = (ev: PointerEvent) => {
				lx = ev.clientX; ly = ev.clientY;
				if (!dragOn) { if (Math.hypot(lx - x0, ly - y0) > 8) end(null); return; }
				place(); mark(over(lx, ly));
			};
			const end = (ev: PointerEvent | null) => {
				clearTimeout(timer); cancelAnimationFrame(raf);
				window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end as any); window.removeEventListener('pointercancel', cancel);
				if (!dragOn) return;
				const to = ev ? over(ev.clientX, ev.clientY) : null;
				cur?.classList.remove('drag-over'); el.classList.remove('drag-src'); document.body.classList.remove('dragging'); ghost?.remove();
				// 끌고 난 뒤 따라오는 클릭(칸이 눌리는 것)을 한 번 막음
				const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
				window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, { capture: true } as any), 80);
				setTimeout(() => { dragOn = false; }, 0);
				const ti = to && to !== el ? Number(to.dataset.di) : NaN;
				if (!Number.isNaN(ti) && ti !== idx) onMove(idx, ti);
			};
			const cancel = () => end(null);
			window.addEventListener('pointermove', move); window.addEventListener('pointerup', end as any); window.addEventListener('pointercancel', cancel);
		},
	};
}
/** 배열에서 from 칸을 to 자리로 옮긴 새 배열 */
export function moved<T>(list: T[], from: number, to: number): T[] { const l = list.slice(); const [x] = l.splice(from, 1); l.splice(Math.min(to, l.length), 0, x); return l; }
