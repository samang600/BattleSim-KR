/** 쇼다운 모드(개발자 빌드에서 시험 중): 타이틀에서 들어가는 독립 모드 — 로그인 → 형식 고르기 → 상대 찾기 → 배틀(타이머·채팅은 ps-battle-ui.tsx) */
import { TeamList, TeamEditor } from './ui/teambuilder';
import { randomTeam } from './sets';
import { h, Fragment } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { ask, Screen, toast, Modal, MiniSprite, confirmBox } from './ui/core';
import { BattleView, type BattleSetup, type BattleResult } from './ui/battle';
import { PSClient, PSBattle, teamBlock, type PSFormat } from './ps-client';
import { playerSprite, BgmRow } from './modes';
import { useWide } from './ui/online-pick';
import { Guide } from './ps-guide';
import { Profile, myAvatar } from './ps-profile';
import { load, save, loadTeams, upsertTeam, newId, type SavedTeam } from './store';
import { speciesKo } from './data';
import { ChatTab, WatchTab } from './ps-social';
import { SPRITE_URL, trainerImgError } from './trainer-lines';

const PS_SITE = 'https://play.pokemonshowdown.com/';
const openSite = () => { const nat = (window as any).BattleSimNative; if (nat?.openUrl) nat.openUrl(PS_SITE); else window.open(PS_SITE, '_blank', 'noopener'); };
/** 자주 쓰는 형식의 한국어 설명 (이름은 서버가 주는 영어 원문 그대로) */
const FMT_KO: [RegExp, string][] = [
	[/unratedrandombattle$/, '랜덤배틀 연습 · 레이팅 없음'], [/randomdoublesbattle$/, '랜덤 더블배틀 · 무작위 6마리'], [/randombattle$/, '랜덤배틀 · 무작위 6마리'],
	[/randombattle/, '랜덤배틀 변형'], [/battlefactory$/, '배틀팩토리 · 주어진 세트로'], [/hackmonscup$/, '무작위 포켓몬·기술·특성'], [/challengecup/, '챌린지컵 · 완전 무작위'],
	[/nationaldex/, '전국도감 · 메가진화·Z기술'], [/vgc/, '공식 더블 룰 · 6마리 중 4마리'], [/doublesou$/, '더블 표준 6대6'], [/ubers/, '전설 허용'], [/monotype/, '한 타입으로만'],
	[/anythinggoes/, '제한 거의 없음'], [/ou$/, '표준 싱글 6대6'], [/uu$/, 'OU 아래 등급'], [/ru$/, 'UU 아래 등급'], [/nu$/, 'RU 아래 등급'], [/pu$/, 'NU 아래 등급'], [/lc$/, '리틀컵 · 레벨 5 미진화'],
	[/1v1$/, '1대1'], [/bss|battlestadium/, '배틀스타디움 룰'],
];
const fmtKo = (f: PSFormat) => FMT_KO.find(([re]) => re.test(f.id))?.[1] || '';
const fmtShort = (f: PSFormat) => f.name.replace(/^\[Gen (\d+)( [^\]]+)?\] /, '[$1세대$2] ');

type Act = { back: true } | { battle: PSBattle };
/** 즐겨찾는 형식 (저장 `ps-fav`). 포켓몬 챔피언스 공식 대전 규칙(지금 레귤레이션의 더블·싱글)은 처음부터 들어 있음 — 예전에 저장한 목록에도 한 번 더해 줌(`ps-fav-ch`) */
const FAV_DEFAULT = ['gen9championsvgc2026regmd', 'gen9championsbssregmd', 'gen9randombattle'];
function loadFav(): string[] {
	let fav = load<string[] | null>('ps-fav', null);
	if (!fav) return FAV_DEFAULT;
	if (!load('ps-fav-ch', 0)) { fav = [...FAV_DEFAULT.slice(0, 2).filter(x => !fav!.includes(x)), ...fav]; save('ps-fav', fav); save('ps-fav-ch', 1); }
	return fav;
}

/** 기억해 둔 비밀번호: 이 기기의 브라우저 저장소에만 둠. 앱 저장 칸(`pkbkr:`) 밖의 키라 백업 파일·클라우드 백업에는 들어가지 않음 */
const PASS_KEY = 'pkbkr-ps-pass';
const passGet = (): string => { try { return localStorage.getItem(PASS_KEY) || ''; } catch { return ''; } };
const passSet = (v: string) => { try { if (v) localStorage.setItem(PASS_KEY, v); else localStorage.removeItem(PASS_KEY); } catch {} };

