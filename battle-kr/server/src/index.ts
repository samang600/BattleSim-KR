/** 배틀시뮬 KR 온라인 대전 서버 (Cloudflare Workers + Durable Objects, 무료 요금제)
 *
 *  친구 대전·랜덤 대전은 '선택 중계' 방식: 두 앱이 같은 시드·팀으로 같은 배틀을 돌리고, 서버는 선택을 받은 순서대로 양쪽에 돌려준다.
 *  (판정은 앱 엔진이 하므로 앱 버전이 같아야 함 — 입장 때 확인. 서버 판정 방식은 src/match.ts, 랭크전용으로 남겨 둠)
 *
 *  GET /            상태 확인
 *  GET /ws?room=CODE   방 (Durable Object 하나)
 *    앱 → {t:'peek'}                      방 정보만 (입장 전)
 *         {t:'join', name, token, team, ruleId?, doubles?, pick?, version}   처음 들어온 사람(방장)이 규칙·형식·참가 수(pick)를 정함
 *         {t:'pick', idx:[...]}           엔트리 확인 후 참가 포켓몬·순서 (팀 안 번호, 0부터)
 *         {t:'choose', choice}            내 선택 ('forfeit' = 기권)
 *         {t:'emote', id}                 배틀 중 정해진 한마디 번호 → 양쪽에 {t:'emote', side, id} (저장 안 함)
 *         {t:'leave'}                     배틀 전에 나감 (상대에게 알림)
 *    서버 → {t:'room', ...}  {t:'preview', side, pick, doubles, ruleId, p1:{name,team,sprite}, p2:{...}, picked}  (둘 다 들어오면: 서로 전체 엔트리)
 *           {t:'start', side, seed, ruleId, doubles, p1:{name,team}, p2:{name,team}}  (둘 다 고르면: 고른 포켓몬만, 고른 순서)
 *           연결이 끊긴 채 GRACE 가 지나면 그쪽의 'forfeit disconnect' 를 대신 넣음 (배틀 전이면 {t:'error'} 로 취소)
 *           {t:'input', side, choice, n}  (n = 몇 번째 선택, 1부터)   {t:'inputs', list}  (재접속 때 지금까지 전부)   {t:'error', msg}
 *  4인 방 (v2.87.1, 2vs2 멀티배틀): create.seats = 4 면 자리가 p1~p4 (p1·p2 대 p3·p4). 중계는 같고, 넷이 모두 준비·선택해야 시작. 방장이 나가면 방이 닫힘. GET / 가 seats4: true 를 알림
 *  GET /queue       랜덤 대전 매칭 (Lobby)
 *    앱 → {t:'queue', doubles, pick, version, token}   서버 → {t:'matched', code}
 *
 *  로비식 방 (v2.67): 만든 방은 로비 목록에 올라가고(규칙이 달라도 보임), 공개 방 또는 비밀번호 방.
 *    입장: {t:'join', ..., create:{title, pw, ruleId, doubles, pick}} (방 만들기) · {t:'join', ..., pw} (들어가기, 팀 없이도 됨)
 *    방 안: {t:'team', team} 파티 바꾸기 · {t:'rules', ruleId, doubles, pick} 방장이 규칙·형식 바꾸기 · {t:'ready', on} 준비
 *           {t:'chat', text} 채팅 → {t:'chat', side, name, text, at} (처음 들어오면 {t:'chatlog', list})
 *           {t:'leave'} 손님이 나가면 자리가 비고, 방장이 나가면 남은 사람이 방장이 됨(혼자였으면 방이 닫힘) · {t:'again'} 배틀이 끝난 뒤 방으로 돌아가기
 *    둘 다 준비하면 {t:'preview'} → 고르기 → {t:'start'} (그다음은 위와 같음)
 *  GET /lobby       로비 목록 (Lobby): 앱 → {t:'list'}  서버 → {t:'rooms', list:[{code,title,host,sprite,ruleId,doubles,pick,locked,players,status,version}]} (바뀔 때마다)
 */
import { DurableObject } from 'cloudflare:workers';

interface Env { ROOMS: DurableObjectNamespace<Room>; LOBBY: DurableObjectNamespace<Lobby>; BACKUP: DurableObjectNamespace<Backup> }
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
const ROOM_TTL = 6 * 3600 * 1000;   // 방은 6시간 뒤 지움
const GRACE = 60 * 1000;            // 연결이 끊기고 이만큼 돌아오지 않으면 기권 처리
/** 시간 규칙 (포켓몬 챔피언스 랭크배틀과 같게): 한 번 고르는 시간 45초 · 내 시간(持ち時間) 7분 · 대전 시간 20분 */
const TURN = 45 * 1000, OWN = 7 * 60 * 1000, GAME = 20 * 60 * 1000;
/** 하트비트: 앱이 10초마다 ping(서버를 깨우지 않는 자동 응답). 이만큼 소식이 없으면(휴대폰 잠자기 등 소켓만 남은 경우) 끊긴 것으로 봄.
 *  확인은 주기 알람 대신 배틀 중인 앱이 20초마다 보내는 {t:'check'} 로 함 — 받은 메시지는 요청 1/20 로 세고 저장소에 쓰지 않아서
 *  (알람은 1번마다 요청 1 + 쓴 줄 1) 무료 한도(하루 쓴 줄 10만)를 훨씬 덜 씀. 알람은 끊김 기한·대전 시간 끝·방 수명에만 */
