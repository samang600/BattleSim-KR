/** 쇼다운 모드의 채팅 탭(채널·귓속말)과 관전 탭 */
import { h, Fragment } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import { toast } from './ui/core';
import type { PSClient, PSFormat } from './ps-client';

export function ChatTab({ client }: { client: PSClient }) {
	const [, bump] = useState(0), [finding, setFinding] = useState(false), [q, setQ] = useState(''), [text, setText] = useState(''), [who, setWho] = useState('');
	const listRef = useRef<HTMLDivElement>(null);
	const re = () => bump(x => x + 1);
	const room = client.rooms.get(client.chatSel) || null;
	useEffect(() => { if (!client.roomList.length) client.queryRooms(); }, []);
	useEffect(() => { if (room) { room.unread = 0; const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; } });
	const pick = (id: string) => { client.chatSel = id; setFinding(false); re(); };
	const ql = q.trim().toLowerCase();
	const found = client.roomList.filter(r => !ql || r.title.toLowerCase().includes(ql) || r.desc.toLowerCase().includes(ql)).slice(0, 60);
	return <>
		<div class="ps-chips">
			{[...client.rooms.values()].map(r => <button class={'ps-chip' + (r.id === client.chatSel && !finding ? ' on' : '')} onClick={() => pick(r.id)}>{r.pm ? '@ ' : ''}{r.title}{r.unread > 0 && r.id !== client.chatSel && <i>{r.unread > 99 ? '99+' : r.unread}</i>}</button>)}
			<button class={'ps-chip add' + (finding ? ' on' : '')} onClick={() => { setFinding(x => !x); client.queryRooms(); }}>+ 방 찾기</button>
		</div>
		{finding || !room ? <>
			<input class="search ps-search" value={q} placeholder="방 검색 (Lobby, 한국어…)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
			{!client.roomList.length && <p class="muted ps-empty">방 목록을 받는 중…</p>}
			{found.map(r => <div class="ps-row"><button class="ps-row-main" onClick={() => { if (client.rooms.has(r.id)) pick(r.id); else { client.join(r.id); setFinding(false); } }}>
				<b>{r.title} <i class="ps-tag">{r.users}명</i></b><small>{r.desc.slice(0, 80)}</small>
			</button></div>)}
			<form class="ps-box ps-chat-in" onSubmit={e => { e.preventDefault(); if (!who.trim()) { toast('상대의 쇼다운 이름을 적어 주세요'); return; } client.openPM(who); setWho(''); setFinding(false); }}>
				<input value={who} maxLength={18} placeholder="귓속말할 상대의 이름" onInput={e => setWho((e.target as HTMLInputElement).value)} />
				<button class="btn small" type="submit">귓속말</button>
			</form>
		</> : <>
			<div class="ps-room-head"><span class="grow"><b>{room.pm ? `${room.title} 님과의 귓속말` : room.title}</b>{!room.pm && <small>{room.users}명</small>}</span><button class="btn small" onClick={() => client.leaveRoom(room.id)}>{room.pm ? '닫기' : '나가기'}</button></div>
			<div class="ps-chat-list room" ref={listRef}>
				{!room.lines.length && <span class="sys">{room.pm ? '아직 주고받은 말이 없어요' : '새 대화를 기다리는 중…'}</span>}
				{room.lines.map(l => <span><b class={l.mine ? 'me' : ''}>{l.who}:</b> {l.text}</span>)}
			</div>
			<form class="ps-chat-in" onSubmit={e => { e.preventDefault(); if (text.trim()) { client.say(room.id, text); setText(''); } }}>
				<input value={text} maxLength={280} placeholder="메시지 입력" onInput={e => setText((e.target as HTMLInputElement).value)} />
				<button class="btn primary" type="submit">보내기</button>
			</form>
			<p class="muted small">쇼다운의 공개 채팅입니다. 방마다 쓰는 언어와 규칙이 있어요.</p>
		</>}
	</>;
}

export function WatchTab({ client, fmt, fmtName }: { client: PSClient; fmt: PSFormat | undefined; fmtName: string }) {
	useEffect(() => { if (fmt) client.queryBattles(fmt.id); }, [fmt?.id]);
	const list = client.battleList;
	return <>
		<div class="ps-fmt-box"><span class="grow"><b>{fmtName}</b><small>지금 진행 중인 배틀 · 형식은 대전 탭에서 바꿔요</small></span><button class="btn small" disabled={!fmt} onClick={() => fmt && client.queryBattles(fmt.id)}>새로고침</button></div>
		{!list ? <p class="muted ps-empty">목록을 받는 중…</p> : !list.length ? <p class="muted ps-empty">지금 볼 수 있는 배틀이 없어요</p>
			: list.slice(0, 50).map(b => <div class="ps-row"><button class="ps-row-main" onClick={() => client.watch(b.id)}>
				<b>{b.p1} <span class="muted">vs</span> {b.p2}</b><small>{b.elo ? `레이팅 ${b.elo}+` : '레이팅 없음'}</small>
			</button></div>)}
	</>;
}