function Login({ client, tick }: { client: PSClient; tick: number }) {
	void tick;
	const [name, setName] = useState<string>(load('ps-name', ''));
	const [keep, setKeep] = useState<boolean>(!!passGet());
	const [pass, setPass] = useState(passGet());
	const [busy, setBusy] = useState(false);
	const st = client.state;
	const login = async () => {
		const n = name.trim();
		if (!n) { toast('이름을 적어 주세요'); return; }
		setBusy(true);
		try { await client.login(n, pass); save('ps-name', n); passSet(keep ? pass : ''); if (!keep) setPass(''); }
		catch (e: any) { toast(String(e?.message || e)); }
		setBusy(false);
	};
	return <>
		<p class="hint">Pokémon Showdown 서버에 접속해 전 세계 유저와 대전합니다. 배틀 계산은 쇼다운 서버가 하고, 이 앱은 화면을 그려요.</p>
		<form class="ps-box col" onSubmit={e => { e.preventDefault(); void login(); }}>
			<label>쇼다운 이름 <input value={name} maxLength={18} onInput={e => setName((e.target as HTMLInputElement).value)} placeholder="이름" autocomplete="username" /></label>
			<label>비밀번호 <input type="password" value={pass} onInput={e => setPass((e.target as HTMLInputElement).value)} placeholder="등록 안 한 이름이면 비워 둠" autocomplete="current-password" /></label>
			<button type="button" class={'ps-keep' + (keep ? ' on' : '')} role="switch" aria-checked={keep} onClick={() => { const v = !keep; setKeep(v); if (!v) passSet(''); }}><i />비밀번호 기억하기</button>
			<button class="btn primary ps-wide" type="submit" disabled={busy || st !== 'on'}>{busy ? '확인하는 중…' : st === 'on' ? '들어가기' : '서버에 연결하는 중…'}</button>
			<small class="muted">비밀번호는 로그인 확인에만 쓰이고 서버에 저장되지 않아요. 「기억하기」를 켜면 이 기기에만 저장되고(백업에는 들어가지 않음), 끄면 바로 지워져요. 함께 쓰는 기기에서는 켜지 마세요. 등록하지 않은 이름은 비밀번호 없이 쓸 수 있지만 레이팅이 남지 않을 수 있어요.</small>
		</form>
		<div class="ps-box col">
			<span><b>계정이 없나요?</b></span>
			<small class="muted">회원가입은 쇼다운 공식 사이트에서 합니다. 사이트 오른쪽 위 「Choose name」으로 이름을 정한 뒤 이름을 눌러 「Register」를 고르면 돼요.</small>
			<button class="btn ps-wide" type="button" onClick={openSite}>쇼다운 사이트 열기 (회원가입)</button>
		</div>
	</>;
}

function FormatPicker({ client, cur, onPick, onBack }: { client: PSClient; cur: string; onPick: (id: string) => void; onBack: () => void }) {
	const [q, setQ] = useState(''), [only, setOnly] = useState<'all' | 'fav' | 'noteam'>('all'), [fav, setFav] = useState<string[]>(loadFav());
	const tog = (id: string) => { const n = fav.includes(id) ? fav.filter(x => x !== id) : [...fav, id]; setFav(n); save('ps-fav', n); save('ps-fav-ch', 1); };
	const ql = q.trim().toLowerCase();
	const list = client.formats.filter(f => (f.search || f.challenge) && (!ql || f.name.toLowerCase().includes(ql) || fmtKo(f).includes(ql)) && (only === 'all' || (only === 'fav' ? fav.includes(f.id) : !f.team)));
	const groups: [string, PSFormat[]][] = [];
	for (const f of list) { const g = groups.find(x => x[0] === f.section); if (g) g[1].push(f); else groups.push([f.section, [f]]); }
	return <Screen top title="형식 고르기" onBack={onBack} cls="wide-scr ps-scr">
		<input class="search ps-search" value={q} placeholder="형식 검색 (OU, VGC, random…)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
		<div class="seg ps-filter">{([['all', '전체'], ['fav', '★ 즐겨찾기'], ['noteam', '팀 없이']] as const).map(([k, l]) => <button class={only === k ? 'on' : ''} onClick={() => setOnly(k)}>{l}</button>)}</div>
		{!groups.length && <p class="muted ps-empty">해당하는 형식이 없어요</p>}
		{groups.map(([g, fs]) => <section>
			<h3 class="sec">{g} <small class="muted">{fs.length}</small></h3>
			{fs.map(f => <div class={'ps-row' + (f.id === cur ? ' on' : '')}>
				<button class="ps-row-main" onClick={() => onPick(f.id)}>
					<b>{fmtShort(f)}{f.team && <i class="ps-tag t">내 팀</i>}{!f.search && <i class="ps-tag">도전 전용</i>}</b>
					<small>{fmtKo(f) || (f.doubles ? '더블' : '싱글')}</small>
				</button>
				<button class={'ps-star' + (fav.includes(f.id) ? ' on' : '')} onClick={() => tog(f.id)} aria-label="즐겨찾기">★</button>
			</div>)}
		</section>)}
		<p class="muted small">형식 목록은 쇼다운 서버가 알려 주는 것을 그대로 보여 줍니다 ({client.formats.filter(f => f.search || f.challenge).length}개).</p>
	</Screen>;
}