const STALE = 30 * 1000;

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		const url = new URL(req.url);
		if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
		if (url.pathname === '/') return json({ ok: true, service: 'battlesim-kr', time: Date.now(), seats4: true });
		if (url.pathname === '/room' && req.method === 'POST') return json({ code: newCode() });
		const ws = req.headers.get('Upgrade') === 'websocket';
		if (url.pathname === '/ws') {
			const code = (url.searchParams.get('room') || '').toUpperCase();
			if (!/^[A-Z0-9]{4,8}$/.test(code)) return json({ error: '방 코드가 올바르지 않아요' }, 400);
			if (!ws) return json({ error: 'WebSocket 으로 연결해 주세요' }, 426);
			return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
		}
		if (url.pathname === '/queue' || url.pathname === '/lobby') {
			if (!ws) return json({ error: 'WebSocket 으로 연결해 주세요' }, 426);
			return env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch(req);
		}
		if (url.pathname === '/backup') return backupRoute(req, env, url);
		if (url.pathname === '/ps-login' && req.method === 'POST') return psLogin(req);
		if (url.pathname === '/trainer-sprite' && req.method === 'GET') return trainerSprite(url);
		if (url.pathname === '/ps-ladder' && req.method === 'GET') return psLadder(url);
		return json({ error: 'not found' }, 404);
	},
};

// ── 쇼다운 로그인 중계 (시험판) ──
// 쇼다운 로그인 서버는 다른 사이트에서 온 요청(CORS)을 받지 않아, 앱 대신 여기서 그대로 전달하고 답(이름 확인서)만 돌려준다.
// 보내는 곳은 쇼다운 로그인 서버로 고정. 비밀번호는 저장하지도 기록(log)하지도 않는다.
const PS_LOGIN = 'https://play.pokemonshowdown.com/api/';
async function psLogin(req: Request): Promise<Response> {
	let b: any;
	try { b = JSON.parse(await req.text()); } catch { return json({ error: '요청이 올바르지 않아요' }, 400); }
	const name = String(b?.name || '').slice(0, 18), pass = String(b?.pass || '').slice(0, 200), challstr = String(b?.challstr || '').slice(0, 2000);
	const userid = name.toLowerCase().replace(/[^a-z0-9]/g, '');
	if (!userid || !challstr) return json({ error: '이름을 적어 주세요' }, 400);
	const form = new URLSearchParams(pass ? { name, pass, challstr } : { userid, challstr });
	let text = '';
	try {
		const r = await fetch(PS_LOGIN + (pass ? 'login' : 'getassertion'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
		text = await r.text();
	} catch { return json({ error: '쇼다운 로그인 서버에 닿지 못했어요' }, 502); }
	if (pass) {
		let o: any = null;
		try { o = JSON.parse(text.replace(/^\]/, '')); } catch {}
		if (!o?.actionsuccess || !o.assertion) return json({ error: '이름이나 비밀번호가 맞지 않아요' }, 403);
		text = String(o.assertion);
	}
	// 확인서 대신 오는 답: ';' 로 시작 = 등록된 이름(비밀번호 필요), ';;' = 오류 문구
	if (text.startsWith(';;')) return json({ error: text.slice(2).slice(0, 200) }, 403);
	if (text.startsWith(';') || !text.trim()) return json({ error: '등록된 이름이에요. 비밀번호를 적어 주세요' }, 403);
	return json({ assertion: text.trim() });
}

// ── 트레이너 그림 전달 (커스텀 트레이너 묶음 내보내기용) ──
// 쇼다운 그림 서버는 다른 사이트에서 파일 내용을 읽지 못하게 해서(CORS), 웹 앱이 빌려 쓰는 트레이너 그림을 zip 에 담을 때만 여기서 받아 감. 보내는 곳은 고정
async function trainerSprite(url: URL): Promise<Response> {
	const id = url.searchParams.get('id') || '';
	if (!/^[a-z0-9-]{1,40}$/.test(id)) return json({ error: '그림 이름이 올바르지 않아요' }, 400);
	let r: Response;
	try { r = await fetch(`https://play.pokemonshowdown.com/sprites/trainers/${id}.png`); } catch { return json({ error: '그림 서버에 닿지 못했어요' }, 502); }
	if (!r.ok) return json({ error: '그런 그림이 없어요' }, 404);
	return new Response(r.body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', ...CORS } });
}

/** 쇼다운 형식별 레이팅 (공개 정보): 로그인 서버가 다른 사이트의 요청을 받지 않아 전달만 함. GET /ps-ladder?user=<쇼다운 id> → [{formatid, elo, gxe, w, l, t}, …] */
async function psLadder(url: URL): Promise<Response> {
	const user = (url.searchParams.get('user') || '').toLowerCase();
	if (!/^[a-z0-9]{1,18}$/.test(user)) return json({ error: '이름이 올바르지 않아요' }, 400);
	let text = '';
	try { const r = await fetch(`https://play.pokemonshowdown.com/~~showdown/action.php?act=ladderget&user=${user}`); text = await r.text(); } catch { return json({ error: '쇼다운 서버에 닿지 못했어요' }, 502); }
	let list: any;
	try { list = JSON.parse(text.replace(/^\]/, '')); } catch { return json({ error: '쇼다운 서버의 답을 읽지 못했어요' }, 502); }
	if (!Array.isArray(list)) return json([]);
	return json(list.slice(0, 400).map((r: any) => ({ formatid: String(r.formatid || ''), elo: +r.elo || 0, gxe: +r.gxe || 0, w: +r.w || 0, l: +r.l || 0, t: +r.t || 0 })));
}

// ── 세이브 클라우드 백업 (백업 코드 방식: 계정 없음, 코드를 아는 사람만 읽고 덮어씀) ──
// POST /backup {data, code?} → {code, at}   (code 가 없으면 새 코드, 있으면 그 코드에 덮어씀)
// GET  /backup?code=XXXXXXXXXXXX → {data, at}
// 코드 하나 = Backup Durable Object 하나. 새 코드 만들기는 IP 마다 하루 BACKUP_NEW_PER_DAY 번까지 (ip:… 이름의 같은 클래스가 셈)
const BACKUP_MAX = 1_000_000;          // 글자 수 (리플레이를 뺀 세이브는 보통 수십 KB)
const BACKUP_CHUNK = 30_000;           // 값 하나의 크기 한도를 넘지 않게 나눠 저장
const BACKUP_TTL = 400 * 86400_000;    // 이만큼 쓰지도 읽지도 않으면 지움
const BACKUP_NEW_PER_DAY = 20, BACKUP_WRITE_GAP = 3000;
const backupCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
const cleanCode = (c: any) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function backupRoute(req: Request, env: Env, url: URL): Promise<Response> {
	const obj = (name: string) => env.BACKUP.get(env.BACKUP.idFromName(name));
	if (req.method === 'GET') {
		const code = cleanCode(url.searchParams.get('code'));
		if (code.length !== 12) return json({ error: '백업 코드는 12자리예요' }, 400);
		return obj('c:' + code).fetch('https://do/get');
	}
	if (req.method !== 'POST') return json({ error: 'not found' }, 404);
	let body: any;
	try { body = JSON.parse(await req.text()); } catch { return json({ error: '요청이 올바르지 않아요' }, 400); }
	const data = body?.data;
	if (typeof data !== 'string' || !data) return json({ error: '보낼 데이터가 없어요' }, 400);
	if (data.length > BACKUP_MAX) return json({ error: '세이브가 너무 커서 올릴 수 없어요' }, 413);
	let code = cleanCode(body.code);
	if (code && code.length !== 12) return json({ error: '백업 코드는 12자리예요' }, 400);
	const put = async (c: string, fresh: boolean) => {
		const r = await obj('c:' + c).fetch('https://do/put' + (fresh ? '?new=1' : ''), { method: 'POST', body: data });
		if (r.status !== 200) return r;
		return json({ ...(await r.json() as any), code: c });
	};
	if (code) return put(code, false);
	const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
	const ok = await obj('ip:' + ip).fetch('https://do/rate');
	if (ok.status !== 200) return ok;
	for (let i = 0; i < 4; i++) { const r = await put(backupCode(), true); if (r.status !== 409) return r; }
	return json({ error: '코드를 만들지 못했어요. 다시 해 주세요' }, 500);
}
export class Backup extends DurableObject<Env> {
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url), st = this.ctx.storage, now = Date.now();
		if (url.pathname === '/rate') {
			const day = Math.floor(now / 86400_000), r = (await st.get<{ day: number; n: number }>('rate')) || { day, n: 0 };
			if (r.day !== day) { r.day = day; r.n = 0; }
			if (r.n >= BACKUP_NEW_PER_DAY) return json({ error: '오늘은 새 백업 코드를 더 만들 수 없어요. 이미 받은 코드에 덮어써 주세요' }, 429);
			r.n++; await st.put('rate', r); await st.setAlarm(now + 2 * 86400_000);
			return json({ ok: true });
		}
		const meta = await st.get<{ at: number; n: number; w: number }>('meta');
		if (url.pathname === '/get') {
			if (!meta) return json({ error: '이 코드의 백업이 없어요. 코드를 다시 확인해 주세요' }, 404);
			const parts = await st.get<string>(Array.from({ length: meta.n }, (_, i) => 'c' + i));
			let data = ''; for (let i = 0; i < meta.n; i++) data += parts.get('c' + i) || '';
			await st.setAlarm(now + BACKUP_TTL);
			return json({ data, at: meta.at });
		}
		if (url.pathname === '/put') {
			const fresh = url.searchParams.get('new') === '1';
			if (fresh && meta) return json({ error: 'exists' }, 409);
			if (!fresh && !meta) return json({ error: '이 코드의 백업이 없어요. 코드를 지우고 새로 올려 주세요' }, 404);
			if (meta && now - meta.w < BACKUP_WRITE_GAP) return json({ error: '잠시 뒤에 다시 해 주세요' }, 429);
			const data = await req.text(), n = Math.ceil(data.length / BACKUP_CHUNK) || 1;
			const put: { [k: string]: any } = { meta: { at: now, n, w: now } };
			for (let i = 0; i < n; i++) put['c' + i] = data.slice(i * BACKUP_CHUNK, (i + 1) * BACKUP_CHUNK);
			const old = meta ? Array.from({ length: Math.max(0, meta.n - n) }, (_, i) => 'c' + (n + i)) : [];
			const keys = Object.keys(put);
			for (let i = 0; i < keys.length; i += 100) await st.put(Object.fromEntries(keys.slice(i, i + 100).map(k => [k, put[k]])));
			for (let i = 0; i < old.length; i += 100) await st.delete(old.slice(i, i + 100));
			await st.setAlarm(now + BACKUP_TTL);
			return json({ code: '', at: now });
		}
		return json({ error: 'not found' }, 404);
	}
	async alarm() { await this.ctx.storage.deleteAll(); }
}

