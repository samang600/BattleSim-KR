/** 쇼다운 서버 배틀 화면의 곁들이: 서버 타이머 표시 · 채팅 버튼/말풍선/창 (ui/battle.tsx 가 psRemote 세션일 때만 그림) */
import { h, Fragment } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import type { PSBattle, PSChatLine } from './ps-client';

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** 위쪽 띠: 타이머가 꺼져 있으면 누르면 켜짐. 켜져 있으면 이번 차례에 남은 내 시간, 상대는 서버가 알려 줬을 때만 */
export function PSClock({ b }: { b: PSBattle }) {
	const [, tick] = useState(0);
	useEffect(() => { const t = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(t); }, []);
	const t = b.psTimers();
	if (b.ended || b.spectate) return <span class="badge">{b.spectate ? '쇼다운 관전' : '쇼다운'}</span>;
	if (!t.on) return <button class="badge ps-timer off" onClick={e => { e.stopPropagation(); b.setTimer(true); }}>⏱ 타이머 켜기</button>;
	return <>
		<span class={'badge oclock' + (t.mine >= 0 && t.mine < 30000 && t.choosing ? ' low' : '')} title="이번 차례에 남은 내 시간">⏱ {t.mine >= 0 ? mmss(t.mine) : '–:––'}</span>
		{t.opp >= 0 && <span class="badge oturn low">상대 {Math.ceil(t.opp / 1000)}</span>}
	</>;
}