const usable = () => loadTeams().filter(t => !teamBlock(t));
function TeamPicker({ cur, title, onPick, onBack }: { cur: string; title: string; onPick: (t: SavedTeam) => void; onBack: () => void }) {
	/** 딸린 화면: 팀 하나 편집 · 팀 편집 전체(불러오기·순서·삭제) */
	const [edit, setEdit] = useState<SavedTeam | null>(null), [manage, setManage] = useState(false);
	if (edit) return <TeamEditor team={edit} onBack={() => setEdit(null)} />;
	if (manage) return <TeamList onBack={() => setManage(false)} onEdit={t => setEdit(t)} />;
	const teams = loadTeams();
	const create = (random: boolean) => {
		const t: SavedTeam = { id: newId(), name: `팀 ${teams.length + 1}`, gen: 9 as any, sets: random ? randomTeam({ gen: 9 as any, size: 6, minBst: 470 }) : [], updated: Date.now() };
		upsertTeam(t); setEdit(t);
	};
	return <Screen top title={title} onBack={onBack} cls="wide-scr ps-scr">
		<div class="ps-team-new">
			<button class="btn primary" onClick={() => create(false)}>+ 새 팀</button>
			<button class="btn" onClick={() => create(true)}>추천 팀</button>
			<button class="btn" onClick={() => setManage(true)}>팀 관리</button>
		</div>
		<p class="hint">팀을 누르면 고르고, 「편집」으로 바로 고칠 수 있어요. 형식의 규칙에 맞는지는 쇼다운 서버가 확인해 까닭을 알려 줍니다.</p>
		{!teams.length && <p class="muted ps-empty">저장한 팀이 없어요. 「+ 새 팀」으로 만들어 보세요.</p>}
		{teams.map(t => { const why = teamBlock(t); return <div class="ps-team-row"><button class={'ps-team' + (t.id === cur ? ' on' : '') + (why ? ' off' : '')} onClick={() => why ? toast(why) : onPick(t)}>
			<span class="ps-team-head"><b>{t.name}</b><small>{why || `${t.sets.length}마리`}</small></span>
			<span class="preview-row">{t.sets.map(x => <MiniSprite species={x.species} gen={t.gen as any} size={40} shiny={x.shiny} />)}</span>
		</button><button class="btn small ps-team-edit" onClick={() => setEdit(t)}>편집</button></div>; })}
	</Screen>;
}