/** 자리: 보통 방은 p1(방장)·p2. 4자리 방(seats 4 — 2vs2 멀티배틀)은 p1·p2 가 한 편, p3·p4 가 한 편 */
type Side = 'p1' | 'p2' | 'p3' | 'p4';
const SIDES2: Side[] = ['p1', 'p2'], SIDES4: Side[] = ['p1', 'p2', 'p3', 'p4'];
interface Player { name: string; token: string; team: any[]; version: string; sprite?: string; picked?: number[]; ready?: boolean }
interface ChatMsg { side: Side | ''; name: string; text: string; at: number }
interface RoomState { code: string; ruleId: string; doubles: boolean; pick: number; players: { [sd in Side]?: Player }; /** 자리 수 (없으면 2) */ seats?: 2 | 4;
	seed?: number[]; inputs: [Side, string][]; ended?: boolean; created: number; away?: { [sd in Side]?: number };
	startedAt?: number; spent?: { [sd in Side]?: number };
	/** 로비식 방: 제목 · 비밀번호(SHA-256) · 채팅 · 닫힘 · 로비에 마지막으로 알린 카드(같으면 다시 안 보냄) */ lobby?: boolean; title?: string; pw?: string; chat?: ChatMsg[]; closed?: boolean; cardKey?: string }
/** 채팅: 한 사람당 이 간격에 1줄 · 저장은 이 간격에 한 번(그 사이 줄은 다음 저장 때 같이 — 방이 잠들면 마지막 몇 줄이 기록에서 빠질 수 있음) */
const CHAT_GAP = 2000, CHAT_SAVE_GAP = 10 * 1000;
const sha = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bskr:' + t))), b => b.toString(16).padStart(2, '0')).join('');
const CHAT_KEEP = 30;
/** 로비 목록 한 줄 */
interface RoomCard { code: string; title: string; host: string; sprite: string; ruleId: string; doubles: boolean; pick: number; locked: boolean; players: number; status: 'waiting' | 'battle'; version: string; at: number; seats?: number }

