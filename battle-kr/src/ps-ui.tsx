/** 쇼다운 모드(개발자 빌드에서 시험 중): 타이틀에서 들어가는 독립 모드 — 로그인 → 형식 고르기 → 상대 찾기 → 배틀(타이머·채팅은 ps-battle-ui.tsx) */
import { h, Fragment } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { ask, Screen, toast } from './ui/core';
import { BattleView, type BattleSetup, type BattleResult } from './ui/battle';
import { PSClient, PSBattle, type PSFormat } from './ps-client';
import { playerSprite } from './modes';
import { load, save } from './store';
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
const fmtShort = (f: PSFormat) => f.name.replace(/^\[Gen (\d+)\] /, '[$1세대] ');

type Act = { back: true } | { battle: PSBattle };

function Login({ client, tick }: { client: PSClient; tick: number }) {
	void tick;
	const [name, setName] = useState<string>(load('ps-name', ''));
	const [pass, setPass] = useState('');
	const [busy, setBusy] = useState(false);
	const st = client.state;
	const login = async () => {
		const n = name.trim();
		if (!n) { toast('이름을 적어 주세요'); return; }
		setBusy(true);
		try { await client.login(n, pass); save('ps-name', n); setPass(''); }
		catch (e: any) { toast(String(e?.message || e)); }
		setBusy(false);
	};
	return <>
		<p class="hint">Pokémon Showdown 서버에 접속해 전 세계 유저와 대전합니다. 배틀 계산은 쇼다운 서버가 하고, 이 앱은 화면을 그려요.</p>
		<form class="ps-box col" onSubmit={e => { e.preventDefault(); void login(); }}>
			<label>쇼다운 이름 <input value={name} maxLength={18} onInput={e => setName((e.target as HTMLInputElement).value)} placeholder="이름" autocomplete="username" /></label>
			<label>비밀번호 <input type="password" value={pass} onInput={e => setPass((e.target as HTMLInputElement).value)} placeholder="등록 안 한 이름이면 비워 둠" autocomplete="current-password" /></label>
			<button class="btn primary ps-wide" type="submit" disabled={busy || st !== 'on'}>{busy ? '확인하는 중…' : st === 'on' ? '들어가기' : '서버에 연결하는 중…'}</button>
			<small class="muted">비밀번호는 로그인 확인에만 쓰이고 앱·서버에 저장되지 않아요. 등록하지 않은 이름은 비밀번호 없이 쓸 수 있지만 레이팅이 남지 않을 수 있어요.</small>
		</form>
		<div class="ps-box col">
			<span><b>계정이 없나요?</b></span>
			<small class="muted">회원가입은 쇼다운 공식 사이트에서 합니다. 사이트 오른쪽 위 「Choose name」으로 이름을 정한 뒤 이름을 눌러 「Register」를 고르면 돼요.</small>
			<button class="btn ps-wide" type="button" onClick={openSite}>쇼다운 사이트 열기 (회원가입)</button>
		</div>
	</>;
}

function FormatPicker({ client, cur, onPick, onBack }: { client: PSClient; cur: string; onPick: (id: string) => void; onBack: () => void }) {
	const [q, setQ] = useState(''), [only, setOnly] = useState<'all' | 'fav' | 'noteam'>('all'), [fav, setFav] = useState<string[]>(load('ps-fav', ['gen9randombattle']));
	const tog = (id: string) => { const n = fav.includes(id) ? fav.filter(x => x !== id) : [...fav, id]; setFav(n); save('ps-fav', n); };
	const ql = q.trim().toLowerCase();
	const list = client.formats.filter(f => f.search && (!ql || f.name.toLowerCase().includes(ql) || fmtKo(f).includes(ql)) && (only === 'all' || (only === 'fav' ? fav.includes(f.id) : !f.team)));
	const groups: [string, PSFormat[]][] = [];
	for (const f of list) { const g = groups.find(x => x[0] === f.section); if (g) g[1].push(f); else groups.push([f.section, [f]]); }
	return <Screen top title="형식 고르기" onBack={onBack} cls="wide-scr ps-scr">
		<input class="search ps-search" value={q} placeholder="형식 검색 (OU, VGC, random…)" onInput={e => setQ((e.target as HTMLInputElement).value)} />
		<div class="seg ps-filter">{([['all', '전체'], ['fav', '★ 즐겨찾기'], ['noteam', '팀 없이']] as const).map(([k, l]) => <button class={only === k ? 'on' : ''} onClick={() => setOnly(k)}>{l}</button>)}</div>
		{!groups.length && <p class="muted ps-empty">해당하는 형식이 없어요</p>}
		{groups.map(([g, fs]) => <section>
			<h3 class="sec">{g} <small class="muted">{fs.length}</small></h3>
			{fs.map(f => <div class={'ps-row' + (f.id === cur ? ' on' : '') + (f.team ? ' off' : '')}>
				<button class="ps-row-main" onClick={() => f.team ? toast('내 팀을 쓰는 형식은 다음 단계에서 지원해요') : onPick(f.id)}>
					<b>{fmtShort(f)}{f.team && <i class="ps-tag t">팀 필요 · 준비 중</i>}</b>
					<small>{fmtKo(f) || (f.doubles ? '더블' : '싱글')}</small>
				</button>
				<button class={'ps-star' + (fav.includes(f.id) ? ' on' : '')} onClick={() => tog(f.id)} aria-label="즐겨찾기">★</button>
			</div>)}
		</section>)}
		<p class="muted small">형식 목록은 쇼다운 서버가 알려 주는 것을 그대로 보여 줍니다 ({client.formats.filter(f => f.search).length}개).</p>
	</Screen>;
}