/** 팀 미리보기: 상대 팀을 보고 내보낼 순서를 정함 */
function TeamPreview({ b, done }: { b: PSBattle; done: (go: boolean) => void }) {
	const [order, setOrder] = useState<number[]>([]);
	const [sent, setSent] = useState(false);
	const [, setTick] = useState(0);
	useEffect(() => {
		let over = false;
		b.beginTurn();
		b.onState = () => { if (b.ended && !over) { over = true; toast('배틀이 끝났어요'); done(false); } else { if (b.needPreview) setSent(false); setTick(x => x + 1); } };
		const t = setInterval(() => setTick(x => x + 1), 1000);
		return () => { b.onState = null; clearInterval(t); };
	}, []);
	const mine: any[] = b.p1Request?.side?.pokemon || [], n = b.bring, part = n < mine.length;
	const sp = (d: string) => String(d).split(', ')[0];
	const tap = (i: number) => { if (sent) return; setOrder(o => o.includes(i) ? o.filter(x => x !== i) : o.length < n ? [...o, i] : o); };
	const go = () => { setSent(true); b.chooseTeam(order); void b.battleReady().then(() => { if (!b.ended) done(true); }); };
	const tm = b.psTimers();
	return <Screen top title="팀 미리보기" cls="wide-scr ps-scr" onBack={async () => { b.forfeit(); done(false); }}>
		<div class="ps-box col">
			<span><b>{b.oppName}</b> <small class="muted">상대 팀</small></span>
			<div class="ps-pv">{b.foePokes.map(x => <span class="ps-pv-mon"><MiniSprite species={x.species} size={48} /><small>{speciesKo(x.species) || x.species}</small></span>)}</div>
		</div>
		<div class="ps-box col">
			<span><b>{b.myName}</b> <small class="muted">{part ? `${mine.length}마리 중 ${n}마리를 내보낼 순서대로 누르세요` : '선두로 내보낼 포켓몬부터 순서대로 누르세요'}</small></span>
			<div class="ps-pv">{mine.map((m, i) => { const k = order.indexOf(i + 1); return <button class={'ps-pv-mon pick' + (k >= 0 ? ' on' : '')} disabled={sent} onClick={() => tap(i + 1)}>
				{k >= 0 && <i>{k + 1}</i>}<MiniSprite species={sp(m.details)} size={48} /><small>{speciesKo(sp(m.details)) || sp(m.details)}</small>
			</button>; })}</div>
			<small class="muted">{part ? `고르지 않은 자리는 앞에서부터 채워져요 (${order.length}/${n})` : '고르지 않은 포켓몬은 지금 순서대로 뒤에 섭니다'}</small>
		</div>
		{tm.on && tm.mine >= 0 && !sent && <p class="ps-wait">⏱ 남은 시간 {Math.floor(tm.mine / 60000)}:{String(Math.floor(tm.mine / 1000) % 60).padStart(2, '0')}</p>}
		{sent ? <><p class="ps-wait">상대가 고르는 중…</p><button class="btn ps-wide" onClick={() => { b.undo(); setSent(false); }}>선택 취소 · 다시 고르기</button></> : <button class="btn primary ps-wide ps-go" onClick={go}>{order.length ? '이 순서로 시작' : '지금 순서로 시작'}</button>}
		{!sent && order.length > 0 && <button class="btn ps-wide" onClick={() => setOrder([])}>다시 고르기</button>}
		<p class="muted small">뒤로 가면 기권합니다.</p>
	</Screen>;
}