export class Room extends DurableObject<Env> {
	private st: RoomState | null = null;
	/** 지금 걸려 있는 알람 시각 (같으면 다시 쓰지 않음 — setAlarm 도 1줄 쓰기) */
	private alarmAt: number | null | undefined = undefined;
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// ping 은 깨우지 않고 자동 응답 (마지막 응답 시각으로 살아 있는지 봄)
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
	}
	private lastSeen(ws: WebSocket) {
		const a = (ws.deserializeAttachment() as any)?.at || 0;
		const r = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0;
		return Math.max(a, r);
	}
	/** 이 방의 자리들 */
	private sides(): Side[] { return this.st?.seats === 4 ? SIDES4 : SIDES2; }
	private full() { return this.sides().every(sd => !!this.st!.players[sd]); }
	private allReady() { return this.sides().every(sd => !!this.st!.players[sd]?.ready); }
	private map<T>(f: (sd: Side) => T): { [sd: string]: T } { return Object.fromEntries(this.sides().map(sd => [sd, f(sd)])); }
	private alive(side: Side, now = Date.now()) { return this.sockets(side).filter(w => w.readyState === 1 && now - this.lastSeen(w) < STALE); }
	private clock() {
		const s = this.st!, sp = s.spent || {};
		return { turn: TURN, own: OWN, game: GAME, left: this.map(sd => Math.max(0, OWN - (sp[sd] || 0))),
			gameLeft: s.startedAt ? Math.max(0, s.startedAt + GAME - Date.now()) : GAME };
	}
	private async load(code = ''): Promise<RoomState> {
		if (!this.st) this.st = (await this.ctx.storage.get<RoomState>('room')) || { code, ruleId: 'mzdt_one.natdex.no.no', doubles: false, pick: 6, players: {}, inputs: [], created: Date.now() };
		if (!this.st.code && code) this.st.code = code;
		return this.st;
	}
	/** 저장 + (로비 방이면) 목록 카드가 바뀐 경우만 로비에 알림 — cardKey 를 같이 저장하므로 방이 잠들었다 깨도 같은 카드를 다시 보내지 않음 */
	private async save() {
		const c = this.cardChange();
		await this.ctx.storage.put('room', this.st!);
		if (c !== undefined) await this.sendCard(c);
	}
	private sideOf(ws: WebSocket): Side | null { return (ws.deserializeAttachment() as any)?.side ?? null; }
	private sockets(side?: Side) { return this.ctx.getWebSockets().filter(ws => !side || this.sideOf(ws) === side); }
	private send(ws: WebSocket, m: any) { try { ws.send(JSON.stringify(m)); } catch {} }
	private roomInfo(side: Side | null) {
		const s = this.st!;
		return { t: 'room', code: s.code, side, ruleId: s.ruleId, doubles: s.doubles, pick: s.pick || 6,
			picked: this.map(sd => !!s.players[sd]?.picked), status: s.ended ? 'ended' : s.seed ? 'battle' : 'waiting',
			players: this.map(sd => s.players[sd]?.name || null), version: s.players.p1?.version,
			online: this.map(sd => this.alive(sd).length > 0), away: s.away || {},
			lobby: !!s.lobby, title: s.title || '', locked: !!s.pw, closed: !!s.closed, seats: s.seats || 2,
			ready: this.map(sd => !!s.players[sd]?.ready), hasTeam: this.map(sd => !!s.players[sd]?.team?.length),
			sprites: this.map(sd => s.players[sd]?.sprite || '') };
	}
	/** 로비 목록에 알림 (바뀐 경우만). 닫혔거나 끝났거나 로비 방이 아니면 목록에서 뺌 */
	private chatSavedAt = 0;
	/** 로비 목록 카드가 바뀌었으면 그 카드(없앨 땐 null)를, 같으면 undefined. 마지막으로 알린 카드는 상태(cardKey)에 기억 */
	private cardChange(): RoomCard | null | undefined {
		const s = this.st!;
		if (!s.lobby) return undefined;
		const p1 = s.players.p1;
		const card: RoomCard | null = !p1 || s.closed ? null : { code: s.code, title: s.title || `${p1.name}의 방`, host: p1.name, sprite: p1.sprite || '', ruleId: s.ruleId, doubles: s.doubles,
			pick: s.pick || 6, locked: !!s.pw, players: this.sides().filter(sd => !!s.players[sd]).length, status: s.seed && !s.ended ? 'battle' : 'waiting', version: p1.version, at: s.created, ...(s.seats === 4 ? { seats: 4 } : {}) };
		const key = JSON.stringify(card);
		if (key === s.cardKey) return undefined;
		s.cardKey = key;
		return card;
	}
	private async sendCard(card: RoomCard | null) {
		try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby')).fetch('https://lobby/update', { method: 'POST', body: JSON.stringify({ code: this.st!.code, card }) }); } catch {}
	}
	/** 저장하지 않는 경로(닫기 등)에서 로비에 알림 */
	private async notifyLobby() { const c = this.cardChange(); if (c !== undefined) await this.sendCard(c); }
	private sendPreviews() { for (const sd of this.sides()) for (const w of this.sockets(sd)) this.send(w, this.previewMsg(sd)); }
	private broadcastRoom() { for (const ws of this.ctx.getWebSockets()) this.send(ws, this.roomInfo(this.sideOf(ws))); }
	private startMsg(side: Side) {
		const s = this.st!;
		return { t: 'start', side, seed: s.seed, ruleId: s.ruleId, doubles: s.doubles, clock: this.clock(), seats: s.seats || 2,
			...this.map(sd => this.pub(sd, true)) };
	}
	private pub(sd: Side, picked: boolean) {
		const p = this.st!.players[sd]!;
		return { name: p.name, sprite: p.sprite, team: picked && p.picked ? p.picked.map(i => p.team[i]) : p.team };
	}
	private previewMsg(side: Side) {
		const s = this.st!;
		return { t: 'preview', side, pick: s.pick || 6, doubles: s.doubles, ruleId: s.ruleId, seats: s.seats || 2, ...this.map(sd => this.pub(sd, false)), picked: !!s.players[side]?.picked };
	}
	/** 둘 다 골랐으면 시드를 정하고 시작 */
	private async maybeStart() {
		const s = this.st!;
		if (s.seed || !this.sides().every(sd => !!s.players[sd]?.picked)) return false;
		s.seed = Array.from(crypto.getRandomValues(new Uint16Array(4)));
		s.startedAt = Date.now(); s.spent = {};
		await this.save(); await this.schedule();
		this.broadcastRoom();
		for (const sd of this.sides()) for (const w of this.sockets(sd)) this.send(w, this.startMsg(sd));
		return true;
	}
	/** 알람: 방 수명(TTL) · 끊긴 쪽 기한 · 대전 시간 끝 중 빠른 것. 이미 그 시각이면 쓰지 않음 */
	private async schedule() {
		const s = this.st!;
		const live = !s.ended && this.full();
		const ts = [s.created + ROOM_TTL, ...this.sides().map(sd => s.away?.[sd]), live && s.seed && s.startedAt ? s.startedAt + GAME : 0].filter((x): x is number => !!x);
		const want = Math.min(...ts);
		if (this.alarmAt === undefined) this.alarmAt = await this.ctx.storage.getAlarm();
		if (this.alarmAt === want) return;
		this.alarmAt = want;
		await this.ctx.storage.setAlarm(want);
	}
	/** 소식 없는 쪽(잠자기 등)을 끊긴 것으로: 소켓을 닫고 마지막 소식 + STALE + GRACE 까지 기다림. 바뀌었으면 true */
	private markStale(now: number): boolean {
		const s = this.st!;
		if (s.ended || !this.full()) return false;
		let changed = false;
		for (const sd of this.sides()) {
			if (s.away?.[sd] || this.alive(sd, now).length) continue;
			const socks = this.sockets(sd);
			const last = Math.max(0, ...socks.map(w => this.lastSeen(w)));
			for (const w of socks) try { w.close(4000, 'stale'); } catch {}
			s.away = { ...(s.away || {}), [sd]: (last || now) + STALE + GRACE };
			changed = true;
		}
		if (changed) this.broadcastRoom();
		return changed;
	}
	private pushChat(msg: ChatMsg) { const s = this.st!; s.chat = [...(s.chat || []), msg].slice(-CHAT_KEEP); }
	private sendChatTail() { const c = this.st!.chat || []; const last = c[c.length - 1]; if (last) for (const w of this.ctx.getWebSockets()) this.send(w, { t: 'chat', ...last }); }
	/** 로비 방 대기 중에 방장이 빠짐: 남은 사람이 있으면 그 사람이 방장이 됨 (자리 p2 → p1). 아무도 없으면 false */
	private handOver(note: string): boolean {
		const s = this.st!, g = s.players.p2;
		if (!g || s.seats === 4) return false;   // 4자리 방은 방장을 넘기지 않음 (자리가 편을 뜻하므로) — 방장이 나가면 방을 닫음
		for (const w of this.ctx.getWebSockets()) {
			const a = w.deserializeAttachment() as any;
			try { if (a?.side === 'p1') w.serializeAttachment({ at: Date.now() }); else if (a?.side === 'p2') w.serializeAttachment({ ...a, side: 'p1' }); } catch {}
		}
		s.players = { p1: { ...g, ready: false, picked: undefined } };
		s.away = s.away?.p2 ? { p1: s.away.p2 } : {};
		this.pushChat({ side: '', name: '', text: `${note} ${g.name} 님이 방장이 됐어요`, at: Date.now() });
		this.broadcastRoom(); this.sendChatTail();
		return true;
	}
	/** 로비 방에서 손님 자리를 비움 (나감·끊김). 방장 자리면 남은 사람에게 방장을 넘기고, 혼자였으면 방을 닫음 */
	private dropPlayer(sd: Side, note: string) {
		const s = this.st!;
		if (sd === 'p1' && this.handOver(note)) return;
		if (sd === 'p1') { s.closed = true; s.ended = true; for (const w of this.ctx.getWebSockets()) this.send(w, { t: 'error', msg: '방장의 연결이 끊어져 방이 닫혔어요' }); void this.notifyLobby(); return; }
		for (const w of this.sockets(sd)) { try { w.serializeAttachment({ at: Date.now() }); } catch {} }
		delete s.players[sd]; delete s.away?.[sd];
		for (const o of this.sides()) if (s.players[o]) { s.players[o]!.ready = false; s.players[o]!.picked = undefined; }
		this.pushChat({ side: '', name: '', text: note, at: Date.now() });
		this.broadcastRoom(); this.sendChatTail();
	}
	/** 배틀이 끝난 로비 방을 대기실 상태로. 연결이 끊긴 쪽의 기한(away)은 그대로 둠 — 지우면 끊긴 사람이 방에 계속 남은 것으로 보임 */
	private resetBattle() {
		const s = this.st!;
		s.seed = undefined; s.inputs = []; s.ended = false; s.startedAt = undefined; s.spent = undefined;
		for (const sd of this.sides()) {
			if (this.alive(sd).length && s.away) delete s.away[sd];
			if (s.players[sd]) { s.players[sd]!.ready = false; s.players[sd]!.picked = undefined; }
		}
	}
	private relay(side: Side, choice: string) {
		const s = this.st!;
		s.inputs.push([side, choice]);
		if (choice.startsWith('forfeit') || choice === 'tod') s.ended = true;   // 끝 (안 그러면 대전 시간 알람이 계속 다시 울림)
		const msg = { t: 'input', side, choice, n: s.inputs.length, clock: this.clock() };
		for (const w of this.ctx.getWebSockets()) if (this.sideOf(w)) this.send(w, msg);
	}

	async fetch(req: Request): Promise<Response> {
		await this.load((new URL(req.url).searchParams.get('room') || '').toUpperCase());
		const pair = new WebSocketPair();
		this.ctx.acceptWebSocket(pair[1]);   // 잠들어도 연결 유지 (hibernation)
		if (this.alarmAt === undefined) this.alarmAt = await this.ctx.storage.getAlarm();
		if (!this.alarmAt) { this.alarmAt = Date.now() + ROOM_TTL; await this.ctx.storage.setAlarm(this.alarmAt); }
		return new Response(null, { status: 101, webSocket: pair[0] });
	}
	async alarm() {
		this.alarmAt = null;   // 방금 울림
		const s = await this.load();
		const now = Date.now();
		let dirty = false;
		if (!s.code || now >= s.created + ROOM_TTL) { s.closed = true; await this.notifyLobby(); for (const ws of this.ctx.getWebSockets()) try { ws.close(1000, '방이 닫혔어요'); } catch {} await this.ctx.storage.deleteAll(); this.st = null; return; }
		// 대전 시간 끝: 양쪽 앱이 같은 판정(남은 포켓몬 수 → 남은 HP 비율 → HP 합)으로 끝냄
		if (s.seed && !s.ended && s.startedAt && now >= s.startedAt + GAME) { this.relay('p1', 'tod'); dirty = true; }
		if (this.markStale(now)) dirty = true;
		for (const sd of this.sides()) {
			const t = s.away?.[sd];
			if (!t || t > now) continue;
			delete s.away![sd]; dirty = true;
			if (this.alive(sd, now).length) continue;   // 그새 돌아옴
			if (s.seed && !s.ended) this.relay(sd, 'forfeit disconnect');
			else if (s.lobby && !s.closed) { if (s.seed) this.resetBattle(); this.dropPlayer(sd, `${s.players[sd]?.name || '상대'}의 연결이 끊어졌어요`); }   // 로비 방: (끝난 배틀은 정리하고) 손님 자리 비움 · 방장이면 남은 사람에게 넘김
			else if (!s.ended) { s.ended = true; for (const w of this.ctx.getWebSockets()) this.send(w, { t: 'error', msg: `${s.players[sd]?.name || '상대'}의 연결이 끊어져 대전이 취소됐어요` }); }
		}
		if (dirty) { await this.save(); await this.notifyLobby(); }
		await this.schedule();
	}

	async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
		const s = await this.load();
		let m: any;
		try { m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
		const err = (msg: string) => this.send(ws, { t: 'error', msg });
		const att = ws.deserializeAttachment() as any;
		if (att?.side) ws.serializeAttachment({ ...att, at: Date.now() });

		if (m.t === 'peek') return this.send(ws, this.roomInfo(null));
		if (m.t === 'join') {
			const token = String(m.token || '').slice(0, 64), version = String(m.version || '');
			if (!token) return err('token 이 필요해요');
			if (s.closed) return err('닫힌 방이에요');
			let side: Side | null = this.sides().find(sd => s.players[sd]?.token === token) || null;
			const fresh = !side;
			if (!side) {
				if (this.full()) return err('방이 꽉 찼어요');
				if (s.players.p1 && s.players.p1.version !== version) return err(`앱 버전이 달라서 함께 대전할 수 없어요 (방장 v${s.players.p1.version} · 나 v${version}). 둘 다 최신 버전으로 맞춰 주세요.`);
				if (s.players.p1 && s.pw && (await sha(String(m.pw || ''))) !== s.pw) return err('비밀번호가 맞지 않아요');
				if (!s.players.p1 && s.ended) return err('이미 끝난 방이에요');
				const team = Array.isArray(m.team) ? m.team.slice(0, 6) : [];
				const lobbyJoin = !!m.create || (!!s.lobby && !!s.players.p1);
				if (!team.length && !lobbyJoin) return err('팀이 비어 있어요');
				side = this.sides().find(sd => !s.players[sd])!;
				let name = String(m.name || '트레이너').slice(0, 16);
				for (let k = 2; this.sides().some(sd => s.players[sd]?.name === name); k++) name = String(m.name || '트레이너').slice(0, 16) + ` (${k})`;   // 승자 판정이 이름으로 되므로 겹치지 않게
				if (side === 'p1') {
					if (m.ruleId) s.ruleId = String(m.ruleId).slice(0, 80); s.doubles = !!m.doubles; s.pick = [3, 4, 6].includes(m.pick) ? m.pick : 6;
					if (m.create) {   // 로비식 방 만들기
						const c = m.create;
						s.lobby = true; s.title = String(c.title || '').slice(0, 24); s.pw = c.pw ? await sha(String(c.pw).slice(0, 16)) : undefined;
						if (c.ruleId) s.ruleId = String(c.ruleId).slice(0, 80); s.doubles = !!c.doubles; s.pick = [3, 4, 6].includes(c.pick) ? c.pick : 6;
						if (c.seats === 4) s.seats = 4;   // 2vs2 멀티배틀 방
						s.chat = [];
					}
				}
				s.players[side] = { name, token, team, version, sprite: String(m.sprite || '').slice(0, 48) };
				if (s.lobby) this.pushChat({ side: '', name: '', text: `${name} 님이 ${side === 'p1' ? '방을 만들었어요' : '들어왔어요'}`, at: Date.now() });
				await this.save();
			}
			ws.serializeAttachment({ side, at: Date.now() });
			if (s.away?.[side]) { delete s.away[side]; await this.save(); await this.schedule(); }
			if (s.ended && !s.seed && !s.lobby) return err('이미 끝난 방이에요');
			this.broadcastRoom();
			if (s.lobby) {
				this.send(ws, { t: 'chatlog', list: s.chat || [] });
				const last = (s.chat || [])[(s.chat || []).length - 1];   // 들어왔다는 알림은 다른 사람에게도
				if (fresh && last) for (const w of this.ctx.getWebSockets()) if (w !== ws) this.send(w, { t: 'chat', ...last });
			}
			if (s.seed) {   // 재접속: 시작 정보와 지금까지의 선택
				this.send(ws, this.startMsg(side));
				this.send(ws, { t: 'inputs', list: s.inputs, clock: this.clock() });
			} else if (this.full() && (!s.lobby || this.allReady())) {   // 둘 다 들어옴(로비 방은 둘 다 준비): 서로 전체 엔트리 → 고르기
				// 다시 접속한 것이면 본인에게만 (상대에게도 보내면 상대의 고르기 화면과 시간이 처음으로 돌아감)
				for (const sd of this.sides()) for (const w of this.sockets(sd)) if (w === ws || (fresh && sd !== side)) this.send(w, this.previewMsg(sd));
			}
			return;
		}
		const side = this.sideOf(ws);
		if (!side) return err('먼저 입장해 주세요');
		if (m.t === 'pick') {
			const p = s.players[side]!, need = Math.min(s.pick || 6, p.team.length);
			const idx = Array.isArray(m.idx) ? m.idx.map(Number) : [];
			if (s.seed || p.picked || s.ended) return;
			if (idx.length !== need || new Set(idx).size !== need || idx.some((i: number) => !Number.isInteger(i) || i < 0 || i >= p.team.length)) return err('참가 포켓몬을 다시 골라 주세요');
			p.picked = idx;
			await this.save();
			if (!(await this.maybeStart())) this.broadcastRoom();
			return;
		}
		// 배틀 중 한마디: 정해진 문구의 번호만 중계 (저장하지 않음 — 쓰기 0, 2초에 한 번)
		if (m.t === 'emote') {
			const id = Number(m.id);
			if (!s.seed || s.ended || !Number.isInteger(id) || id < 0 || id > 15) return;
			const now = Date.now(), att = ws.deserializeAttachment() as any;
			if (now - (att?.emoteAt || 0) < CHAT_GAP) return;
			ws.serializeAttachment({ ...att, emoteAt: now });
			for (const w of this.ctx.getWebSockets()) if (this.sideOf(w)) this.send(w, { t: 'emote', side, id });
			return;
		}
		if (m.t === 'chat') {
			if (!s.lobby) return;
			const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
			if (!text) return;
			const now = Date.now(), att = ws.deserializeAttachment() as any;
			if (now - (att?.chatAt || 0) < CHAT_GAP) { this.send(ws, { t: 'chat', side: '', name: '', text: '채팅은 2초에 한 줄씩 보낼 수 있어요', at: now }); return; }
			ws.serializeAttachment({ ...att, chatAt: now });
			const msg = { side, name: s.players[side]!.name, text, at: now };
			this.pushChat(msg);
			if (now - this.chatSavedAt >= CHAT_SAVE_GAP) { this.chatSavedAt = now; await this.save(); }
			for (const w of this.ctx.getWebSockets()) this.send(w, { t: 'chat', ...msg });
			return;
		}
		const resetBattle = () => this.resetBattle();
		// 배틀 결과 화면에서 바로 나감: 아무도 'again' 을 안 눌렀어도 대기실로 돌린 뒤 나가기 처리 (안 그러면 1분 동안 자리가 안 빔)
		if (m.t === 'leave' && s.lobby && s.seed && s.ended && !s.closed) resetBattle();
		if (s.lobby && !s.seed) {   // 로비 방 대기 중: 파티·규칙·준비·나가기
			const p = s.players[side]!;
			const picking = this.full() && this.allReady();   // 둘 다 준비 → 고르는 중에는 파티·규칙을 바꾸지 않음
			if ((m.t === 'team' || m.t === 'rules') && picking) return err('참가 포켓몬을 고르는 중이에요');
			if (m.t === 'team') {
				const team = Array.isArray(m.team) ? m.team.slice(0, 6) : [];
				if (!team.length) return err('팀이 비어 있어요');
				p.team = team; p.ready = false; p.picked = undefined;
				await this.save(); this.broadcastRoom(); return;
			}
			if (m.t === 'rules') {
				if (side !== 'p1') return err('방장만 규칙을 바꿀 수 있어요');
				if (m.ruleId) s.ruleId = String(m.ruleId).slice(0, 80);
				s.doubles = !!m.doubles; s.pick = [3, 4, 6].includes(m.pick) ? m.pick : 6;
				for (const sd of this.sides()) if (s.players[sd]) { s.players[sd]!.ready = false; s.players[sd]!.picked = undefined; }
				this.pushChat({ side: '', name: '', text: '방장이 규칙을 바꿨어요', at: Date.now() });
				await this.save(); this.broadcastRoom(); this.sendChatTail(); return;
			}
			if (m.t === 'ready') {
				if (m.on && !p.team?.length) return err('먼저 파티를 골라 주세요');
				p.ready = !!m.on;
				await this.save(); this.broadcastRoom();
				if (this.full() && this.allReady()) this.sendPreviews();
				return;
			}
			if (m.t === 'leave') {
				if (side === 'p1' && this.handOver(`방장 ${p.name} 님이 나갔어요.`)) { /* 남은 사람이 방장이 됨 */ }
				else if (side === 'p1') {   // 혼자 있던 방장이 나가면 방을 닫음
					s.closed = true; s.ended = true; await this.save();
					for (const w of this.ctx.getWebSockets()) if (w !== ws) this.send(w, { t: 'error', msg: '방장이 나가서 방이 닫혔어요' });
					await this.notifyLobby();
				} else this.dropPlayer(side, `${p.name} 님이 나갔어요`);
				await this.save();
				return;
			}
		}
		if (m.t === 'again') {   // 배틀이 끝난 로비 방: 다시 대기실로
			if (!s.lobby || s.closed) return;
			// 이미 대기실로 돌아가 있으면(상대가 먼저 돌아갔거나 나감) 지금 방 상태만 다시 보냄 — 결과 화면에 있는 동안 온 방 정보를 앱이 놓쳤을 수 있음
			if (!s.ended) { if (!s.seed) this.send(ws, this.roomInfo(side)); return; }
			resetBattle();
			await this.save(); await this.schedule(); this.broadcastRoom();
			return;
		}
		if (m.t === 'leave') {   // 배틀 전에 나감
			if (s.seed || s.ended) return;
			s.ended = true; await this.save();
			for (const w of this.ctx.getWebSockets()) if (w !== ws) this.send(w, { t: 'error', msg: `${s.players[side]?.name || '상대'} 님이 나가서 대전이 취소됐어요` });
			return;
		}
		if (m.t === 'choose') {
			if (!s.seed) return err('아직 상대가 없어요');
			if (s.ended) return err('끝난 배틀이에요');
			const choice = String(m.choice || '').slice(0, 200);
			if (!choice) return;
			if (choice === 'tod' || choice === 'forfeit disconnect') return;   // 서버만 넣음
			// 고르는 데 쓴 시간(앱이 잰 값, 연출 시간 제외)을 내 시간에서 뺌
			const sp = s.spent || (s.spent = {});
			sp[side] = (sp[side] || 0) + Math.max(0, Math.min(TURN + 5000, Number(m.ms) || 0));
			this.relay(side, choice.startsWith('forfeit') ? (choice === 'forfeit timeout' ? choice : 'forfeit') : choice);
			if (!s.ended && (sp[side] || 0) >= OWN) this.relay(side, 'forfeit timeout');   // 내 시간 0
			await this.save();
			return;
		}
		// 배틀이 끝났다는 알림. 이미 대기실로 돌아간 뒤(상대가 먼저 'again')에 늦게 오면 무시 — 안 그러면 대기 중인 방이 '끝난' 상태로 굳어 다음 사람의 고르기가 모두 무시됨
		if (m.t === 'ended') { if (!s.seed || s.ended) return; s.ended = true; await this.save(); void this.notifyLobby(); return; }
		if (m.t === 'ping') this.send(ws, { t: 'pong' });
		// 배틀 중인 앱이 20초마다: 상대가 잠들었는지(소식 없음) 확인
		if (m.t === 'check') { if (this.markStale(Date.now())) { await this.save(); await this.schedule(); } return; }
	}
	async webSocketClose(ws: WebSocket) { try { ws.close(); } catch {} await this.gone(ws); }
	async webSocketError(ws: WebSocket) { await this.gone(ws); }
	/** 한쪽 연결이 모두 끊기면 GRACE 동안 기다림 (돌아오지 않으면 alarm 에서 기권 처리) */
	private async gone(ws: WebSocket) {
		const s = await this.load(), side = this.sideOf(ws);
		const watch = s.lobby ? !s.closed && !!s.players[side!] : !s.ended && this.full();   // 로비 방은 대기실·배틀 뒤에도 (방장이 떠나면 방을 닫으려고)
		if (side && watch && !s.away?.[side] && !this.sockets(side).some(w => w !== ws && w.readyState === 1)) {
			s.away = { ...(s.away || {}), [side]: Date.now() + GRACE };
			await this.save(); await this.schedule();
		}
		this.broadcastRoom();
	}
}

