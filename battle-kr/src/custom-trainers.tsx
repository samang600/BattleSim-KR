/** 커스텀 트레이너 — 모습·직함·이름·대사를 정하고 내 팀을 맡겨 프리 배틀의 상대로 부름
 *  저장: localStorage `pkbkr:ctrainers` = CTrainer[]. 팀은 팀 id 로 가리킴(팀을 고치면 그대로 따라감, 팀을 지우면 「팀 없음」).
 *  메뉴: 아케이드 › 커스텀 트레이너 (runCustomTrainers) · 프리 배틀의 상대 고르기에서도 만들 수 있음 (editCustomTrainer). */
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { ask, Screen, Modal, toast, confirmBox, PokeIcon } from './ui/core';
import { load, save, loadTeams, newId, type SavedTeam } from './store';
import { SPRITE_URL, trainerImgError, PLAYER_SPRITES } from './trainer-lines';
import { loadWallet, ITEMS } from './rewards';
import { listMyTrainers, addMyTrainer } from './user-sprites';
import { speciesKo } from './data';

export interface CTrainer { id: string; title: string; name: string; sprite: string; team: string; skill: 's' | 'n' | 'h'; music: 'battle' | 'boss' | 'champion'; lines: { intro: string; win: string; lose: string };
	/** 배틀타워 등장: rate = 보통 승부에서 가끔(TOWER_RATE), fixed = no 번째 승부에 반드시. 없으면 나오지 않음 */ tower?: { mode: 'rate' | 'fixed'; no?: number } }
/** 기본 대사 (고칠 수 있음 — 비우고 저장하면 다시 이 대사) */
export const CT_LINES = { intro: '승부다! 전력으로 간다!', win: '좋은 승부였어. 또 도전해 줘!', lose: '졌다… 정말 강하구나!' };
/** 배틀타워의 보통 승부 한 번에 커스텀 트레이너가 나올 확률 (7연승마다 한 번인 네임드보다 자주) */
export const TOWER_RATE = 0.2;
/** 타워 타이쿤 승부(21·49번째)에는 나오지 않음 */
export const TOWER_BOSS = [21, 49];
const KEY = 'ctrainers';
export const CT_MAX = 100;
export const loadCTrainers = () => load<CTrainer[]>(KEY, []).filter(t => t && t.id);
export const saveCTrainers = (l: CTrainer[]) => save(KEY, l);
export const ctTeam = (t: CTrainer): SavedTeam | undefined => loadTeams().find(x => x.id === t.team && x.sets.length > 0);
export const ctLabel = (t: CTrainer) => `${t.title ? t.title + ' ' : ''}${t.name}`;
export const SKILL_KO = { s: '약함', n: '보통', h: '강함' } as const;
export const ctSkill = (t: CTrainer) => t.skill === 'h' ? 0.97 : t.skill === 'n' ? 0.85 : 0.5;
export const ctDesc = (t: CTrainer) => { const tm = ctTeam(t); return tm ? `${tm.name} · ${tm.sets.slice(0, 3).map(s => speciesKo(s.species)).join(' · ')}${tm.sets.length > 3 ? ' …' : ''} · AI ${SKILL_KO[t.skill]}${t.tower ? (t.tower.mode === 'fixed' ? ` · 타워 ${t.tower.no}번째` : ' · 타워 가끔') : ''}` : '맡긴 팀이 없어요 — 눌러서 팀을 골라 주세요'; };

/** 고를 수 있는 모습 (주인공 모습 고르기와 같음): 기본 주인공 · 내 그림 · 교환소에서 얻은 트레이너 그림 */
function spriteGroups(): [string, { id: string; name: string }[]][] {
	const w = loadWallet();
	const out: [string, { id: string; name: string }[]][] = [['기본 주인공', PLAYER_SPRITES], ['내 그림', listMyTrainers().map((id, k) => ({ id, name: `내 그림 ${k + 1}` }))]];
	for (const it of ITEMS) if (it.slot === 'trainer' && w.own[it.id]) {
		const g = it.grp || '교환소'; let row = out.find(r => r[0] === g);
		if (!row) { row = [g, []]; out.push(row); }
		row[1].push({ id: it.v!, name: it.name });
	}
	return out;
}
/** 배틀타워의 이번 승부(no 번째)에 나올 커스텀 트레이너: 그 승부로 정해 둔 트레이너가 먼저, 없으면 '가끔' 트레이너 중에서 확률로. 치트 팀을 맡긴 트레이너는 나오지 않음 */
export function towerCustom(no: number): CTrainer | null {
	if (TOWER_BOSS.includes(no)) return null;
	const ok = loadCTrainers().filter(t => t.tower && ctTeam(t) && !ctTeam(t)!.cheat);
	const fixed = ok.filter(t => t.tower!.mode === 'fixed' && t.tower!.no === no);
	if (fixed.length) return fixed[Math.floor(Math.random() * fixed.length)];
	const rate = ok.filter(t => t.tower!.mode === 'rate');
	return rate.length && no % 7 !== 0 && Math.random() < TOWER_RATE ? rate[Math.floor(Math.random() * rate.length)] : null;
}