function PSHome({ client, done }: { client: PSClient; done: (a: Act) => void }) {
	const [tick, setTick] = useState(0);
	const [fmt, setFmt] = useState<string>(load('ps-fmt', 'gen9randombattle'));
	const [picking, setPicking] = useState(false);
	const [teamId, setTeamId] = useState<string>(load('ps-team', ''));
	/** 팀 고르기 창: 그냥 바꾸기 / 고른 뒤 이어서 할 일(도전 수락) */
	const [teamPick, setTeamPick] = useState<null | { title: string; then?: (t: SavedTeam) => void }>(null);
	const [popup, setPopup] = useState('');
	const [foe, setFoe] = useState('');
	/** 접어 둔 칸 가운데 펼친 것: 이름으로 도전 · 음악/배경 · 도움말 */
	const [fold, setFold] = useState<'' | 'chal' | 'bgm' | 'help'>('');
	const [tab, setTab] = useState<'battle' | 'chat' | 'watch'>((client as any).tab || 'battle');
	/** 딸린 화면: 프로필 · 가이드(바로 열 형식) */
	const [sub, setSub] = useState<null | { profile: true } | { guide: string }>(null);
	const wide = useWide('(min-width: 900px), (orientation: landscape) and (min-width: 640px)');
	const goTab = (t: typeof tab) => { (client as any).tab = t; setTab(t); };
	useEffect(() => {
		client.onChange = () => setTick(x => x + 1);
		client.onPopup = msg => {
			const t = msg.replace(/^\|html\|/, '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').trim();
			if (t.length > 60 || t.includes('\n')) setPopup(t.replace(/^Your team was rejected for the following reasons:/, '서버가 팀을 받아 주지 않았어요:').slice(0, 1500)); else toast(t);
		};
		client.onBattle = b => { void b.ready().then(() => done({ battle: b })); };
		const beat = setInterval(() => setTick(x => x + 1), 5000);
		client.connect();
		return () => { clearInterval(beat); client.onChange = client.onPopup = client.onBattle = null; };
	}, []);
	// 고른 형식의 즐겨찾기 칸이 가로 줄 밖에 있으면 보이는 곳으로
	useEffect(() => { const el = document.querySelector('.ps-favs .ps-chip.on') as HTMLElement | null, box = el?.parentElement; if (el && box) box.scrollLeft = Math.max(0, el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2); }, [fmt, tab, client.loggedIn, client.formats.length]);
	const st = client.state;
	const f = client.formats.find(x => x.id === fmt && (x.search || x.challenge)) || client.formats.find(x => x.search && !x.team)!;
	const team = usable().find(t => t.id === teamId) || null;
	const pickTeam = (t: SavedTeam) => { setTeamId(t.id); save('ps-team', t.id); };
	const ok = st === 'on' && !!f && (!f.team || !!team);
	const fmtOf = (id: string) => client.formats.find(x => x.id === id);
	const accept = (id: string) => {
		const cf = fmtOf(client.challFrom[id]?.format || '');
		if (cf?.team) setTeamPick({ title: `${fmtShort(cf)} — 쓸 팀`, then: t => client.accept(id, t.sets) });
		else client.accept(id, null);
	};
	const incoming = Object.entries(client.challFrom);
	let unread = 0; for (const r of client.rooms.values()) if (r.id !== client.chatSel || tab !== 'chat') unread += r.unread;
	if (teamPick) return <TeamPicker cur={teamId} title={teamPick.title} onBack={() => setTeamPick(null)} onPick={t => { const th = teamPick.then; setTeamPick(null); if (th) th(t); else pickTeam(t); }} />;
	if (sub && 'profile' in sub) return <Profile client={client} onBack={() => setSub(null)} />;
	if (sub && 'guide' in sub) return <Guide first={sub.guide || undefined} onBack={() => setSub(null)} />;
	const favs = loadFav().map(id => client.formats.find(x => x.id === id && (x.search || x.challenge))).filter(Boolean) as PSFormat[];
	const mine = [...client.battles.values()];
	const lost = client.games.filter(g => !client.battles.has(g.id));
	const turns = mine.filter(b => b.myTurn && !b.ended && !b.spectate).length + incoming.length;
	const chalOpen = fold === 'chal' || !!client.challTo;
	const leave = async () => {
		const live = mine.filter(b => !b.ended && !b.spectate).length;
		if (live && !(await confirmBox('쇼다운 모드 나가기', `진행 중인 배틀이 ${live}개 있어요. 나가면 서버와의 연결이 끊기고, 타이머가 켜져 있으면 시간 초과로 질 수 있어요.`, '나가기', '머무르기'))) return;
		if (client.searching) client.cancelSearch(); done({ back: true });
	};
	const shownTab = wide && tab === 'chat' ? 'battle' : tab;
	if (picking) return <FormatPicker client={client} cur={f?.id || ''} onBack={() => setPicking(false)} onPick={id => { setFmt(id); save('ps-fmt', id); setPicking(false); }} />;
	return <Screen title="쇼다운 모드" onBack={leave} cls={'wide-scr ps-scr' + (wide && client.loggedIn ? ' ps-two' : '')} top>
		{st !== 'on' && <div class="ps-box">
			<b class="ps-state">{st === 'connecting' ? '… 서버에 연결하는 중' : '× 서버와 연결이 끊겼어요'}</b>
			{st !== 'connecting' && <button class="btn small" onClick={() => client.connect()}>다시 연결</button>}
		</div>}
		{!client.loggedIn ? <Login client={client} tick={tick} /> : <div class="ps-cols"><div class="ps-col">
			<div class="ps-me">
				<button class="ps-me-id" onClick={() => setSub({ profile: true })}>
					<img src={SPRITE_URL(myAvatar(client))} onError={trainerImgError} alt="" />
					<b>{client.name}</b><i class="ps-dot" /><small>접속 중</small>
				</button>
				<button class="btn small" onClick={() => setSub({ profile: true })}>프로필</button>
				<button class="btn small" onClick={() => { if (client.searching) client.cancelSearch(); client.close(); client.connect(); }}>로그아웃</button>
			</div>
			<div class="seg ps-tabs">{([['battle', '대전'], ['chat', '채팅'], ['watch', '관전']] as const).filter(([k]) => !wide || k !== 'chat').map(([k, l]) => <button class={shownTab === k ? 'on' : ''} onClick={() => goTab(k)}>{l}{k === 'chat' && unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}{k === 'battle' && shownTab !== 'battle' && turns > 0 && <i>{turns}</i>}</button>)}
				<button onClick={() => setSub({ guide: '' })}>가이드</button></div>
			{shownTab === 'chat' && <ChatTab client={client} />}
			{shownTab === 'watch' && <WatchTab client={client} fmt={f} fmtName={f ? fmtShort(f) : ''} />}
			{shownTab === 'battle' && <>
			{(mine.length > 0 || lost.length > 0 || incoming.length > 0) && <div class="ps-list">
				{incoming.map(([id, c]) => <div class="ps-line turn">
					<span class="grow"><b>{c.name} 님의 도전</b><small>{fmtOf(c.format) ? fmtShort(fmtOf(c.format)!) : c.format}</small></span>
					<button class="btn small primary" onClick={() => accept(id)}>수락</button>
					<button class="btn small" onClick={() => client.reject(id)}>거절</button>
				</div>)}
				{mine.map(b => <div class={'ps-line' + (b.myTurn && !b.ended ? ' turn' : '')}>
					<span class="grow"><b>{b.spectate ? `${b.myName} vs ${b.oppName}` : `vs ${b.oppName || '상대'}`}</b>{b.ended ? <i class="ps-tag">끝남</i> : b.spectate ? <i class="ps-tag">관전</i> : b.myTurn ? <i class="ps-tag t">내 차례</i> : <i class="ps-tag">상대 차례</i>}
						<small>{fmtOf(b.format) ? fmtShort(fmtOf(b.format)!) : b.format}{b.turnNo ? ` · ${b.turnNo}턴` : ''}</small></span>
					<button class="btn small primary" onClick={() => done({ battle: b })}>{b.ended ? '결과 보기' : '열기'}</button>
					{(b.ended || b.spectate) && <button class="btn small" onClick={() => b.leave()}>닫기</button>}
				</div>)}
				{lost.map(g => <div class="ps-line">
					<span class="grow"><b>진행 중인 배틀</b><small>{g.title}</small></span>
					<button class="btn small primary" onClick={() => client.rejoin(g.id)}>돌아가기</button>
				</div>)}
			</div>}
			<div class="ps-card">
				<div class="ps-card-row">
					<span class="grow"><b>{f ? fmtShort(f) : '형식 없음'}</b><small>{f ? [fmtKo(f), f.doubles ? '더블' : '싱글', f.team ? '내 팀으로' : '팀 없이 바로'].filter(Boolean).join(' · ') : ''}</small></span>
					<button class="btn small" disabled={!f} onClick={() => f && setSub({ guide: f.id })}>규칙</button>
					<button class="btn small" disabled={!!client.searching} onClick={() => setPicking(true)}>바꾸기</button>
				</div>
				{favs.length > 0 && <div class="ps-favs">{favs.map(x => <button class={'ps-chip' + (x.id === f?.id ? ' on' : '')} disabled={!!client.searching} onClick={() => { setFmt(x.id); save('ps-fmt', x.id); }}>★ {fmtShort(x).replace(/^\[9세대( Champions)?\] /, (_m, c) => c ? '챔피언스 ' : '')}</button>)}</div>}
				{f?.team && <div class="ps-card-row team">
					<span class="grow">{team ? <><span class="preview-row">{team.sets.map(x => <MiniSprite species={x.species} gen={team.gen as any} size={28} shiny={x.shiny} />)}</span><small>{team.name}</small></> : <><b class="warn">팀을 골라 주세요</b><small>이 형식은 내 팀으로 대전해요</small></>}</span>
					<button class={'btn small' + (team ? '' : ' primary')} disabled={!!client.searching} onClick={() => setTeamPick({ title: '팀 고르기' })}>{team ? '팀 바꾸기' : '팀 고르기'}</button>
				</div>}
				<div class="ps-act">
					{client.searching ? <><span class="grow ps-wait">상대를 찾는 중…</span><button class="btn ps-cancel" onClick={() => client.cancelSearch()}>찾기 취소</button></>
						: <><button class="btn primary ps-go" disabled={!ok || !f.search} onClick={() => f && client.search(f.id, f.team ? team!.sets : null)}>{f && !f.search ? '도전 전용 형식' : '상대 찾기'}</button>
							<button class={'btn ps-chal-btn' + (chalOpen ? ' on' : '')} onClick={() => setFold(fold === 'chal' ? '' : 'chal')}>이름으로 도전</button></>}
				</div>
				{chalOpen && (client.challTo ? <div class="ps-chat-in ps-chal-form"><span class="grow ps-wait">{client.challTo.name} 님의 답을 기다리는 중…</span><button class="btn small" onClick={() => client.cancelChallenge()}>취소</button></div>
					: <form class="ps-chat-in ps-chal-form" onSubmit={e => { e.preventDefault(); const n = foe.trim(); if (!n) { toast('상대의 쇼다운 이름을 적어 주세요'); return; } if (!ok) { toast('팀을 먼저 골라 주세요'); return; } if (!f.challenge) { toast('이 형식은 도전할 수 없어요'); return; } client.challenge(n, f.id, f.team ? team!.sets : null); }}>
						<input value={foe} maxLength={18} placeholder="상대의 쇼다운 이름" onInput={e => setFoe((e.target as HTMLInputElement).value)} />
						<button class="btn small" type="submit" disabled={!!client.searching}>도전 보내기</button>
					</form>)}
			</div>
			<div class="seg ps-folds">
				<button class={fold === 'bgm' ? 'on' : ''} onClick={() => setFold(fold === 'bgm' ? '' : 'bgm')}>음악 · 배경<i class="ps-caret" /></button>
				<button class={fold === 'help' ? 'on' : ''} onClick={() => setFold(fold === 'help' ? '' : 'help')}>도움말<i class="ps-caret" /></button>
			</div>
			{fold === 'bgm' && <div class="ps-fold ps-bgm"><BgmRow /></div>}
			{fold === 'help' && <ul class="ps-fold ps-help">
				<li>배틀 중 왼쪽 위에서 타이머를 켜고, 말풍선 버튼으로 채팅해요.</li>
				<li>배틀 메뉴의 「로비로」로 나오면 배틀을 둔 채 다른 배틀을 찾거나 열 수 있어요.</li>
				<li>이 앱의 전적·BP 에는 남지 않아요 — 레이팅은 쇼다운 계정에 쌓여요.</li>
				<li>쇼다운의 이용 규칙이 그대로 적용됩니다.</li>
			</ul>}
			</>}
		</div>
		{wide && <div class="ps-col chat"><ChatTab client={client} tall /></div>}
		</div>}
		{popup && <Modal title="쇼다운 서버" onClose={() => setPopup('')}><p class="ps-popup">{popup}</p><button class="btn primary ps-wide" onClick={() => setPopup('')}>확인</button></Modal>}
	</Screen>;
}

