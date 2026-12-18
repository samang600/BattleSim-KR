/** 쇼다운 모드의 채팅 탭(채널·귓속말)과 관전 탭 */
import { h, Fragment } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import { toast } from './ui/core';
import type { PSClient, PSFormat } from './ps-client';
import { load, save } from './store';
import { ChatLine, EmojiBar, RichBox, nameColor } from './ps-battle-ui';

/** 즐겨찾는 채팅 방 (저장 `ps-room-fav`) */
interface FavRoom { id: string; title: string }
const RANKS = '~&#@%*+^';
const rankOf = (n: string) => { const i = RANKS.indexOf(n[0]); return i < 0 ? 99 : i; };
const RANK_KO: { [c: string]: string } = { '~': '관리자', '&': '관리자', '#': '방장', '@': '모더레이터', '%': '드라이버', '*': '봇', '+': '보이스', '^': '죄수' };

export function ChatTab({ client, tall }: { client: PSClient; /** 넓은 화면의 오른쪽 칸: 세로를 가득 채움 */ tall?: boolean }) {
	const [, bump] = useState(0), [finding, setFinding] = useState(false), [q, setQ] = useState(''), [text, setText] = useState(''), [who, setWho] = useState('');
	const [fav, setFav] = useState<FavRoom[]>(load('ps-room-fav', []));
	const [panel, setPanel] = useState<'' | 'users' | 'notes'>(''), [emo, setEmo] = useState(false), [uq, setUq] = useState('');
	const listRef = useRef<HTMLDivElement>(null);
	const re = () => bump(x => x + 1);
	const room = client.rooms.get(client.chatSel) || null;
	useEffect(() => { if (!client.roomList.length) client.queryRooms(); }, []);
	useEffect(() => { if (room) { room.unread = 0; const el = listRef.current; if (el && !panel) el.scrollTop = el.scrollHeight; } });
	// 그림·링크가 든 소개/공지 상자는 대화 흐름에 넣지 않고 「공지」 칸에서만 보여 줌 (새로 온 개수는 탭에 표시)
	const flow = room ? room.lines.filter(l => !l.html) : [];
	if (room && panel === 'notes') (room as any).seenNotes = room.notes.length;
	const newNotes = room ? Math.max(0, room.notes.length - ((room as any).seenNotes || 0)) : 0;
	const pick = (id: string) => { client.chatSel = id; setFinding(false); setPanel(''); re(); };
	const isFav = (id: string) => fav.some(f => f.id === id);
	const togFav = (id: string, title: string) => { const n = isFav(id) ? fav.filter(f => f.id !== id) : [...fav, { id, title }]; setFav(n); save('ps-room-fav', n); };
	const enter = (id: string) => { if (client.rooms.has(id)) pick(id); else { client.join(id); setFinding(false); setPanel(''); } };
	const ql = q.trim().toLowerCase();
	const found = client.roomList.filter(r => !ql || r.title.toLowerCase().includes(ql) || r.desc.toLowerCase().includes(ql)).sort((a, b) => +isFav(b.id) - +isFav(a.id)).slice(0, 60);
	const users = room ? [...room.who.values()].sort((a, b) => rankOf(a) - rankOf(b) || a.replace(/^\W/, '').localeCompare(b.replace(/^\W/, ''))) : [];
	const ul = uq.trim().toLowerCase();
	return <div class={'ps-chat' + (tall ? ' tall' : '')}>
		<div class="ps-chips">
			{[...client.rooms.values()].map(r => <button class={'ps-chip' + (r.id === client.chatSel && !finding ? ' on' : '')} onClick={() => pick(r.id)}>{r.pm ? '@ ' : isFav(r.id) ? '★ ' : ''}{r.title}{r.unread > 0 && r.id !== client.chatSel && <i>{r.unread > 99 ? '99+' : r.unread}</i>}</button>)}
			{fav.filter(f => !client.rooms.has(f.id)).map(f => <button class="ps-chip fav" onClick={() => enter(f.id)}>★ {f.title}</button>)}
			<button class={'ps-chip add' + (finding ? ' on' : '')} onClick={() => { setFinding(x => !x); client.queryRooms(); }}>+ 방 찾기</button>
		</div>
		{finding || !room ? <>
			<input class="search ps-search" value={q} placeholder="방 검색 (Lobby, 한국어…)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
			{!client.roomList.length && <p class="muted ps-empty">방 목록을 받는 중…</p>}
			<div class="ps-find">{found.map(r => <div class="ps-row slim"><button class="ps-row-main" onClick={() => enter(r.id)}>
				<b>{r.title}</b><small>{r.desc.slice(0, 80)}</small><i class="ps-tag">{r.users}명</i>
			</button><button class={'ps-star' + (isFav(r.id) ? ' on' : '')} onClick={() => togFav(r.id, r.title)} aria-label="즐겨찾기">★</button></div>)}</div>
			<form class="ps-chat-in ps-pm-form" onSubmit={e => { e.preventDefault(); if (!who.trim()) { toast('상대의 쇼다운 이름을 적어 주세요'); return; } client.openPM(who); setWho(''); setFinding(false); }}>
				<input value={who} maxLength={18} placeholder="귓속말할 상대의 이름" onInput={e => setWho((e.target as HTMLInputElement).value)} />
				<button class="btn small" type="submit">귓속말</button>
			</form>
		</> : <>
			<div class="ps-room-head">
				{room.pm ? <span class="grow"><b>{room.title} 님과의 귓속말</b></span> : <div class="seg ps-room-seg">
					<button class={!panel ? 'on' : ''} onClick={() => setPanel('')}>대화</button>
					<button class={panel === 'users' ? 'on' : ''} onClick={() => setPanel('users')}>접속자 {room.users}</button>
					<button class={panel === 'notes' ? 'on' : ''} onClick={() => setPanel('notes')}>공지{room.notes.length ? ' ' + room.notes.length : ''}{newNotes > 0 && <i>{newNotes}</i>}</button>
				</div>}
				{!room.pm && <button class={'ps-star' + (isFav(room.id) ? ' on' : '')} onClick={() => togFav(room.id, room.title)} aria-label="즐겨찾기">★</button>}
				<button class="btn small" onClick={() => client.leaveRoom(room.id)}>{room.pm ? '닫기' : '나가기'}</button></div>
			{panel === 'users' && !room.pm && <input class="search ps-search" value={uq} placeholder="이름 찾기" onInput={e => setUq((e.target as HTMLInputElement).value)} />}
			{panel === 'users' && !room.pm ? <div class="ps-chat-list room users">
				{!users.length && <span class="sys">명단을 받지 못했어요 (큰 방은 서버가 명단을 보내지 않기도 해요)</span>}
				{users.filter(u => !ul || u.toLowerCase().includes(ul)).slice(0, 300).map(u => { const rk = RANKS.includes(u[0]) ? u[0] : ''; const nm = rk || u[0] === ' ' ? u.slice(1) : u;
					return <button class="ps-user" onClick={() => { client.openPM(nm); setPanel(''); }}>{rk && <i title={RANK_KO[rk]}>{rk}</i>}<b style={{ color: nameColor(nm) }}>{nm}</b>{rk && <small>{RANK_KO[rk]}</small>}</button>; })}
				{users.length > 300 && !ul && <span class="sys">… 외 {users.length - 300}명 (이름으로 찾아 보세요)</span>}
				<span class="sys">이름을 누르면 귓속말을 엽니다</span>
			</div> : panel === 'notes' && !room.pm ? <div class="ps-chat-list room">
				{!room.notes.length && <span class="sys">이 방에 들어온 뒤 받은 소개·공지가 없어요</span>}
				{room.notes.map(n => n.html ? <RichBox html={n.html} /> : <div class="psh psh-broadcast-blue"><b>{n.text}</b></div>)}
				<span class="sys">방에 들어갈 때 서버가 보낸 소개 글과 그 뒤의 공지를 모아 둔 곳이에요 (서버 명령 버튼·동영상은 빠짐)</span>
			</div> : <div class="ps-chat-list room" ref={listRef}>
				{!flow.length && <span class="sys">{room.pm ? '아직 주고받은 말이 없어요' : '새 대화를 기다리는 중…'}</span>}
				{flow.map(l => <ChatLine l={l} />)}
			</div>}
			{emo && <EmojiBar onPick={e => setText(x => (x + e).slice(0, 280))} />}
			<form class="ps-chat-in" onSubmit={e => { e.preventDefault(); if (text.trim()) { client.say(room.id, text); setText(''); setPanel(''); } }}>
				<button class={'btn ps-emo-btn' + (emo ? ' on' : '')} type="button" onClick={() => setEmo(x => !x)} aria-label="이모지">☺</button>
				<input value={text} maxLength={280} placeholder="메시지 입력" onInput={e => setText((e.target as HTMLInputElement).value)} />
				<button class="btn primary" type="submit">보내기</button>
			</form>
		</>}
	</div>;
}

export function WatchTab({ client, fmt, fmtName }: { client: PSClient; fmt: PSFormat | undefined; fmtName: string }) {
	useEffect(() => { if (fmt) client.queryBattles(fmt.id); }, [fmt?.id]);
	const list = client.battleList;
	return <>
		<div class="ps-watch-head"><span class="grow"><b>{fmtName}</b><small>{list ? `진행 중 ${list.length}개` : ''}</small></span><button class="btn small" disabled={!fmt} onClick={() => fmt && client.queryBattles(fmt.id)}>새로고침</button></div>
		{!list ? <p class="muted ps-empty">목록을 받는 중…</p> : !list.length ? <p class="muted ps-empty">지금 볼 수 있는 배틀이 없어요 · 형식은 대전 탭에서 바꿔요</p>
			: <div class="ps-find">{list.slice(0, 50).map(b => <div class="ps-row slim"><button class="ps-row-main" onClick={() => client.watch(b.id)}>
				<b>{b.p1} <span class="muted">vs</span> {b.p2}</b>{b.elo ? <i class="ps-tag r">{b.elo}+</i> : null}
			</button></div>)}</div>}
	</>;
}
