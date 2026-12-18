/** 시험판(개발자 빌드 전용): 포켓몬 쇼다운 본 서버에 접속하는 클라이언트.
 *  배틀 계산은 서버가 하고, 앱은 서버가 보내는 배틀 기록(프로토콜 줄)과 선택 요청만 받아 화면에 그린다.
 *  — 접속: 웹소켓(sim3.psim.us). 로그인: 쇼다운 로그인 서버가 다른 사이트의 요청(CORS)을 받지 않아 우리 서버(`/ps-login`)가 그대로 전달만 함(비밀번호는 저장·기록하지 않음).
 *  — 배틀 화면(ui/battle.tsx)은 원래 내 엔진의 Battle 객체를 들여다보므로, 서버가 알려 준 것만으로 채운 대역(`battle`)을 내놓는다. 예상 데미지처럼 상대 정보가 필요한 계산은 꺼 둠 */
import { cleanHtml } from './ps-html';
import { Dex } from '../../sim/dex';
import { httpUrl } from './online';
import { Teams } from '../../sim/teams';
import { toID, speciesKo, RAW } from './data';
import type { PSet } from './sets';
import type { SavedTeam } from './store';

/** 내 팀 → 서버에 보내는 한 줄(packed team). 별명이 종 이름(한국어·영어)과 같으면 별명 없이 보냄 */
export function packTeam(sets: PSet[]): string {
	return Teams.pack(sets.map(s => {
		const sp = Dex.species.get(s.species);
		const nick = s.name && s.name !== sp.name && s.name !== speciesKo(sp.name) && s.name !== speciesKo(s.species) ? s.name.slice(0, 18) : '';
		return { ...s, name: nick, species: sp.exists ? sp.name : s.species, gender: s.gender || '', item: s.item || '', teraType: s.teraType || undefined } as any;
	}));
}
/** 쇼다운 서버에 가져갈 수 없는 팀이면 그 까닭 (치트 팀, 커스텀 포켓몬·메가·특성·기술) */
export function teamBlock(t: SavedTeam): string {
	if (t.cheat) return '치트 팀은 쓸 수 없어요';
	if (!t.sets.length) return '포켓몬이 없어요';
	const R: any = RAW, custom = (kind: string, v: string) => { const id = toID(v), e = R[kind]?.[id]; return /^(fakemon|custom)/.test(id) || !!(e && (e.fk || e.cm || e.cu)); };
	for (const s of t.sets) if (custom('species', s.species) || custom('items', s.item) || custom('abilities', s.ability) || s.moves.some(m => custom('moves', m))) return '커스텀 포켓몬·특성·기술이 들어 있어요';
	return '';
}

const PS_WS = 'wss://sim3.psim.us/showdown/websocket';
const wsUrl = () => { try { return localStorage.getItem('pkbkr-ps-server') || PS_WS; } catch { return PS_WS; } };

/** 서버가 알려 주는 대전 형식 하나 */
export interface PSFormat { id: string; name: string; section: string; /** 내 팀이 필요한 형식 (랜덤배틀 등은 false) */ team: boolean; /** 상대 찾기(래더·매칭)에 나오는 형식 */ search: boolean; challenge: boolean; doubles: boolean }
/** 형식 목록을 받기 전에 쓰는 기본값 */
export const PS_FORMATS: PSFormat[] = [
	{ id: 'gen9randombattle', name: '[Gen 9] Random Battle', section: 'S/V Singles', team: false, search: true, challenge: true, doubles: false },
	{ id: 'gen9unratedrandombattle', name: '[Gen 9] Unrated Random Battle', section: 'S/V Singles', team: false, search: true, challenge: true, doubles: false },
	{ id: 'gen9randomdoublesbattle', name: '[Gen 9] Random Doubles Battle', section: 'S/V Doubles', team: false, search: true, challenge: true, doubles: true },
];
/** `|formats|,1|S/V Singles|[Gen 9] Random Battle,f|…` — ',숫자' 다음 칸이 묶음 이름, 그 뒤는 '이름,표시값(16진수)'. 표시값: 1 = 팀 없이(정해진 팀) · 2 = 상대 찾기 · 4 = 도전 */
export function parseFormats(parts: string[]): PSFormat[] {
	const out: PSFormat[] = []; let section = '', next = false;
	for (const e of parts) {
		if (!e) continue;
		if (e.startsWith(',')) { next = true; continue; }
		if (next) { section = e; next = false; continue; }
		const c = e.lastIndexOf(','); const name = c > 0 ? e.slice(0, c) : e, code = c > 0 ? parseInt(e.slice(c + 1), 16) || 0 : 0;
		out.push({ id: toID(name), name, section, team: !(code & 1), search: !!(code & 2), challenge: !!(code & 4), doubles: /doubles|vgc|2v2|triples|free-?for-?all|multi/i.test(name + ' ' + section) && !/triples|free-?for-?all|multi/i.test(name) });
	}
	return out;
}
/** 배틀 방의 채팅 한 줄 */
export interface PSChatLine { /** 서버가 보낸 꾸민 글(걸러 낸 HTML) — 있으면 상자로 그림 */ html?: string; /** 나중에 바뀌는 상자의 이름 (uhtml) */ key?: string; /** 공지 띠 (/announce) */ ann?: boolean; who: string; text: string; /** 안내 줄(타이머·입장 등) */ sys?: boolean; mine?: boolean; at: number }

/** 채팅 방(채널) 하나 · 귓속말 상대 하나 */
export interface PSRoom { id: string; title: string; users: number; lines: PSChatLine[]; unread: number; pm?: boolean; /** 접속자 (id → 등급 기호 + 이름) */ who: Map<string, string>; /** 방 소개·공지 (글자만 뽑은 것 + 걸러 낸 HTML) */ notes: { text: string; html: string }[] }
/** 서버가 보낸 꾸민 글(HTML) → 글자만. 줄바꿈은 살림 */
export function htmlText(h: string): string {
	return h.replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|hr)[^>]*>/gi, '\n').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/&[a-z]+;/g, ' ')
		.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
/** 형식별 레이팅 한 줄 */
export interface PSRating { format: string; elo: number; gxe: number; w: number; l: number; t: number }
/** 쇼다운의 트레이너 그림 id → 스프라이트 이름. 옛 번호는 기본 그림 몇 개만 알고, 계정 전용 그림(#…)은 못 그림 */
const AVATAR_NUM: { [n: string]: string } = { 1: 'lucas', 2: 'dawn', 101: 'ethan', 102: 'lyra', 169: 'hilbert', 170: 'hilda', 265: 'nate', 266: 'rosa' };
export function avatarSprite(a: string): string { const s = String(a || '').trim(); return AVATAR_NUM[s] || (/^[a-z][a-z0-9-]*$/.test(s) ? s : ''); }
const cleanName = (s: string) => s.replace(/^[^A-Za-z0-9가-힣]/, '').replace(/@.*$/, '').trim();
/** 채팅 글: 서버 명령 줄(/log·/raw·/uhtml …)은 버리고 /me 만 풀어 씀. 버릴 줄이면 '' */
const chatText = (t: string) => t.startsWith('/me ') ? `* ${t.slice(4)}` : t.startsWith('//') ? t.slice(1) : t.startsWith('/') || t.startsWith('!') ? '' : t;