function PSHome({ client, done }: { client: PSClient; done: (a: Act) => void }) {
	const [tick, setTick] = useState(0);
	const [fmt, setFmt] = useState<string>(load('ps-fmt', 'gen9randombattle'));
	const [picking, setPicking] = useState(false);
	useEffect(() => {
		client.onChange = () => setTick(x => x + 1);
		client.onPopup = msg => toast(msg.replace(/^\|html\|/, '').replace(/<[^>]+>/g, '').slice(0, 200));
		client.onBattle = b => { void b.ready().then(() => done({ battle: b })); };
		client.connect();
		return () => { client.onChange = client.onPopup = client.onBattle = null; };
	}, []);
	const st = client.state;
	const f = client.formats.find(x => x.id === fmt && x.search && !x.team) || client.formats.find(x => x.search && !x.team)!;
	if (picking) return <FormatPicker client={client} cur={f?.id || ''} onBack={() => setPicking(false)} onPick={id => { setFmt(id); save('ps-fmt', id); setPicking(false); }} />;
	return <Screen title="쇼다운 모드" onBack={() => { if (client.searching) client.cancelSearch(); done({ back: true }); }} cls="wide-scr ps-scr" top>
		{st !== 'on' && <div class="ps-box">
			<b class="ps-state">{st === 'connecting' ? '… 서버에 연결하는 중' : '× 서버와 연결이 끊겼어요'}</b>
			{st !== 'connecting' && <button class="btn small" onClick={() => client.connect()}>다시 연결</button>}
		</div>}
		{!client.loggedIn ? <Login client={client} tick={tick} /> : <>
			<div class="ps-me">
				<img src={SPRITE_URL(playerSprite())} onError={trainerImgError} alt="" />
				<span class="grow"><b>{client.name}</b><small>쇼다운 서버에 접속 중</small></span>
				<button class="btn small" onClick={() => { if (client.searching) client.cancelSearch(); client.close(); client.connect(); }}>로그아웃</button>
			</div>
			<div class="ps-fmt-box">
				<span class="grow"><b>{f ? fmtShort(f) : '형식 없음'}</b><small>{f ? [fmtKo(f), f.doubles ? '더블' : '싱글', '팀 없이 바로'].filter(Boolean).join(' · ') : ''}</small></span>
				<button class="btn small" disabled={!!client.searching} onClick={() => setPicking(true)}>형식 바꾸기</button>
			</div>
			{client.searching ? <>
				<p class="ps-wait">상대를 찾는 중…</p>
				<button class="btn ps-wide" onClick={() => client.cancelSearch()}>찾기 취소</button>
			</> : <button class="btn primary ps-wide ps-go" disabled={st !== 'on' || !f} onClick={() => f && client.search(f.id)}>상대 찾기</button>}
			<p class="muted small">배틀 중 왼쪽 위에서 타이머를 켤 수 있고, 말풍선 버튼으로 채팅합니다. 이 앱의 전적·BP 에는 남지 않아요 — 레이팅은 쇼다운 계정에 쌓입니다. 쇼다운의 이용 규칙이 그대로 적용됩니다.</p>
		</>}
	</Screen>;
}

export async function runShowdown() {
	const client = new PSClient();
	try {
		while (true) {
			const a = await ask<Act>(r => <PSHome key={Math.random()} client={client} done={r} />);
			if ('back' in a) return;
			const b = a.battle;
			const setup: BattleSetup = {
				gen: 9 as any, doubles: b.doubles, aiSkill: 0, noRecord: true, label: '쇼다운', bg: 'field',
				p1: { name: b.myName, team: b.myTeam(), sprite: playerSprite() },
				p2: { name: b.oppName, team: [] },
				online: b as any,
			};
			try { await ask<BattleResult>(resolve => <BattleView key={Math.random()} setup={setup} onEnd={resolve} />); }
			finally { b.leave(); }
		}
	} finally { client.close(); }
}
