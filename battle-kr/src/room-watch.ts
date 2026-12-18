/** 온라인 로비의 방 목록을 메뉴에서도 지켜봄 (개발자 빌드에서 시험 중): 아케이드 메뉴의 「온라인 대전」 칸에 방 개수 · 새 방이 열리면 화면 위/아래에 알림 띠.
 *  서버의 `/lobby` 웹소켓(방이 바뀔 때마다 목록 전체를 보냄)을 그대로 씀 — 서버는 고치지 않음. 앱이 켜져 있는 동안에만 알림 */
import { useState, useEffect } from 'preact/hooks';
import { watchLobby, type RoomCard } from './online';
import { loadSettings } from './store';

declare const __DEV_BUILD__: boolean;
export const ROOM_WATCH_ON = typeof __DEV_BUILD__ !== 'undefined' && __DEV_BUILD__;
let rooms: RoomCard[] | null = null, stop: (() => void) | null = null, seen: Set<string> | null = null;
const subs = new Set<() => void>();
const wanted = () => ROOM_WATCH_ON && (subs.size > 0 || !!loadSettings().roomNotify);

let hideT: any = 0;
/** 알림 띠 (위 또는 아래). 누르면 사라짐 */
export function roomBanner(text: string, where: 'top' | 'bottom') {
	let el = document.getElementById('room-note');
	if (!el) { el = document.createElement('div'); el.id = 'room-note'; el.onclick = () => { el!.className = ''; }; document.body.appendChild(el); }
	el.textContent = text; el.className = 'show ' + where;
	clearTimeout(hideT); hideT = setTimeout(() => { el!.className = ''; }, 6000);
}
function onRooms(list: RoomCard[]) {
	const where = loadSettings().roomNotify, me = loadSettings().playerName || '플레이어';
	if (seen && where) {
		const fresh = list.filter(c => !seen!.has(c.code) && c.status === 'waiting' && c.host !== me);
		if (fresh.length) { const c = fresh[fresh.length - 1]; roomBanner(`새 방이 열렸어요 — ${c.title} (${c.host})${fresh.length > 1 ? ` 외 ${fresh.length - 1}개` : ''}`, where); }
	}
	seen = new Set(list.map(c => c.code));
	rooms = list; subs.forEach(f => f());
}
/** 설정이 바뀌었거나 보는 화면이 생기고 없어질 때: 필요하면 연결하고 아니면 끊음 */
export function syncRoomWatch() {
	if (wanted() && !stop) stop = watchLobby(onRooms, ok => { if (!ok) { rooms = null; subs.forEach(f => f()); } });
	else if (!wanted() && stop) { stop(); stop = null; rooms = null; seen = null; }
}
/** 지금 열린 방 수 (모르면 null) */
export function useRoomCount(): number | null {
	const [, bump] = useState(0);
	useEffect(() => { if (!ROOM_WATCH_ON) return; const f = () => bump(x => x + 1); subs.add(f); syncRoomWatch(); return () => { subs.delete(f); setTimeout(syncRoomWatch, 500); }; }, []);
	return rooms ? rooms.length : null;
}
