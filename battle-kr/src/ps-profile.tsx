/** 쇼다운 모드의 내 프로필: 형식별 레이팅 · 서버에서 쓰는 트레이너 그림 바꾸기 */
import { h, Fragment } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { Screen, toast } from './ui/core';
import type { PSClient, PSRating } from './ps-client';
import { avatarSprite } from './ps-client';
import { SPRITE_URL, trainerImgError } from './trainer-lines';
import { PS_TRAINER_IDS, psTrainerName } from './ps-trainers';
import { playerSprite } from './modes';

/** 내 그림: 서버에 알려진 것이 그릴 수 있는 그림이면 그것, 아니면 이 앱의 주인공 모습 */
export const myAvatar = (client: PSClient) => avatarSprite(client.avatar) || playerSprite();

function AvatarPicker({ client, onBack }: { client: PSClient; onBack: () => void }) {
	const [q, setQ] = useState(''), [n, setN] = useState(90);
	const ql = q.trim().toLowerCase().replace(/\s+/g, '');
	const list = PS_TRAINER_IDS.filter(id => id !== 'unknown' && id !== 'unknownf' && (!ql || id.includes(ql) || psTrainerName(id).replace(/\s+/g, '').toLowerCase().includes(ql)));
	return <Screen top title="트레이너 그림 바꾸기" onBack={onBack} cls="wide-scr ps-scr">
		<p class="hint">쇼다운 서버에서 상대에게 보이는 내 그림이에요. 고르면 바로 서버에 알립니다 (이 접속 동안 적용 — 계정에 남는지는 쇼다운 서버가 정해요).</p>
		<input class="search ps-search" value={q} placeholder="이름으로 찾기 (예: 난천, red, 엘리트)" onInput={e => { setQ((e.target as HTMLInputElement).value); setN(90); }} />
		<div class="pp-grid">{list.slice(0, n).map(id => <button class={'pp-av' + (avatarSprite(client.avatar) === id ? ' on' : '')} onClick={() => { client.setAvatar(id); toast(`${psTrainerName(id)} 그림으로 바꿨어요`); onBack(); }}>
			<img src={SPRITE_URL(id)} onError={trainerImgError} loading="lazy" alt="" /><small>{psTrainerName(id)}</small>
		</button>)}</div>
		{!list.length && <p class="muted ps-empty">찾는 그림이 없어요</p>}
		{list.length > n && <button class="btn ps-wide" onClick={() => setN(n + 180)}>더 보기 ({n}/{list.length})</button>}
	</Screen>;
}

export function Profile({ client, onBack }: { client: PSClient; onBack: () => void }) {
	const [rows, setRows] = useState<PSRating[] | null>(null), [err, setErr] = useState(''), [pick, setPick] = useState(false), [, bump] = useState(0);
	const get = () => { setRows(null); setErr(''); client.ratings().then(setRows, e => setErr(String(e?.message || e))); };
	useEffect(get, []);
	if (pick) return <AvatarPicker client={client} onBack={() => { setPick(false); bump(x => x + 1); }} />;
	const name = (id: string) => (client.formats.find(f => f.id === id)?.name || id).replace(/^\[Gen (\d+)( [^\]]+)?\] /, '[$1세대$2] ');
	return <Screen top title="내 프로필" onBack={onBack} cls="wide-scr ps-scr">
		<div class="ps-me pp-me">
			<img src={SPRITE_URL(myAvatar(client))} onError={trainerImgError} alt="" />
			<span class="grow"><b>{client.name}</b><small>{avatarSprite(client.avatar) ? `그림: ${psTrainerName(avatarSprite(client.avatar))}` : client.avatar ? '계정 전용 그림을 쓰는 중 (앱에서는 못 그려요)' : '그림을 아직 받지 못했어요'}</small></span>
			<button class="btn small" onClick={() => setPick(true)}>그림 바꾸기</button>
		</div>
		<h3 class="sec">형식별 레이팅 <button class="btn small pp-re" onClick={get}>새로고침</button></h3>
		{err ? <p class="muted ps-empty">{err}</p> : !rows ? <p class="muted ps-empty">레이팅을 받는 중…</p> : !rows.length ? <p class="muted ps-empty">아직 레이팅이 없어요. 등록한 계정으로 레이팅 형식의 「상대 찾기」를 하면 쌓입니다.</p>
			: <div class="pp-table">
				<div class="pp-row head"><span>형식</span><span>Elo</span><span>GXE</span><span>승</span><span>패</span></div>
				{rows.map(r => <div class="pp-row"><span>{name(r.format)}</span><b>{r.elo}</b><span>{r.gxe ? r.gxe.toFixed(1) + '%' : '–'}</span><span>{r.w}</span><span>{r.l}</span></div>)}
			</div>}
		<p class="muted small">Elo 는 쇼다운 래더의 순위 점수(1000 에서 시작), GXE 는 임의의 상대를 이길 것으로 보는 확률입니다. 쇼다운 사이트의 공개 정보를 그대로 가져와요.</p>
	</Screen>;
}