export async function runShowdown() {
	const client = new PSClient();
	client.onBattleBg = () => toast('새 배틀이 시작됐어요 — 메뉴의 「로비로」에서 열 수 있어요');
	client.onTurn = b => toast(`다른 배틀(vs ${b.oppName || '상대'})에서 내 차례예요`);
	try {
		while (true) {
			const a = await ask<Act>(r => <PSHome key={Math.random()} client={client} done={r} />);
			if ('back' in a) return;
			const b = a.battle;
			if (b.needPreview) {
				const go = await ask<boolean>(r => <TeamPreview key={Math.random()} b={b} done={r} />);
				if (!go) { if (!b.ended && b.keep) { b.keep = false; b.detach(); } else b.leave(); continue; }
			}
			const setup: BattleSetup = {
				gen: 9 as any, doubles: b.doubles, aiSkill: 0, noRecord: true, label: b.spectate ? '쇼다운 관전' : '쇼다운', bg: 'field',
				p1: { name: b.myName, team: b.myTeam(), sprite: b.spectate ? b.myAvatar || undefined : myAvatar(client) },
				p2: { name: b.oppName, team: [], sprite: b.oppAvatar || undefined },
				online: b as any,
			};
			try { await ask<BattleResult>(resolve => <BattleView key={Math.random()} setup={setup} onEnd={resolve} />); }
			finally { if (b.keep && !b.ended) { b.keep = false; b.detach(); } else b.leave(); }
		}
	} finally { client.close(); }
}