const QUICK = ['gl hf!', 'gg', 'nice!', 'wp', 'sorry, one sec'];
/** 채팅에 넣을 이모지 (쇼다운에는 스티커가 없고, 글자 이모지는 그대로 보임) */
export const EMOJI = '😀 😄 😂 🤣 😊 😉 😍 😎 🤔 😅 😭 😱 😡 🥺 😴 🙏 👍 👎 👏 🙌 💪 🤝 👋 ✌️ ❤️ 💔 🔥 ✨ ⭐ 💯 🎉 🏆 💀 👀 ⚡ 💧 🌿 ❄️ 🍀 🎲 ⏱ ❓ ❗ ⭕ ❌'.split(' ');
export const hhmm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** 이모지 고르기 줄: 누르면 입력 칸 끝에 붙음 */
export function EmojiBar({ onPick }: { onPick: (e: string) => void }) {
	return <div class="ps-emoji">{EMOJI.map(e => <button type="button" onClick={() => onPick(e)}>{e}</button>)}</div>;
}
/** 서버의 꾸민 글 상자 (ps-html.ts 가 걸러 낸 HTML). 링크는 앱 밖 브라우저로 */
export function RichBox({ html, cls = '' }: { html: string; cls?: string }) {
	const open = (e: Event) => { const a = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null; if (!a) return; e.preventDefault(); e.stopPropagation();
		const nat = (window as any).BattleSimNative; if (nat?.openUrl) nat.openUrl(a.href); else window.open(a.href, '_blank', 'noopener'); };
	return <div class={'psh ' + cls} onClick={open} dangerouslySetInnerHTML={{ __html: html }} />;
}
/** 채팅 한 줄 (시각 · 이름 · 글). 꾸민 글은 상자로 */
/** 닉네임마다 정해진 색(이름으로 계산해 늘 같음). 어두운 바탕에서 읽히는 밝기만 씀 — 쇼다운 사이트의 색과는 다름 */
const nameHue: { [id: string]: string } = {};
export function nameColor(who: string): string {
	const id = who.toLowerCase().replace(/[^a-z0-9\u3131-\uD79D]/g, '');
	if (nameHue[id]) return nameHue[id];
	let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
	h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h >>>= 0;
	// 색상은 전 범위, 파랑·보라 쪽은 어두워 보여 더 밝게
	const hue = h % 360, dark = hue >= 200 && hue <= 300, lig = (dark ? 72 : 60) + ((h >>> 9) % 3) * 5, sat = 60 + ((h >>> 13) % 4) * 10;
	return nameHue[id] = `hsl(${hue}, ${sat}%, ${lig}%)`;
}
export function ChatLine({ l }: { l: PSChatLine }) {
	if (l.html) return <RichBox html={l.html} />;
	if (l.ann) return <div class="psh psh-broadcast-blue"><b>{l.text}</b></div>;
	return l.sys ? <span class="sys"><time>{hhmm(l.at)}</time>{l.text}</span> : <span><time>{hhmm(l.at)}</time><b class={l.mine ? 'me' : ''} style={l.mine ? undefined : { color: nameColor(l.who.replace(/^[^A-Za-z0-9\u3131-\uD79D]/, '')) }}>{l.who}:</b> {l.text}</span>;
}
/** 배틀 채팅. dock = 넓은 화면의 배틀 기록 아래에 늘 펴 둔 칸 */
export function PSChat({ b, dock }: { b: PSBattle; dock?: boolean }) {
	const [open, setOpen] = useState(false), [, bump] = useState(0), [text, setText] = useState(''), [emo, setEmo] = useState(false);
	const [bubble, setBubble] = useState<PSChatLine | null>(null);
	const [hide, setHide] = useState(false);
	const openRef = useRef(false), hideRef = useRef(false), listRef = useRef<HTMLDivElement>(null);
	openRef.current = open || !!dock; hideRef.current = hide;
	useEffect(() => {
		b.onChat = l => {
			if (openRef.current) b.unread = 0;
			else if (!l.sys && !l.mine && !hideRef.current) { setBubble(l); setTimeout(() => setBubble(x => x === l ? null : x), 3500); }
			bump(x => x + 1);
		};
		return () => { b.onChat = null; };
	}, []);
	useEffect(() => { if (open || dock) { b.unread = 0; const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; } });
	const send = (t: string) => { if (!t.trim()) return; b.sendChat(t); setText(''); };
	const lines = hide ? b.chat.filter(l => l.sys || l.mine) : b.chat;
	const t = b.psTimers();
	const body = <>
		<div class="ps-chat-list" ref={listRef}>
			{!lines.length && <span class="sys">아직 대화가 없어요</span>}
			{lines.map(l => <ChatLine l={l} />)}
		</div>
		{!dock && <div class="ps-quick">{QUICK.map(q => <button class="btn small" onClick={() => send(q)}>{q}</button>)}</div>}
		{emo && <EmojiBar onPick={e => setText(x => (x + e).slice(0, 280))} />}
		<form class="ps-chat-in" onSubmit={e => { e.preventDefault(); send(text); }}>
			<button class={'btn ps-emo-btn' + (emo ? ' on' : '')} type="button" onClick={() => setEmo(x => !x)} aria-label="이모지">☺</button>
			<input value={text} maxLength={280} placeholder="메시지 입력" onInput={e => setText((e.target as HTMLInputElement).value)} />
			<button class="btn primary" type="submit">보내기</button>
		</form>
		<div class="ps-quick opts">
			<button class={'btn small' + (t.on ? ' on' : '')} onClick={() => { b.setTimer(!t.on); bump(x => x + 1); }}>⏱ 타이머 {t.on ? '끄기' : '켜기'}</button>
			<button class={'btn small' + (hide ? ' on' : '')} onClick={() => setHide(x => !x)}>{hide ? '상대 채팅 보이기' : '상대 채팅 숨기기'}</button>
		</div>
	</>;
	if (dock) return <div class="ps-dock" onClick={e => e.stopPropagation()}><div class="side-log-title">채팅</div>{body}</div>;
	return <>
		<button class="ps-chat-btn" onClick={e => { e.stopPropagation(); setOpen(true); setBubble(null); }} aria-label="채팅">
			<svg viewBox="0 0 14 12" width="28" height="24" shape-rendering="crispEdges"><path d="M1 0h12v1h1v7h-1v1H6v1H5v1H4v1H3V9H1V8H0V1h1z" fill="#10182a" /><path d="M1 1h12v7H5v1H4v1V8H1z" fill="#fff" /><path d="M3 4h2v1H3zM6 4h2v1H6zM9 4h2v1H9z" fill="#10182a" /></svg>
			{b.unread > 0 && !hide && <i>{b.unread > 9 ? '9+' : b.unread}</i>}
		</button>
		{bubble && !open && <div class="ps-bubble" onClick={e => { e.stopPropagation(); setOpen(true); setBubble(null); }}><small>{bubble.who}</small>{bubble.text.slice(0, 60)}</div>}
		{open && <div class="ps-sheet-bg" onClick={e => { e.stopPropagation(); setOpen(false); }}>
			<div class="ps-sheet" onClick={e => e.stopPropagation()}>
				<div class="ps-sheet-head"><b>채팅</b><button class="btn small" onClick={() => setOpen(false)}>닫기</button></div>
				{body}
			</div>
		</div>}
	</>;
}

/** 상대를 기다리는 동안: 보낸 선택을 거두고 다시 고르기 */
export function PSUndo({ b }: { b: PSBattle }) {
	const [, tick] = useState(0);
	useEffect(() => { const t = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(t); }, []);
	if (!b.canUndo) return null;
	return <button class="btn small ps-undo" onClick={e => { e.stopPropagation(); b.undo(); }}>선택 취소 · 다시 고르기</button>;
}