function Editor({ t0, isNew, done }: { t0: CTrainer; isNew: boolean; done: (r: CTrainer | 'del' | null) => void }) {
	const [t, setT] = useState<CTrainer>(() => { const x: CTrainer = JSON.parse(JSON.stringify(t0)); x.lines = { intro: x.lines?.intro || CT_LINES.intro, win: x.lines?.win || CT_LINES.win, lose: x.lines?.lose || CT_LINES.lose }; return x; });
	const [pick, setPick] = useState<'sprite' | 'team' | null>(null), [, bump] = useState(0);
	const up = (p: Partial<CTrainer>) => setT({ ...t, ...p });
	const line = (k: keyof CTrainer['lines'], v: string) => up({ lines: { ...t.lines, [k]: v } });
	const tm = ctTeam(t), teams = loadTeams().filter(x => x.sets.length > 0);
	const addMine = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.appendChild(inp);
		inp.onchange = async () => { const f = inp.files?.[0]; inp.remove(); if (!f) return; try { const id = await addMyTrainer(f); up({ sprite: id }); setPick(null); bump(x => x + 1); } catch (e: any) { toast(e?.message || '그림을 읽지 못했습니다'); } };
		inp.click(); };
	const ok = () => { const name = t.name.trim().slice(0, 10); if (!name) { toast('이름을 넣어 주세요'); return; } if (!tm) { toast('맡길 팀을 골라 주세요'); return; }
		if (t.tower?.mode === 'fixed' && TOWER_BOSS.includes(t.tower.no || 0)) { toast('21·49번째는 타워 타이쿤의 승부라 고를 수 없어요'); return; }
		done({ ...t, name, title: t.title.trim().slice(0, 10), lines: { intro: t.lines.intro.trim() || CT_LINES.intro, win: t.lines.win.trim() || CT_LINES.win, lose: t.lines.lose.trim() || CT_LINES.lose } }); };
	const tw = t.tower?.mode || 'off', no = t.tower?.no || 7;
	const setNo = (v: number) => up({ tower: { mode: 'fixed', no: Math.max(1, Math.min(48, Math.round(v) || 1)) } });
	const seg = <K extends string>(items: [K, string][], v: K, on: (k: K) => void) => <div class="seg">{items.map(([k, l]) => <button class={v === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>;
	return <Screen top title={isNew ? '커스텀 트레이너 만들기' : '커스텀 트레이너'} onBack={() => done(null)}
		right={!isNew ? <button class="btn small danger" onClick={async () => { if (await confirmBox('커스텀 트레이너 지우기', `${ctLabel(t)}${'\n'}정말 지울까요? (맡긴 팀은 지워지지 않아요)`, '지운다', '그만두기')) done('del'); }}>삭제</button> : undefined}>
		<div class="fk-head">
			<div class="fk-look"><div class="fk-pic ct-pic"><img src={SPRITE_URL(t.sprite)} onError={trainerImgError} alt="" /></div>
				<button class="btn small ct-chg" onClick={() => setPick('sprite')}>모습 바꾸기</button></div>
			<div class="fk-id">
				<label class="field-label">직함<input value={t.title} maxLength={10} placeholder="예: 베테랑" onInput={e => up({ title: (e.target as HTMLInputElement).value })} /></label>
				<label class="field-label">이름<input value={t.name} maxLength={10} onInput={e => up({ name: (e.target as HTMLInputElement).value })} /></label>
			</div>
		</div>
		<h3 class="sec">맡길 팀</h3>
		<button class="option" onClick={() => setPick('team')}>
			<span class="opt-body"><b>{tm ? tm.name : '팀을 골라 주세요'}{tm?.cheat && <span class="cheat-tag">치트</span>}</b>{tm && <small class="ct-mons">{tm.sets.map(s => <PokeIcon species={s.species} />)}</small>}</span>
			<span class="btn small">{tm ? '바꾸기' : '고르기'}</span></button>
		<h3 class="sec">싸우는 방식</h3>
		<div class="set-row"><span>AI 실력</span>{seg([['s', '약함'], ['n', '보통'], ['h', '강함']], t.skill, k => up({ skill: k }))}</div>
		<div class="set-row"><span>배틀 음악</span>{seg([['battle', '기본'], ['boss', '강적'], ['champion', '챔피언']], t.music, k => up({ music: k }))}</div>
		<h3 class="sec">대사</h3>
		<div class="set-row"><span>등장</span><input value={t.lines.intro} maxLength={40} onInput={e => line('intro', (e.target as HTMLInputElement).value)} /></div>
		<div class="set-row"><span>이겼을 때</span><input value={t.lines.win} maxLength={40} onInput={e => line('win', (e.target as HTMLInputElement).value)} /></div>
		<div class="set-row"><span>졌을 때</span><input value={t.lines.lose} maxLength={40} onInput={e => line('lose', (e.target as HTMLInputElement).value)} /></div>
		<h3 class="sec">배틀타워 등장</h3>
		<div class="set-row ct-tw">{seg([['off', '안 나옴'], ['rate', '가끔'], ['fixed', '정한 승부']], tw, k => up({ tower: k === 'off' ? undefined : k === 'rate' ? { mode: 'rate' } : { mode: 'fixed', no } }))}</div>
		{tw === 'fixed' && <div class="set-row ct-no"><span>몇 번째</span><button class="btn small" aria-label="하나 앞" onClick={() => setNo(no - 1)}><i class="tri l" /></button>
			<input type="number" min={1} max={48} value={no} onInput={e => setNo(parseInt((e.target as HTMLInputElement).value, 10))} /><button class="btn small" aria-label="하나 뒤" onClick={() => setNo(no + 1)}><i class="tri r" /></button><span class="ct-no-t">번째 승부</span></div>}
		<p class="muted small">{tw === 'off' ? '배틀타워에는 나오지 않습니다.' : tw === 'rate' ? `배틀타워의 보통 승부에서 ${Math.round(TOWER_RATE * 100)}% 확률로 특별 트레이너로 나타납니다 (7·14번째 같은 네임드 승부와 타워 타이쿤 승부 제외).` : `배틀타워 ${no}번째 승부에 반드시 특별 트레이너로 나타납니다${no % 7 === 0 ? ' (그 승부의 네임드 대신)' : ''}. 21·49번째(타워 타이쿤)는 고를 수 없어요.`}{tw !== 'off' && ' 싱글·더블에서, 맡긴 팀 중 그 형식의 마릿수만큼 나옵니다. 치트 팀을 맡겼으면 나오지 않아요.'}</p>
		<p class="muted small">프리 배틀의 상대 고르기에는 늘 나옵니다. 치트 팀을 맡긴 트레이너는 프리 배틀에서 ‘치트 팀 허용’을 켰을 때만 보여요.</p>
		<button class="btn big primary" onClick={ok}>{isNew ? '만들기' : '저장'}</button>
		{pick === 'sprite' && <Modal title="트레이너 모습" onClose={() => setPick(null)}><div class="av-grid-wrap">
			{spriteGroups().map(([g, items]) => <section><h4 class="shop-grp">{g} <small>{items.length}</small></h4>
				<div class="av-grid">{items.map(p => <button class={'av-cell' + (p.id === t.sprite ? ' on' : '')} onClick={() => { up({ sprite: p.id }); setPick(null); }}>
					<img src={SPRITE_URL(p.id)} onError={trainerImgError} alt="" loading="lazy" /><span>{p.name}</span></button>)}
					{g === '내 그림' && <button class="av-cell" onClick={addMine}><b class="ct-plus">＋</b><span>그림 넣기</span></button>}</div></section>)}
		</div></Modal>}
		{pick === 'team' && <Modal title="맡길 팀" onClose={() => setPick(null)}>
			{!teams.length && <p class="empty-msg">아직 팀이 없습니다. 팀 편성에서 먼저 팀을 만들어 주세요.</p>}
			<div class="option-list">{teams.map(x => <button class="option" onClick={() => { up({ team: x.id }); setPick(null); }}>
				<span class="opt-body"><b>{x.name}{x.cheat && <span class="cheat-tag">치트</span>}</b><small class="ct-mons">{x.sets.map(s => <PokeIcon species={s.species} />)}</small></span></button>)}</div></Modal>}
	</Screen>;
}

/** 만들기(t 없음)·고치기. 저장하면 그 트레이너, 지우거나 그만두면 null */
export async function editCustomTrainer(t?: CTrainer): Promise<CTrainer | null> {
	const list = loadCTrainers();
	if (!t && list.length >= CT_MAX) { toast(`커스텀 트레이너는 ${CT_MAX}명까지 만들 수 있어요`); return null; }
	const t0: CTrainer = t || { id: newId(), title: '', name: '', sprite: PLAYER_SPRITES[0].id, team: '', skill: 'n', music: 'battle', lines: { ...CT_LINES } };
	const r = await ask<CTrainer | 'del' | null>(done => <Editor key={t0.id} t0={t0} isNew={!t} done={done} />);
	if (!r) return null;
	if (r === 'del') { saveCTrainers(loadCTrainers().filter(x => x.id !== t0.id)); return null; }
	const cur = loadCTrainers(), i = cur.findIndex(x => x.id === r.id);
	if (i >= 0) cur[i] = r; else cur.push(r);
	saveCTrainers(cur); toast(`${ctLabel(r)} ${t ? '저장했습니다' : '만들었습니다'}`);
	return r;
}
/** 커스텀 메뉴(custom-hub.tsx)가 화면 안에서 바로 쓰는 편집기: t0 없으면 새로 만들기 */
export function CTrainerEditor({ t0, done }: { t0?: CTrainer; done: (r: CTrainer | 'del' | null) => void }) {
	const [init] = useState<CTrainer>(() => t0 || { id: newId(), title: '', name: '', sprite: PLAYER_SPRITES[0].id, team: '', skill: 'n', music: 'battle', lines: { ...CT_LINES } });
	return <Editor t0={init} isNew={!t0} done={r => done(r && r !== 'del' ? r : r === 'del' ? ('del:' + init.id) as any : null)} />;
}
/** 편집 결과를 저장 (지우기 포함) */
export function commitCTrainer(t0: CTrainer | null, r: CTrainer | 'del' | null | string) {
	if (!r) return;
	if (typeof r === 'string') { const id = r.startsWith('del:') ? r.slice(4) : t0?.id; saveCTrainers(loadCTrainers().filter(x => x.id !== id)); return; }
	const cur = loadCTrainers(), i = cur.findIndex(x => x.id === r.id);
	if (i < 0 && cur.length >= CT_MAX) { toast(`커스텀 트레이너는 ${CT_MAX}명까지 만들 수 있어요`); return; }
	if (i >= 0) cur[i] = r; else cur.push(r);
	saveCTrainers(cur); toast(`${ctLabel(r)} ${t0 ? '저장했습니다' : '만들었습니다'}`);
}
export const CTIcon = ({ t }: { t: CTrainer }) => <img class="trainer-icon" src={SPRITE_URL(t.sprite)} onError={trainerImgError} alt="" />;

/** 아케이드 › 커스텀 트레이너: 목록에서 골라 고치기 · 새로 만들기 */
export async function runCustomTrainers() {
	while (true) {
		const list = loadCTrainers();
		const v = await ask<CTrainer | 'new' | null>(r => <Screen top title="커스텀 트레이너" onBack={() => r(null)}>
			<p class="muted small">모습·이름·대사를 정하고 내 팀을 맡긴 나만의 상대입니다. 프리 배틀의 상대 고르기에서 불러 싸울 수 있어요. ({list.length}/{CT_MAX})</p>
			<div class="option-list">
				{list.map(t => <button class="option" onClick={() => r(t)}><span class="opt-icon"><CTIcon t={t} /></span>
					<span class="opt-body"><b>{ctLabel(t)}</b><small>{ctDesc(t)}</small></span><span class="btn small">편집</span></button>)}
				<button class="option" disabled={list.length >= CT_MAX} onClick={() => r('new')}><span class="opt-icon"><b class="ct-plus">＋</b></span>
					<span class="opt-body"><b>커스텀 트레이너 만들기</b><small>모습·이름·대사를 정하고 내 팀을 맡깁니다</small></span></button>
			</div>
			{!list.length && <p class="empty-msg">아직 만든 트레이너가 없습니다.</p>}
		</Screen>);
		if (!v) return;
		await editCustomTrainer(v === 'new' ? undefined : v);
	}
}