/** 랜덤 대전 매칭 + 로비 방 목록 */
export class Lobby extends DurableObject<Env> {
	private rooms: Map<string, RoomCard> | null = null;
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// 로비 목록을 보는 앱의 25초 ping 은 깨우지 않고 자동 응답 (보는 사람이 많아도 요청이 거의 안 듦)
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
	}
	private async loadRooms() {
		if (!this.rooms) this.rooms = new Map(Object.entries((await this.ctx.storage.get<{ [code: string]: RoomCard }>('rooms')) || {}));
		const now = Date.now();
		for (const [k, v] of this.rooms) if (now - v.at > ROOM_TTL) this.rooms.delete(k);
		return this.rooms;
	}
	private listMsg() { return JSON.stringify({ t: 'rooms', list: [...this.rooms!.values()].sort((a, b) => b.at - a.at).slice(0, 100) }); }
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		if (url.pathname === '/update' && req.method === 'POST') {   // 방이 알려 옴
			const { code, card } = await req.json() as { code: string; card: RoomCard | null };
			const rooms = await this.loadRooms();
			const old = rooms.get(code);
			if (card ? old && JSON.stringify(old) === JSON.stringify(card) : !old) return new Response('same');   // 바뀐 게 없으면 저장·알림 안 함
			if (card) rooms.set(code, card); else rooms.delete(code);
			await this.ctx.storage.put('rooms', Object.fromEntries(rooms));
			const msg = this.listMsg();
			for (const w of this.ctx.getWebSockets()) if ((w.deserializeAttachment() as any)?.watch) try { w.send(msg); } catch {}
			return new Response('ok');
		}
		const pair = new WebSocketPair();
		this.ctx.acceptWebSocket(pair[1]);
		return new Response(null, { status: 101, webSocket: pair[0] });
	}
	async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
		let m: any;
		try { m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
		if (m.t === 'list') { await this.loadRooms(); ws.serializeAttachment({ watch: true }); ws.send(this.listMsg()); return; }
		if (m.t === 'ping') { try { ws.send('{"t":"pong"}'); } catch {} return; }
		if (m.t !== 'queue') return;
		const me = { doubles: !!m.doubles, pick: [3, 4, 6].includes(m.pick) ? m.pick : 6, version: String(m.version || ''), token: String(m.token || ''), at: Date.now() };
		const other = this.ctx.getWebSockets().find(w => {
			if (w === ws) return false;
			const a = w.deserializeAttachment() as any;
			return a && !a.watch && a.doubles === me.doubles && (a.pick || 6) === me.pick && a.version === me.version && a.token !== me.token;
		});
		if (!other) { ws.serializeAttachment(me); ws.send(JSON.stringify({ t: 'waiting' })); return; }
		const code = newCode();
		other.serializeAttachment(null);
		for (const w of [other, ws]) { try { w.send(JSON.stringify({ t: 'matched', code })); w.close(1000, 'matched'); } catch {} }
	}
	async webSocketClose(ws: WebSocket) { try { ws.close(); } catch {} }
}