type Side = 'p1' | 'p2';
const other = (s: Side): Side => s === 'p1' ? 'p2' : 'p1';
/** 내가 서버의 p2 일 때: 화면은 늘 내가 p1 이라 진영 표시를 뒤집음 */
const swapTok = (s: string) => s.replace(/\bp([12])([a-d]?)(?=[:|]|$)/g, (_m, d, slot) => `p${d === '1' ? '2' : '1'}${slot}`);
const swapReq = (req: any) => req && JSON.parse(JSON.stringify(req).replace(/"p([12])([a-d]?): /g, (_m, d, slot) => `"p${d === '1' ? '2' : '1'}${slot}: `).replace(/"id":"p([12])"/g, (_m, d) => `"id":"p${d === '1' ? '2' : '1'}"`));

/** 화면에 넘기지 않는 줄 (방·채팅·시간 알림 등) */
const SKIP = new Set(['init', 'title', 'j', 'J', 'join', 'l', 'L', 'leave', 'n', 'N', 'c', 'c:', 'chat', 'raw', 'html', 'uhtml', 'uhtmlchange', 'inactive', 'inactiveoff', 't:', 'request', 'error',
	'poke', 'clearpoke', 'teampreview', 'rated', 'deinit', 'noinit', 'bigerror', 'debug', 'unlink', 'hidelines', 'expire', 'askreg', 'tempnotify', 'tempnotifyoff', 'notify', 'sentchoice', 'popup', 'pm']);

/** 이름 뒤의 상태 꼬리(`@!` 자리 비움 등)를 뗌 — 맨 앞 글자는 등급 기호(@ = 모더레이터)일 수 있어 건드리지 않음 */
const cutStatus = (u: string) => u.slice(0, 1) + u.slice(1).replace(/@.*$/, '');
export class PSClient {
	ws: WebSocket | null = null;
	name = '';
	loggedIn = false;
	challstr = '';
	/** 상태가 바뀔 때 (연결·이름·찾기) 화면을 다시 그리게 */
	onChange: (() => void) | null = null;
	onPopup: ((msg: string) => void) | null = null;
	onBattle: ((b: PSBattle) => void) | null = null;
	state: 'off' | 'connecting' | 'on' | 'closed' = 'off';
	searching = '';
	battles = new Map<string, PSBattle>();
	formats: PSFormat[] = PS_FORMATS;
	/** 받은 도전 (보낸 사람 id → 이름·형식) · 내가 보낸 도전 */
	challFrom: { [id: string]: { name: string; format: string } } = {};
	challTo: { name: string; format: string } | null = null;
	/** 들어가 있는 채팅 방과 귓속말 (id: 방 id / 'pm:상대id') · 화면에서 보고 있는 것 */
	rooms = new Map<string, PSRoom>();
	chatSel = '';
	/** 서버의 방 목록 · 관전할 수 있는 배틀 목록 · 내가 아직 끝내지 않은 배틀 */
	roomList: { id: string; title: string; desc: string; users: number }[] = [];
	battleList: { id: string; p1: string; p2: string; elo: number }[] | null = null;
	games: { id: string; title: string }[] = [];
	/** 내 쇼다운 트레이너 그림 (서버의 avatar id) */
	avatar = '';
	/** 보고 있지 않은 배틀에서 내 차례가 왔을 때 */
	onTurn: ((b: PSBattle) => void) | null = null;
	/** 로비 화면이 떠 있지 않을 때(다른 배틀 중) 새 배틀이 시작됨 */
	onBattleBg: ((b: PSBattle) => void) | null = null;
	private want = new Map<string, 'rejoin' | 'watch'>();
	private challWait: (() => void)[] = [];

	connect() {
		if (this.ws) return;
		this.state = 'connecting';
		const ws = this.ws = new WebSocket(wsUrl());
		ws.onopen = () => { this.state = 'on'; this.onChange?.(); };
		ws.onclose = () => {
			if (this.ws !== ws) return;
			this.ws = null; this.state = 'closed'; this.loggedIn = false; this.searching = ''; this.challFrom = {}; this.challTo = null; this.games = []; for (const [id, r] of this.rooms) if (!r.pm) this.rooms.delete(id);
			for (const b of this.battles.values()) b.dropped();
			this.onChange?.();
		};
		ws.onmessage = ev => { try { this.receive(String(ev.data)); } catch (e) { console.error('쇼다운 서버 메시지 처리 오류', e); } };
	}
	close() { const ws = this.ws; this.ws = null; this.state = 'off'; this.loggedIn = false; this.searching = ''; this.challFrom = {}; this.challTo = null; try { ws?.close(); } catch {} }
	send(room: string, text: string) { try { this.ws?.send(`${room}|${text}`); } catch {} }

	private receive(data: string) {
		let room = '';
		let lines = data.split('\n');
		if (lines[0].startsWith('>')) { room = lines[0].slice(1); lines = lines.slice(1); }
		if (room.startsWith('battle-')) {
			let b = this.battles.get(room);
			if (!b) {
				if (lines.some(l => l.startsWith('|noinit|'))) { this.want.delete(room); this.onPopup?.('그 배틀에는 들어갈 수 없어요 (이미 끝났을 수 있어요)'); return; }
				if (!lines.some(l => l.startsWith('|init|battle'))) return;
				b = new PSBattle(this, room);
				const w = this.want.get(room); this.want.delete(room);
				if (w === 'watch') b.spectate = true; else if (w === 'rejoin') b.rejoin = true;
				this.battles.set(room, b);
				this.searching = '';
				(this.onBattle || this.onBattleBg)?.(b);
				this.onChange?.();
			}
			b.receive(lines);
			return;
		}
		if (room) { this.chatRoom(room, lines); return; }
		for (const line of lines) {
			const p = line.split('|');
			switch (p[1]) {
			case 'queryresponse': {
				try {
					const j = JSON.parse(p.slice(3).join('|')); if (!j) break;
					if (p[2] === 'rooms') this.roomList = [...(j.official || []), ...(j.pspl || []), ...(j.chat || [])].map((r: any) => ({ id: toID(r.title), title: String(r.title), desc: String(r.desc || ''), users: +r.userCount || 0 })).sort((a, b) => b.users - a.users);
					if (p[2] === 'roomlist') this.battleList = Object.entries(j.rooms || {}).map(([id, r]: [string, any]) => ({ id, p1: cleanName(String(r.p1 || '')), p2: cleanName(String(r.p2 || '')), elo: +r.minElo || 0 })).sort((a, b) => b.elo - a.elo);
					this.onChange?.();
				} catch {}
				break;
			}
			case 'challstr': this.challstr = p.slice(2).join('|'); this.challWait.splice(0).forEach(f => f()); break;
			case 'updateuser': {
				// 이름 앞의 기호(‽ 잠김·! 등)는 떼고, 뒤의 @상태 도 뗌
				this.name = (p[2] || '').trim().replace(/^[^A-Za-z0-9가-힣]+/, '').replace(/@.*$/, '');
				this.loggedIn = p[3] === '1';
				if (p[4]) this.avatar = String(p[4]).replace(/^#/, '');
				this.onChange?.();
				break;
			}
			case 'updatesearch': { try { const s = JSON.parse(p.slice(2).join('|')); this.searching = (s.searching || [])[0] || ''; this.games = Object.entries(s.games || {}).map(([id, t]) => ({ id, title: String(t).replace(/\*$/, '') })); this.onChange?.(); } catch {} break; }
			case 'nametaken': this.onPopup?.(p[3] || '그 이름은 쓸 수 없어요'); break;
			case 'formats': { const f = parseFormats(p.slice(2)); if (f.length) { this.formats = f; this.onChange?.(); } break; }
			case 'pm': this.pm(p[2] || '', p[3] || '', p.slice(4).join('|')); break;
			case 'updatechallenges': {   // 예전 방식의 서버
				try {
					const c = JSON.parse(p.slice(2).join('|'));
					this.challFrom = {}; for (const id in c.challengesFrom || {}) this.challFrom[id] = { name: id, format: c.challengesFrom[id] };
					this.challTo = c.challengeTo ? { name: c.challengeTo.to, format: c.challengeTo.format } : null;
					this.onChange?.();
				} catch {}
				break;
			}
			case 'popup': this.onPopup?.(p.slice(2).join('|').replace(/\|\|/g, '\n')); break;
			}
		}
	}

	/** 채팅 방에서 온 줄 */
	private chatRoom(id: string, lines: string[]) {
		let r = this.rooms.get(id);
		for (const line of lines) {
			const p = line.split('|'), cmd = p[1];
			if (cmd === 'init') { if (!r) this.rooms.set(id, r = { id, title: id, users: 0, lines: [], unread: 0, who: new Map(), notes: [] }); continue; }
			if (cmd === 'noinit') { this.onPopup?.(p[2] === 'nonexistent' ? '그런 방이 없어요' : (p[3] || '그 방에는 들어갈 수 없어요')); if (this.chatSel === id) this.chatSel = ''; continue; }
			if (!r) continue;
			if (cmd === 'deinit') { this.rooms.delete(id); if (this.chatSel === id) this.chatSel = ''; r = undefined; continue; }
			if (cmd === 'title') r.title = p[2] || id;
			else if (cmd === 'users') {
				const list = p.slice(2).join('|').split(','); r.users = parseInt(list[0], 10) || 0; r.who.clear();
				for (const u of list.slice(1)) { const nm = cutStatus(u); if (toID(nm)) r.who.set(toID(nm), nm); }
			}
			else if (cmd === 'j' || cmd === 'J' || cmd === 'join') { const nm = cutStatus(p[2] || ''); if (toID(nm) && !r.who.has(toID(nm))) { r.who.set(toID(nm), nm); r.users++; } }
			else if (cmd === 'l' || cmd === 'L' || cmd === 'leave') { if (r.who.delete(toID(p[2] || ''))) r.users = Math.max(0, r.users - 1); }
			else if (cmd === 'n' || cmd === 'N' || cmd === 'name') { const nm = cutStatus(p[2] || ''); r.who.delete(toID(p[3] || '')); if (toID(nm)) r.who.set(toID(nm), nm); }
			else if (cmd === 'raw' || cmd === 'html' || cmd === 'uhtml' || cmd === 'uhtmlchange') this.richLine(r, p.slice(cmd.startsWith('uhtml') ? 3 : 2).join('|'), cmd.startsWith('uhtml') ? p[2] : '', cmd === 'uhtmlchange', Date.now())
			else if (cmd === 'c' || cmd === 'chat' || cmd === 'c:') {
				const q = cmd === 'c:' ? p.slice(3) : p.slice(2), who = cleanName(q[0] || ''), raw = q.slice(1).join('|'), text = chatText(raw);
				const at = cmd === 'c:' && +p[2] ? +p[2] * 1000 : Date.now();
				if (text) this.pushLine(r, { who, text: text.slice(0, 300), mine: toID(who) === toID(this.name), at });
				else if (/^\/(raw|html) /.test(raw)) this.richLine(r, raw.replace(/^\/\w+ /, ''), '', false, at);
				else if (/^\/uhtml(change)? /.test(raw)) { const b = raw.replace(/^\/\w+ /, ''), i = b.indexOf(','); if (i > 0) this.richLine(r, b.slice(i + 1), b.slice(0, i).trim(), raw.startsWith('/uhtmlchange'), at); }
				else if (raw.startsWith('/announce ')) { const t = raw.slice(10).trim().slice(0, 600); if (t) { this.pushLine(r, { who, text: t, sys: true, ann: true, at }); this.note(r, t, ''); } }
			}
		}
		this.onChange?.();
	}
	private note(r: PSRoom, text: string, html: string) { if ((html || text.length > 3) && !r.notes.some(n => n.text === text && n.html === html)) { r.notes.push({ text, html }); if (r.notes.length > 12) r.notes.shift(); } }
	/** 방 소개·공지·배너 같은 꾸민 글 한 덩이: 대화 흐름에 상자로 넣고 공지 목록에도 남김. 이름(key)이 같은 상자는 내용만 바꿈 */
	private richLine(r: PSRoom, src: string, key: string, change: boolean, at: number) {
		const html = cleanHtml(src), text = htmlText(src).slice(0, 1200);
		const old = key ? r.lines.find(l => l.key === key) : undefined;
		if (old) { if (!html) r.lines.splice(r.lines.indexOf(old), 1); else { old.html = html; old.text = text; } if (html) this.note(r, text || '(그림)', html); return; }
		if (!html || change) return;
		r.lines.push({ who: '', text, html, key: key || undefined, sys: true, at }); if (r.lines.length > 150) r.lines.shift();
		this.note(r, text || '(그림)', html);
	}
	private pushLine(r: PSRoom, l: PSChatLine) { r.lines.push(l); if (r.lines.length > 150) r.lines.shift(); if (!l.mine && this.chatSel !== r.id) r.unread++; }
	queryRooms() { this.send('', '/cmd rooms'); }
	join(id: string) { this.send('', `/join ${toID(id)}`); this.chatSel = toID(id); }
	leaveRoom(id: string) { const r = this.rooms.get(id); if (r && !r.pm) this.send('', `/leave ${id}`); this.rooms.delete(id); if (this.chatSel === id) this.chatSel = ''; this.onChange?.(); }
	/** 방에 말하기 / 귓속말 보내기 (명령은 보내지 않음) */
	say(id: string, text: string) {
		const t = text.replace(/[\r\n]/g, ' ').trim().slice(0, 280); if (!t || t.startsWith('/') || t.startsWith('!')) return;
		const r = this.rooms.get(id); if (!r) return;
		if (r.pm) this.send('', `/pm ${id.slice(3)}, ${t}`); else this.send(id, t);
	}
	/** 귓속말 대화 열기 */
	openPM(name: string): string {
		const id = 'pm:' + toID(name); if (id === 'pm:') return '';
		if (!this.rooms.has(id)) this.rooms.set(id, { id, title: name.trim(), users: 0, lines: [], unread: 0, pm: true, who: new Map(), notes: [] });
		this.chatSel = id; this.onChange?.(); return id;
	}
	/** 내 쇼다운 트레이너 그림 바꾸기 (서버의 그림 이름) */
	setAvatar(id: string) { const a = id.replace(/[^a-z0-9-]/g, ''); if (a) { this.send('', `/avatar ${a}`); this.avatar = a; this.onChange?.(); } }
	/** 형식별 레이팅 (쇼다운 로그인 서버의 공개 정보 — 우리 서버가 전달) */
	async ratings(name = this.name): Promise<PSRating[]> {
		const res = await fetch(httpUrl('/ps-ladder?user=' + encodeURIComponent(toID(name))));
		const out = await res.json().catch(() => null);
		if (!res.ok || !Array.isArray(out)) throw new Error((out && out.error) || '레이팅을 받지 못했어요');
		return out.map((r: any) => ({ format: String(r.formatid || ''), elo: Math.round(+r.elo || 1000), gxe: +r.gxe || 0, w: +r.w || 0, l: +r.l || 0, t: +r.t || 0 })).filter(r => r.format).sort((a, b) => b.elo - a.elo);
	}
	queryBattles(format: string) { this.battleList = null; this.send('', `/cmd roomlist ${format}`); this.onChange?.(); }
	watch(id: string) { this.want.set(id, 'watch'); this.send('', `/join ${id}`); }
	rejoin(id: string) { this.want.set(id, 'rejoin'); this.send('', `/join ${id}`); }

	private waitChall(): Promise<void> {
		if (this.challstr) return Promise.resolve();
		return new Promise((res, rej) => { this.challWait.push(res); setTimeout(() => rej(new Error('서버에서 답이 없어요')), 12000); });
	}
	/** 이름 정하기. 비밀번호가 있으면 등록된 계정으로, 없으면 등록 안 된 이름으로(이미 등록된 이름이면 실패) */
	async login(name: string, pass: string): Promise<void> {
		this.connect();
		await this.waitChall();
		const res = await fetch(httpUrl('/ps-login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pass, challstr: this.challstr }) });
		const out = await res.json().catch(() => ({} as any));
		if (!res.ok || !out.assertion) throw new Error(out.error || '로그인하지 못했어요');
		const done = new Promise<void>((ok, fail) => {
			const prev = this.onChange, t = setTimeout(() => { this.onChange = prev; fail(new Error('서버가 이름을 받아 주지 않았어요')); }, 10000);
			this.onChange = () => { prev?.(); if (this.loggedIn && toID(this.name) === toID(name)) { clearTimeout(t); this.onChange = prev; ok(); } };
		});
		this.send('', `/trn ${name},0,${out.assertion}`);
		await done;
	}
	/** 귓속말 줄 가운데 도전에 관한 것만: `/challenge 형식|…` = 도전(빈 값이면 거둠) · `/log`·`/error`·`/text` = 안내 */
	private pm(from: string, to: string, msg: string) {
		const nm = (s: string) => s.replace(/^[^A-Za-z0-9가-힣]/, '').replace(/@.*$/, '').trim();
		const a = nm(from), b = nm(to), mine = toID(a) === toID(this.name), who = mine ? b : a;
		if (msg.startsWith('/challenge')) {
			const fmt = toID(msg.slice(10).split('|')[0]);
			if (mine) this.challTo = fmt ? { name: who, format: fmt } : null;
			else if (fmt) this.challFrom[toID(who)] = { name: who, format: fmt };
			else delete this.challFrom[toID(who)];
			this.onChange?.();
		} else if (/^\/(log|error|text|nonotify) /.test(msg)) {
			const t = msg.replace(/^\/\w+ /, '');
			if (/challenge|accept|reject|offline|not found|battle|block|lock|mute/i.test(t)) this.onPopup?.(t);
		} else {
			const text = chatText(msg); if (!text || !toID(who)) return;
			const id = 'pm:' + toID(who); let r = this.rooms.get(id);
			if (!r) this.rooms.set(id, r = { id, title: who, users: 0, lines: [], unread: 0, pm: true, who: new Map(), notes: [] });
			this.pushLine(r, { who: a, text: text.slice(0, 300), mine, at: Date.now() });
			this.onChange?.();
		}
	}
	private utm(team?: PSet[] | null) { this.send('', `/utm ${team && team.length ? packTeam(team) : 'null'}`); }
	challenge(user: string, format: string, team?: PSet[] | null) { this.utm(team); this.send('', `/challenge ${user.replace(/[,|\n]/g, '')}, ${format}`); }
	cancelChallenge() { if (this.challTo) this.send('', `/cancelchallenge ${this.challTo.name}`); }
	accept(userid: string, team?: PSet[] | null) { this.utm(team); this.send('', `/accept ${userid}`); }
	reject(userid: string) { this.send('', `/reject ${userid}`); delete this.challFrom[userid]; this.onChange?.(); }
	search(format: string, team?: PSet[] | null) { this.utm(team); this.send('', `/search ${format}`); this.searching = format; this.onChange?.(); }
	cancelSearch() { this.send('', '/cancelsearch'); this.searching = ''; this.onChange?.(); }
}

/** 서버의 배틀 방 하나. 배틀 화면이 온라인 세션(RemoteSession)에게 기대하는 것과 같은 모양 */
export class PSBattle {
	/** 배틀 화면이 서버 배틀임을 알아보는 표시 (내 엔진이 없음 → 예상 데미지·전적 기록을 건너뜀) */
	psRemote = true;
	simpleClock = true;
	/** 관전(내 선택 없음) · 하던 배틀로 돌아옴(지난 줄을 빠르게 따라잡음) */
	spectate = false;
	rejoin = false;
	/** 내가 골라 보내고 서버의 다음 요청을 기다리는 중 (이때만 선택을 거둘 수 있음) */
	private chosen = false;
	private prevTurnStart = 0;
	onLines: ((lines: string[]) => void) | null = null;
	onDesync: ((msg: string) => void) | null = null;
	onCatchUp: ((lines: string[]) => void) | null = null;
	onEmote: ((who: 'p1' | 'p2', id: number) => void) | null = null;
	backlog: string[] = [];
	log: [Side, string][] = [];
	info: any = {};
	ended = false;
	winner = '';
	lastError = '';
	seed: [number, number, number, number] = [0, 0, 0, 0];
	rule = { id: 'max' };
	record = { p1: [] as string[], p2: [] as string[] };
	p1Request: any = null;
	mySide: Side | null = null;
	/** 서버 기준 진영별 이름 */
	names: { [k in Side]: string } = { p1: '', p2: '' };
	format = '';
	doubles = false;
	battle: any;
	/** 받은 배틀 줄 전부 (서버 기준 그대로) · 그 가운데 대역 battle 에 반영한 줄 수 */
	private hist: string[] = [];
	private tracked = 0;
	private started = false;
	private everStarted = false;
	/** 배틀 화면에서 「로비로」를 눌렀을 때 (배틀은 계속됨) */
	onExit: (() => void) | null = null;
	private lastReq: any = null;
	private poke: any = null;
	private readyFns: (() => void)[] = [];
	private turnStart = 0;
	/** 채팅·안내 줄 (배틀 방) */
	chat: PSChatLine[] = [];
	unread = 0;
	onChat: ((l: PSChatLine) => void) | null = null;
	/** 서버 타이머: 켜져 있는가 · 이번 차례에 남은 내 시간(초, 받은 시각 기준) · 내 전체 시간 · 상대가 얼마 안 남았을 때 알려 준 시간 */
	timerOn = false;
	private tm = { turn: 0, total: 0, at: 0, opp: 0, oppAt: 0 };
	/** 팀 미리보기에서 서버가 보여 준 두 팀 (서버 기준 진영) */
	pokes: { [k in Side]: { species: string; item: boolean }[] } = { p1: [], p2: [] };
	/** 화면이 뜨기 전(팀 미리보기)의 변화: 새 요청·배틀 끝 */
	onState: (() => void) | null = null;
	private battleFns: (() => void)[] = [];
	private own = new Map<string, any>();
	private foe = new Map<string, any>();
	private dex: any;

	constructor(public client: PSClient, public room: string) {
		this.format = room.split('-')[1] || '';
		this.doubles = /doubles/.test(this.format);
		this.dex = Dex.mod('gen9');
		const side = (id: Side) => ({ id, name: '', active: [] as any[], pokemon: [] as any[], sideConditions: {} as any, activeRequest: null as any });
		const b: any = this.battle = {
			dex: this.dex, turn: 0, p1: side('p1'), p2: side('p2'), gen: 9,
			field: { weather: '', terrain: '', weatherState: { id: '' }, terrainState: { id: '' }, pseudoWeather: {} as any, effectiveWeather: () => b.field.weather },
			ruleTable: { has: () => false },
		};
		b.sides = [b.p1, b.p2];
	}

	/** 첫 선택 요청(내 팀)과 두 사람 이름이 올 때까지 */
	ready(): Promise<void> {
		if (this.isReady()) return Promise.resolve();
		return new Promise(res => this.readyFns.push(res));
	}
	private isReady() { return !!this.names.p1 && !!this.names.p2 && (this.spectate || (!!this.mySide && !!this.p1Request?.side)); }
	/** 서버가 알려 준 두 사람의 트레이너 그림 */
	avatars: { p1: string; p2: string } = { p1: '', p2: '' };
	get oppAvatar() { return avatarSprite(this.mySide ? this.avatars[other(this.mySide)] : this.spectate ? this.avatars.p2 : ''); }
	get myAvatar() { return avatarSprite(this.mySide ? this.avatars[this.mySide] : this.spectate ? this.avatars.p1 : this.client.avatar); }
	/** 화면이 떠 있지 않은가 (로비에 나와 있음) */
	get away() { return !this.started; }
	/** 로비로 나올 때 배틀을 그대로 둘지 (battle.tsx 의 「로비로」) */
	keep = false;
	get myName() { return this.mySide ? this.names[this.mySide] : this.spectate ? this.names.p1 : this.client.name; }
	get oppName() { return this.mySide ? this.names[other(this.mySide)] : this.spectate ? this.names.p2 : ''; }
	private get flip() { return this.mySide === 'p2'; }
	/** 내 팀 (배틀 화면의 setup.p1.team 용) */
	myTeam(): any[] {
		return (this.p1Request?.side?.pokemon || []).map((p: any) => {
			const [sp, ...rest] = String(p.details).split(', ');
			const lv = rest.find(x => /^L\d+$/.test(x));
			return { name: String(p.ident).replace(/^p\d[a-d]?: /, ''), species: sp, item: this.dex.items.get(p.item).name || '', ability: this.dex.abilities.get(p.baseAbility || p.ability).name || '',
				moves: (p.moves || []).map((m: string) => this.dex.moves.get(m).name || m), nature: 'Serious', evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
				level: lv ? +lv.slice(1) : 100, gender: rest.includes('M') ? 'M' : rest.includes('F') ? 'F' : '', shiny: rest.includes('shiny'), teraType: p.teraType || undefined };
		});
	}

	/** 팀 미리보기: 상대 팀 · 고를 마리 수 */
	get foePokes() { return this.mySide ? this.pokes[other(this.mySide)] : []; }
	get needPreview() { return !!this.p1Request?.teamPreview; }
	get bring(): number { const n = (this.lastReq?.side?.pokemon || []).length; return Math.min(n, +this.lastReq?.maxChosenTeamSize || n); }
	/** 선출 순서(1부터, 요청의 팀 순서 기준)를 보냄. 모자란 자리는 남은 포켓몬이 원래 순서대로 채움 */
	chooseTeam(order: number[]) {
		const n = (this.lastReq?.side?.pokemon || []).length, full = order.slice();
		for (let i = 1; i <= n && full.length < this.bring; i++) if (!full.includes(i)) full.push(i);
		const rq = this.lastReq?.rqid;
		this.client.send(this.room, `/choose team ${full.slice(0, this.bring).join(n > 9 ? ',' : '')}${rq ? '|' + rq : ''}`);
		this.prevTurnStart = this.turnStart; this.turnStart = 0; this.chosen = true;
		this.p1Request = { wait: true, side: this.lastReq?.side };
	}
	/** 상대를 기다리는 동안에는 보낸 선택을 거두고 다시 고를 수 있음 (쇼다운의 Cancel) */
	get canUndo() { return this.chosen && !this.ended && !this.spectate && !!this.lastReq && !this.lastReq.noCancel; }
	undo() {
		if (!this.canUndo) return;
		this.client.send(this.room, '/undo');
		this.chosen = false; this.p1Request = this.lastReq; this.turnStart = this.prevTurnStart;
		if (!this.started) this.onState?.(); else this.onLines?.([]);
	}
	/** 미리보기가 끝나 첫 행동 요청이 올 때까지 (배틀이 먼저 끝나도 풀림) */
	battleReady(): Promise<void> {
		if (this.ended || (this.p1Request?.side && !this.p1Request.teamPreview && !this.p1Request.wait)) return Promise.resolve();
		return new Promise(res => this.battleFns.push(res));
	}

	receive(lines: string[]) {
		const out: string[] = [];
		for (const line of lines) {
			if (!line) continue;
			const p = line.split('|'), cmd = p[1];
			if (cmd === 'clearpoke') { this.pokes = { p1: [], p2: [] }; continue; }
			if (cmd === 'poke' && (p[2] === 'p1' || p[2] === 'p2')) { this.pokes[p[2] as Side].push({ species: (p[3] || '').split(', ')[0].replace(/-\*$/, ''), item: !!p[4] }); continue; }
			if (cmd === 'request') { if (p[2]) this.setRequest(JSON.parse(p.slice(2).join('|'))); continue; }
			if (cmd === 'error') {
				// 고를 수 없는 선택: 같은 요청으로 다시 고르게 함
				this.lastError = p.slice(2).join('|');
				if (/Can't undo/i.test(this.lastError)) {   // 거둘 수 없는 선택(정보가 새는 경우): 다시 기다림
					this.chosen = false; this.p1Request = { wait: true, side: this.lastReq?.side };
					out.push('|-message|이 선택은 취소할 수 없습니다'); continue;
				}
				if (/^\[(Invalid|Unavailable) choice\]/.test(this.lastError)) { this.p1Request = this.lastReq; out.push(`|-message|선택할 수 없습니다: ${this.lastError.replace(/^\[.*?\]\s*/, '')}`); }
				continue;
			}
			if (cmd === 'inactive' || cmd === 'inactiveoff') { this.timerMsg(cmd, p.slice(2).join('|')); continue; }
			if (cmd === 'c' || cmd === 'chat' || cmd === 'c:') { const q = cmd === 'c:' ? p.slice(3) : p.slice(2); this.chatMsg(q[0] || '', q.slice(1).join('|')); continue; }
			if ((cmd === 'j' || cmd === 'J' || cmd === 'join') && this.isReady()) { const n = (p[2] || '').replace(/^[^A-Za-z0-9가-힣]/, ''); if (n && toID(n) !== toID(this.names.p1) && toID(n) !== toID(this.names.p2)) this.say({ who: '', text: `${n} 님이 관전하러 왔습니다`, sys: true }); continue; }
			if (cmd === 'player' && (p[2] === 'p1' || p[2] === 'p2')) { if (p[3]) { this.names[p[2] as Side] = p[3]; this.avatars[p[2] as Side] = p[4] || ''; } else continue; }
			if (cmd === 'turn') this.turnNo = +p[2] || this.turnNo;
			if (cmd === 'win') { this.ended = true; this.winner = p[2]; this.turnStart = 0; }
			if (cmd === 'tie') { this.ended = true; this.winner = ''; this.turnStart = 0; }
			if (SKIP.has(cmd)) continue;
			out.push(line);
		}
		this.hist.push(...out);
		if (!this.started) {
			if (this.isReady()) this.readyFns.splice(0).forEach(f => f());
			if (this.ended) this.battleFns.splice(0).forEach(f => f());
			this.onState?.();
			return;
		}
		if (out.length) this.deliver(out);
	}
	private deliver(raw: string[]) {
		const lines = (this.flip ? raw.map(swapTok) : raw).map(l => this.ko(l));
		for (const l of lines) { try { this.track(l); } catch {} }
		this.tracked = this.hist.length;
		clearTimeout(this.poke); this.poke = null;
		if (this.onLines) this.onLines(lines); else this.backlog.push(...lines);
	}
	private setRequest(req: any) {
		if (!this.mySide && req.side?.id) this.mySide = req.side.id;
		const r = this.flip ? swapReq(req) : req;
		for (const pk of r.side?.pokemon || []) pk.ident = this.ko(pk.ident);
		this.lastReq = this.p1Request = r; this.chosen = false;
		this.battle.p1.activeRequest = r;
		try { this.syncOwn(r); } catch {}
		if (!this.started) {
			if (this.isReady()) this.readyFns.splice(0).forEach(f => f());
			if (r.side && !r.teamPreview && !r.wait) this.battleFns.splice(0).forEach(f => f());
			this.onState?.();
			if (this.myTurn && this.everStarted) this.client.onTurn?.(this);
			this.client.onChange?.();
			return;
		}
		// 요청만 따로 온 경우(배틀 줄 없이): 화면이 다시 고르기로 넘어가게 빈 줄을 보냄. 줄이 곧 따라오면 그쪽에 맡김
		clearTimeout(this.poke);
		this.poke = setTimeout(() => { this.poke = null; if (!this.ended) this.onLines?.([]); }, 350);
	}

	/** 별명이 없는 포켓몬(이름 = 종 이름)은 한국어 이름으로 보이게 */
	private ko(line: string) {
		return line.replace(/\b(p[12][a-d]?: )([^|\n]+)/g, (m, pre, name) => { const sp = this.dex.species.get(name); const k = sp.exists && sp.name === name ? speciesKo(name) : ''; return k ? pre + k : m; });
	}
	/** 배틀 시작 줄 (화면이 뜨기 전에 받아 둔 것 전부) */
	start(): string[] {
		this.started = true;
		const lines = (this.flip ? this.hist.map(swapTok) : this.hist).map(l => this.ko(l));
		for (const l of lines.slice(this.tracked)) { try { this.track(l); } catch {} }
		this.tracked = this.hist.length;
		if (this.p1Request) { try { this.syncOwn(this.p1Request); } catch {} }
		// 이미 진행된 배틀(관전·돌아옴·다른 배틀을 하다 옴): 화면이 지난 줄을 빠르게 따라잡음
		const fresh = !this.everStarted && !this.spectate && !this.rejoin && !this.hist.some(l => /^\|turn\|([2-9]|\d\d)/.test(l));
		this.everStarted = true; this.backlog = [];
		if (!fresh) { this.backlog.push(...lines); return []; }
		return lines;
	}
	choose(choice: string): string[] | null {
		if (this.ended) return null;
		const rq = this.lastReq?.rqid;
		this.client.send(this.room, `/choose ${choice}${rq ? '|' + rq : ''}`);
		this.prevTurnStart = this.turnStart; this.turnStart = 0; this.tm.oppAt = 0; this.chosen = true;
		this.p1Request = { wait: true, side: this.lastReq?.side };   // 서버가 다음 요청을 줄 때까지 기다림
		return [];
	}
	forfeit(): string[] { this.client.send(this.room, '/forfeit'); return []; }
	/** 배틀 화면을 닫되 방에는 남음 — 줄은 계속 쌓이고, 다시 열면 따라잡음 */
	detach() { this.started = false; this.onLines = this.onDesync = this.onCatchUp = null; this.onChat = null; clearTimeout(this.poke); this.poke = null; }
	/** 지금 내가 골라야 하는가 */
	get myTurn() { const r = this.p1Request; return !this.ended && !this.spectate && !!r && !r.wait && !!(r.active || r.forceSwitch || r.teamPreview); }
	turnNo = 0;
	/** 배틀 화면을 떠날 때 방에서도 나감 */
	leave() { this.detach(); this.client.send('', `/leave ${this.room}`); this.client.battles.delete(this.room); this.client.onChange?.(); }
	dropped() { if (this.ended) return; this.ended = true; this.winner = ''; this.battleFns.splice(0).forEach(f => f()); this.onState?.(); this.onDesync?.('쇼다운 서버와 연결이 끊어졌어요'); }
	sendEmote() {}
	private say(l: Omit<PSChatLine, 'at'>) {
		const line = { ...l, at: Date.now() };
		this.chat.push(line); if (this.chat.length > 200) this.chat.shift();
		if (!l.mine) this.unread++;
		this.onChat?.(line);
	}
	private chatMsg(user: string, text: string) {
		const name = user.replace(/^[^A-Za-z0-9가-힣]/, '').replace(/@.*$/, '');
		if (text.startsWith('/')) { if (text.startsWith('/me ')) text = `* ${text.slice(4)}`; else if (text.startsWith('//')) text = text.slice(1); else return; }   // /log·/raw 같은 서버 명령 줄은 건너뜀
		this.say({ who: name, text: text.slice(0, 300), mine: toID(name) === toID(this.myName) });
	}
	/** 서버 타이머 알림 → 시간 값과 안내 줄 */
	private timerMsg(cmd: string, msg: string) {
		const now = Date.now();
		if (cmd === 'inactiveoff') { this.timerOn = false; this.say({ who: '', text: '타이머가 꺼졌습니다', sys: true }); return; }
		let m: RegExpExecArray | null;
		if ((m = /^Time left: (\d+) sec this turn \| (\d+) sec total/.exec(msg))) { this.timerOn = true; this.tm.turn = +m[1]; this.tm.total = +m[2]; this.tm.at = now; return; }
		if (/^Battle timer is ON/.test(msg)) { this.timerOn = true; const by = /requested by (.+?)\)/.exec(msg); this.say({ who: '', text: `타이머가 켜졌습니다${by ? ` (${by[1]})` : ''} — 시간이 다 되면 패배`, sys: true }); return; }
		if ((m = /^(.+) has (\d+) seconds left\.?$/.exec(msg))) {
			this.timerOn = true;
			if (toID(m[1]) === toID(this.myName)) { this.tm.turn = Math.min(this.tm.turn || +m[2], +m[2]); this.tm.at = now; }
			else { this.tm.opp = +m[2]; this.tm.oppAt = now; }
			this.say({ who: '', text: `${m[1]} 의 남은 시간 ${m[2]}초`, sys: true }); return;
		}
		if ((m = /^(.+) disconnected and has (\d+) seconds to reconnect/.exec(msg))) { this.say({ who: '', text: `${m[1]} 의 연결이 끊겼습니다 — ${m[2]}초 안에 돌아와야 합니다`, sys: true }); return; }
		if ((m = /^(.+) reconnected/.exec(msg))) { this.say({ who: '', text: `${m[1]} 이(가) 돌아왔습니다`, sys: true }); return; }
		if (msg) this.say({ who: '', text: msg.slice(0, 200), sys: true });
	}
	sendChat(text: string) { const t = text.replace(/[\r\n|]/g, ' ').trim().slice(0, 280); if (t && !t.startsWith('/')) this.client.send(this.room, t); }
	/** 타이머 켜기·끄기 (끄기는 쇼다운 규칙상 켠 사람만, 래더에서는 안 될 수 있음) */
	setTimer(on: boolean) { this.client.send(this.room, on ? '/timer on' : '/timer off'); }
	beginTurn() { if (!this.turnStart && !this.ended && !this.spectate) this.turnStart = Date.now(); }
	/** 남은 시간(ms): mine = 이번 차례에 남은 내 시간(고르는 중일 때만 줄어듦) · opp = 상대가 얼마 안 남았다고 서버가 알렸을 때만(아니면 -1) */
	psTimers() {
		const now = Date.now(), choosing = !!this.turnStart && !this.ended;
		const mine = this.timerOn && this.tm.at ? Math.max(0, this.tm.turn * 1000 - (choosing ? now - Math.max(this.tm.at, this.turnStart) : 0)) : -1;
		const opp = this.timerOn && this.tm.oppAt && now - this.tm.oppAt < this.tm.opp * 1000 + 3000 && !choosing ? Math.max(0, this.tm.opp * 1000 - (now - this.tm.oppAt)) : -1;
		return { on: this.timerOn, mine, total: this.tm.total, opp, choosing };
	}
	timers() { const t = this.psTimers(); return { game: Math.max(0, t.mine), mine: Math.max(0, t.mine), opp: 0, turn: null as number | null }; }
	/** 시간 초과는 서버가 처리함 */
	timeout() { return false; }

	// ── 대역 battle 채우기: 화면이 묻는 것(내 포켓몬 능력치·PP, 필드, 나와 있는 포켓몬의 타입 등)만 ──
	private mon(side: Side, name: string, details: string): any {
		const [sp, ...rest] = details.split(', ');
		const species = this.dex.species.get(sp);
		const lv = rest.find(x => /^L\d+$/.test(x));
		const m: any = {
			name, species, baseSpecies: this.dex.species.get(species.baseSpecies), level: lv ? +lv.slice(1) : 100, hp: 100, maxhp: 100, status: '', fainted: false, isActive: false,
			item: '', ability: '', baseAbility: '', set: { nature: '', evs: {}, ivs: {}, shiny: rest.includes('shiny') }, storedStats: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
			boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0 }, volatiles: {}, terastallized: '', teraType: '', hpType: '', illusion: null,
			moveSlots: [] as any[], baseMoveSlots: [] as any[], side: this.battle[side],
			getTypes: () => m.terastallized ? [m.terastallized] : m.species.types.slice(), getItem: () => this.dex.items.get(m.item), hasAbility: (a: string) => toID(m.ability) === toID(a),
		};
		return m;
	}
	private cond(m: any, c: string) {
		const [hp, st] = String(c).split(' ');
		if (hp === '0' || st === 'fnt') { m.hp = 0; m.fainted = true; m.status = ''; return; }
		const [a, b] = hp.split('/');
		m.hp = +a; if (b) m.maxhp = +b;
		m.status = st || '';
	}
	/** 선택 요청의 내 팀 → p1.pokemon (요청 순서 = 화면의 교체 목록 순서) */
	private syncOwn(req: any) {
		const list: any[] = req?.side?.pokemon; if (!list) return;
		const act: any[] = req.active || [];
		const b = this.battle;
		b.p1.name = this.myName;
		b.p1.pokemon = list.map((p: any, i: number) => {
			const name = String(p.ident).replace(/^p\d[a-d]?: /, '');
			let m = this.own.get(name);
			if (!m) { m = this.mon('p1', name, p.details); this.own.set(name, m); }
			m.species = this.dex.species.get(String(p.details).split(', ')[0]);
			this.cond(m, p.condition);
			m.fainted = /fnt$/.test(p.condition); m.isActive = !!p.active;
			m.item = p.item || ''; m.ability = p.ability || p.baseAbility || ''; m.baseAbility = p.baseAbility || p.ability || '';
			m.storedStats = { ...p.stats }; m.teraType = p.teraType || ''; m.terastallized = p.terastallized || '';
			const live: any[] = p.active && act[i]?.moves || [];
			m.pp ||= {};
			m.baseMoveSlots = m.moveSlots = (p.moves || []).map((id: string) => {
				const mv = this.dex.moves.get(id), max = mv.noPPBoosts ? mv.pp : Math.floor((mv.pp || 1) * 8 / 5);
				const lm = live.find(x => x.id === id);
				if (lm && lm.maxpp) m.pp[id] = lm.pp;
				return { id: mv.id || id, move: mv.name, pp: m.pp[id] ?? max, maxpp: lm?.maxpp || max };
			});
			if (p.active && act[i]) { m.canMegaEvo = act[i].canMegaEvo; m.canMegaEvoX = act[i].canMegaEvoX; m.canMegaEvoY = act[i].canMegaEvoY; }
			return m;
		});
	}
	private at(ident: string): { side: Side; slot: number; name: string; m: any } | null {
		const x = /^(p[12])([a-d])?: (.*)$/.exec(ident || ''); if (!x) return null;
		const side = x[1] as Side, slot = x[2] ? x[2].charCodeAt(0) - 97 : -1, name = x[3];
		const m = side === 'p1' ? this.own.get(name) : this.foe.get(name);
		return { side, slot, name, m };
	}
	private track(line: string) {
		const p = line.split('|'), cmd = p[1], b = this.battle;
		const fromId = (s: string) => toID(String(s || '').replace(/^(move|ability|item): /, ''));
		switch (cmd) {
		case 'turn': b.turn = +p[2] || b.turn; break;
		case 'player': if (p[2] === 'p1' || p[2] === 'p2') b[p[2]].name = p[3]; break;
		case 'switch': case 'drag': case 'replace': {
			const a = this.at(p[2]); if (!a || a.slot < 0) break;
			let m = a.m;
			if (!m) { m = this.mon(a.side, a.name, p[3]); (a.side === 'p1' ? this.own : this.foe).set(a.name, m); if (a.side === 'p2' || this.spectate) b[a.side].pokemon.push(m); }
			m.species = this.dex.species.get(p[3].split(', ')[0]);
			if (p[4]) this.cond(m, p[4]);
			const prev = b[a.side].active[a.slot];
			if (prev && prev !== m) { prev.isActive = false; prev.volatiles = {}; for (const k in prev.boosts) prev.boosts[k] = 0; }
			m.isActive = true;
			b[a.side].active[a.slot] = m;
			break;
		}
		case 'detailschange': case '-formechange': { const a = this.at(p[2]); if (a?.m) a.m.species = this.dex.species.get(p[3].split(', ')[0]); break; }
		case 'faint': { const a = this.at(p[2]); if (a?.m) { a.m.fainted = true; a.m.hp = 0; a.m.status = ''; } break; }
		case '-damage': case '-heal': case '-sethp': { const a = this.at(p[2]); if (a?.m && p[3]) this.cond(a.m, p[3]); break; }
		case '-status': { const a = this.at(p[2]); if (a?.m) a.m.status = p[3]; break; }
		case '-curestatus': { const a = this.at(p[2]); if (a?.m) a.m.status = ''; break; }
		case '-boost': case '-unboost': { const a = this.at(p[2]); if (a?.m) a.m.boosts[p[3]] = Math.max(-6, Math.min(6, (a.m.boosts[p[3]] || 0) + (cmd === '-boost' ? 1 : -1) * (+p[4] || 0))); break; }
		case '-setboost': { const a = this.at(p[2]); if (a?.m) a.m.boosts[p[3]] = +p[4] || 0; break; }
		case '-clearboost': { const a = this.at(p[2]); if (a?.m) for (const k in a.m.boosts) a.m.boosts[k] = 0; break; }
		case '-clearallboost': for (const s of ['p1', 'p2'] as const) for (const m of b[s].active) if (m) for (const k in m.boosts) m.boosts[k] = 0; break;
		case '-terastallize': { const a = this.at(p[2]); if (a?.m) a.m.terastallized = p[3]; break; }
		case '-item': { const a = this.at(p[2]); if (a?.m) a.m.item = toID(p[3]); break; }
		case '-enditem': { const a = this.at(p[2]); if (a?.m) a.m.item = ''; break; }
		case '-ability': { const a = this.at(p[2]); if (a?.m) a.m.ability = toID(p[3]); break; }
		case '-start': { const a = this.at(p[2]); if (a?.m) a.m.volatiles[fromId(p[3])] = { id: fromId(p[3]) }; break; }
		case '-end': { const a = this.at(p[2]); if (a?.m) delete a.m.volatiles[fromId(p[3])]; break; }
		case '-weather': { const id = p[2] === 'none' ? '' : toID(p[2]); b.field.weather = id; b.field.weatherState = { id }; break; }
		case '-fieldstart': { const id = fromId(p[2]); if (id.endsWith('terrain')) { b.field.terrain = id; b.field.terrainState = { id }; } else b.field.pseudoWeather[id] = { id }; break; }
		case '-fieldend': { const id = fromId(p[2]); if (id.endsWith('terrain')) { b.field.terrain = ''; b.field.terrainState = { id: '' }; } else delete b.field.pseudoWeather[id]; break; }
		case '-sidestart': { const s = b[p[2].slice(0, 2)]; const id = fromId(p[3]); if (s) { const c = s.sideConditions[id] ||= { id, layers: 0 }; c.layers++; } break; }
		case '-sideend': { const s = b[p[2].slice(0, 2)]; if (s) delete s.sideConditions[fromId(p[3])]; break; }
		case 'move': {
			// 내 포켓몬의 PP: 다음 요청이 올 때까지의 어림값 (요청이 오면 정확한 값으로 바뀜)
			const a = this.at(p[2]); const id = toID(p[3]);
			if (a?.m && a.side === 'p1' && a.m.pp && a.m.pp[id] > 0 && !/\[from\]/.test(line)) a.m.pp[id]--;
			break;
		}
		}
	}
}
