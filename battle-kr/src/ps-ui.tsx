/** 시험판(개발자 빌드 전용): 쇼다운 본 서버 접속 화면 — 이름 정하기 → 형식 고르기 → 상대 찾기 → 배틀 */
import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { ask, Screen, toast } from './ui/core';
import { BattleView, type BattleSetup, type BattleResult } from './ui/battle';
import { PSClient, PSBattle, PS_FORMATS } from './ps-client';
import { playerSprite } from './modes';
import { load, save } from './store';

type Act = { back: true } | { battle: PSBattle };

function PSScreen({ client, done }: { client: PSClient; done: (a: Act) => void }) {
	const [, tick] = useState(0);
	const [name, setName] = useState<string>(load('ps-name', ''));
	const [pass, setPass] = useState('');
	const [busy, setBusy] = useState(false);
	const [fmt, setFmt] = useState(PS_FORMATS[0].id);
	useEffect(() => {
		client.onChange = () => tick(x => x + 1);
		client.onPopup = msg => toast(msg.replace(/<[^>]+>/g, '').slice(0, 200));
		client.onBattle = b => { void b.ready().then(() => done({ battle: b })); };
		client.connect();
		return () => { client.onChange = client.onPopup = client.onBattle = null; };
	}, []);
	const login = async () => {
		const n = name.trim();
		if (!n) { toast('이름을 적어 주세요'); return; }
		setBusy(true);
		try { await client.login(n, pass); save('ps-name', n); setPass(''); }
		catch (e: any) { toast(String(e?.message || e)); }
		setBusy(false);
	};
	const st = client.state;
	return <Screen title="쇼다운 서버 (시험판)" onBack={() => { if (client.searching) client.cancelSearch(); done({ back: true }); }} cls="wide-scr ps-scr" top>
		<p class="hint">포켓몬 쇼다운 본 서버(play.pokemonshowdown.com)의 다른 이용자와 대전해요. 배틀 계산은 쇼다운 서버가 하고, 이 앱은 화면만 그려요. 전적·보상에는 남지 않아요.</p>
		<div class="ps-box">
			<b class="ps-state">{st === 'on' ? '● 서버에 연결됨' : st === 'connecting' ? '… 연결하는 중' : '× 연결 끊김'}</b>
			{st !== 'on' && st !== 'connecting' && <button class="btn small" onClick={() => client.connect()}>다시 연결</button>}
		</div>
		{!client.loggedIn ? <div class="ps-box col">
			<label>이름 <input value={name} maxLength={18} onInput={e => setName((e.target as HTMLInputElement).value)} placeholder="쇼다운 이름" autocomplete="username" /></label>
			<label>비밀번호 <input type="password" value={pass} onInput={e => setPass((e.target as HTMLInputElement).value)} placeholder="등록 안 한 이름이면 비워 둠" autocomplete="current-password" /></label>
			<button class="btn primary" disabled={busy || st !== 'on'} onClick={login}>{busy ? '확인하는 중…' : '이 이름으로 들어가기'}</button>
			<small class="muted">계정 만들기는 쇼다운 공식 사이트에서 해 주세요. 비밀번호는 로그인 확인에만 쓰이고 앱·서버에 저장되지 않아요.</small>
		</div> : <div class="ps-box col">
			<span><b>{client.name}</b> <small class="muted">으로 들어와 있어요</small></span>
			<div class="ps-fmts">{PS_FORMATS.map(f => <button class={'btn ps-fmt' + (fmt === f.id ? ' on' : '')} disabled={!!client.searching} onClick={() => setFmt(f.id)}><b>{f.name}</b><small>{f.sub}</small></button>)}</div>
			{client.searching ? <>
				<p class="ps-wait">상대를 찾는 중…</p>
				<button class="btn" onClick={() => client.cancelSearch()}>찾기 취소</button>
			</> : <button class="btn primary" disabled={st !== 'on'} onClick={() => client.search(fmt)}>상대 찾기</button>}
		</div>}
	</Screen>;
}

export async function runShowdown() {
	const client = new PSClient();
	try {
		while (true) {
			const a = await ask<Act>(r => <PSScreen client={client} done={r} />);
			if ('back' in a) return;
			const b = a.battle;
			const setup: BattleSetup = {
				gen: 9 as any, doubles: b.doubles, aiSkill: 0, noRecord: true, label: '쇼다운 서버', bg: 'field',
				p1: { name: b.myName, team: b.myTeam(), sprite: playerSprite() },
				p2: { name: b.oppName, team: [] },
				online: b as any,
			};
			try { await ask<BattleResult>(resolve => <BattleView key={Math.random()} setup={setup} onEnd={resolve} />); }
			finally { b.leave(); }
		}
	} finally { client.close(); }
}
