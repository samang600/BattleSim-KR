/** 아이폰·아이패드 사파리: 누르는 자리가 그림보다 아래로(위로) 어긋나는 문제 막기.
 *  사파리는 키보드가 닫히거나 주소창이 접히고 펴진 뒤, 화면에 그린 위치와 터치를 판정하는 위치가 서로 다른 스크롤 값을 쓰는 채로 남을 때가 있음
 *  (문서가 화면보다 살짝 길어 조금 밀린 상태에서 잘 생김). 그래서
 *   ① 그런 일이 생길 만한 때(입력 칸을 벗어남 · 화면 크기 변화 · 앱으로 돌아옴 · 화면 회전)마다 스크롤 위치를 다시 맞추고
 *   ② 배틀 화면처럼 스크롤이 없는 화면에서는 문서가 아예 밀리지 않게 고정(html.no-scroll)함.
 *  다른 기기에서는 아무것도 하지 않음 */
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const typing = () => { const ae = document.activeElement; return !!ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName); };
function resync() {
	if (typing()) return;   // 글자를 넣는 중(키보드가 떠 있음)에는 건드리지 않음
	const root = document.documentElement, vv = window.visualViewport;
	const max = Math.max(0, root.scrollHeight - window.innerHeight);
	if (root.classList.contains('no-scroll') || max <= 1) { if (window.scrollY !== 0 || (vv && vv.offsetTop > 0)) window.scrollTo(0, 0); return; }
	// 스크롤이 있는 화면: 범위를 벗어났으면 안으로, 아니면 같은 자리에 다시 놓아 판정 위치를 새로 잡게 함
	const y = Math.min(Math.max(0, window.scrollY), max);
	window.scrollTo(0, y > 0 ? y - 1 : 1);
	requestAnimationFrame(() => window.scrollTo(0, y));
}
let timer: any = null;
const soon = (ms = 120) => { clearTimeout(timer); timer = setTimeout(resync, ms); };
export function installIosFix() {
	if (!IOS) return;
	document.documentElement.classList.add('ios');
	document.addEventListener('focusout', () => soon(150), true);
	window.visualViewport?.addEventListener('resize', () => soon());
	window.addEventListener('orientationchange', () => soon(350));
	window.addEventListener('pageshow', () => soon());
	document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });
}
/** 스크롤 없는 화면(배틀)에 들어갈 때 켜고 나올 때 끔. 반환값 = 끄는 함수 */
export function lockPageScroll(): () => void {
	if (!IOS) return () => {};
	const root = document.documentElement;
	window.scrollTo(0, 0);
	root.classList.add('no-scroll');
	soon(50);
	return () => { root.classList.remove('no-scroll'); soon(50); };
}
