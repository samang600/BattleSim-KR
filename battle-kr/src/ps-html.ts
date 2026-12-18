/** 쇼다운 서버가 채팅 방에 보내는 꾸민 글(방 소개·공지·대회 배너 — `|raw|` `|html|` `|uhtml|`)을 화면에 그대로 보여 주기 위한 걸러내기.
 *  허용한 태그·속성·스타일만 남기고 나머지(스크립트·이벤트·폼·프레임·서버 명령 버튼)는 버림. 그림·링크는 https 만 */
const TAGS = new Set(['div', 'span', 'p', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'small', 'big', 'sub', 'sup', 'code', 'pre', 'center', 'font', 'a', 'img',
	'table', 'thead', 'tbody', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'details', 'summary', 'blockquote', 'marquee', 'username', 'time']);
/** 내용까지 통째로 버리는 것 */
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button', 'link', 'meta', 'video', 'audio', 'svg', 'math', 'template', 'youtube', 'twitch', 'psicon', 'formatselect', 'copytext']);
const CLASSES = new Set(['infobox', 'infobox-roomintro', 'infobox-limited', 'broadcast-blue', 'broadcast-red', 'broadcast-green', 'message-announce', 'notice', 'ladder', 'pad', 'readmore']);
const STYLE = /^(color|background|background-color|font-size|font-weight|font-style|text-align|text-decoration|border|border-(top|bottom|left|right|radius|color|width|style|collapse|spacing)|padding|padding-(top|bottom|left|right)|margin|margin-(top|bottom|left|right)|width|height|max-width|max-height|min-width|min-height|display|vertical-align|line-height|overflow|overflow-x|overflow-y|white-space|float|clear|image-rendering|letter-spacing|text-shadow|box-shadow|opacity)$/;
const url = (u: string) => { const s = u.trim().replace(/^\/\//, 'https://'); return /^https:\/\//i.test(s) ? s : s.startsWith('/') ? 'https://play.pokemonshowdown.com' + s : ''; };
function cleanStyle(v: string): string {
	return v.split(';').map(d => { const i = d.indexOf(':'); if (i < 0) return ''; const k = d.slice(0, i).trim().toLowerCase(), val = d.slice(i + 1).trim();
		if (!STYLE.test(k) || /expression|javascript|@import|behavior|\\/i.test(val)) return '';
		if (/url\s*\(/i.test(val) && !/^[^()]*url\(\s*['"]?(https:)?\/\/[^'")\s]+['"]?\s*\)[^()]*$/i.test(val)) return '';
		if (k === 'display' && !/^(block|inline|inline-block|none|table|table-cell|table-row|flex)$/.test(val)) return '';
		return `${k}:${val}`; }).filter(Boolean).join(';');
}
function walk(src: Node, out: HTMLElement, doc: Document, depth: number) {
	for (const n of Array.from(src.childNodes)) {
		if (n.nodeType === 3) { out.appendChild(doc.createTextNode(n.nodeValue || '')); continue; }
		if (n.nodeType !== 1 || depth > 40) continue;
		const el = n as HTMLElement, tag = el.tagName.toLowerCase();
		if (DROP.has(tag)) continue;
		if (!TAGS.has(tag)) { walk(el, out, doc, depth + 1); continue; }   // 모르는 태그: 껍데기만 벗기고 안의 글은 살림
		const e = doc.createElement(tag === 'username' || tag === 'font' || tag === 'center' || tag === 'marquee' || tag === 'big' ? (tag === 'center' ? 'div' : 'span') : tag);
		if (tag === 'center') e.style.textAlign = 'center';
		if (tag === 'username') e.className = 'psh-user';
		const st = cleanStyle(el.getAttribute('style') || ''); if (st) e.setAttribute('style', (e.getAttribute('style') ? e.getAttribute('style') + ';' : '') + st);
		const cls = (el.getAttribute('class') || '').split(/\s+/).filter(c => CLASSES.has(c)).map(c => 'psh-' + c).join(' '); if (cls) e.className = (e.className ? e.className + ' ' : '') + cls;
		if (tag === 'font') { const c = el.getAttribute('color'); if (c && /^[#\w]+$/.test(c)) e.style.color = c; }
		if (tag === 'a') { const h = url(el.getAttribute('href') || ''); if (h) { e.setAttribute('href', h); e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noopener noreferrer'); } }
		if (tag === 'img') {
			const s = url(el.getAttribute('src') || ''); if (!s) continue;
			e.setAttribute('src', s); e.setAttribute('loading', 'lazy'); e.setAttribute('alt', (el.getAttribute('alt') || '').slice(0, 80));
			for (const k of ['width', 'height']) { const v = el.getAttribute(k) || ''; if (/^\d{1,4}%?$/.test(v)) e.setAttribute(k, v); }
		}
		if (tag === 'td' || tag === 'th') for (const k of ['colspan', 'rowspan']) { const v = el.getAttribute(k) || ''; if (/^\d{1,2}$/.test(v)) e.setAttribute(k, v); }
		if (tag === 'details' && el.hasAttribute('open')) e.setAttribute('open', '');
		const title = el.getAttribute('title'); if (title) e.setAttribute('title', title.slice(0, 200));
		walk(el, e, doc, depth + 1);
		out.appendChild(e);
	}
}
/** 서버의 꾸민 글 → 걸러 낸 HTML 문자열 (보여 줄 것이 없으면 '') */
export function cleanHtml(html: string): string {
	try {
		const doc = new DOMParser().parseFromString('<body>' + html.slice(0, 60000) + '</body>', 'text/html');
		const out = doc.createElement('div');
		walk(doc.body, out, doc, 0);
		return out.textContent?.trim() || out.querySelector('img') ? out.innerHTML : '';
	} catch { return ''; }
}
