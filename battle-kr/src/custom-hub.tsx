/** 커스텀 — 직접 만드는 것들을 한 곳에: 트레이너 · 포켓몬 · 메가진화 · 특성 · 기술 · 그림
 *  메뉴: 아케이드 › 커스텀 (runCustomHub) · 치트 팀 편집의 「커스텀」 버튼 (CustomHub 를 그대로 띄움).
 *  각 편집 화면은 원래 있던 것(custom-trainers.tsx · ui/teambuilder.tsx · ui/user-sprites.tsx)을 그대로 쓰고, 메가진화 편집(CMegaEditor)만 여기 있음. */
import { h, Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { ask, Screen, Modal, toast, confirmBox, MiniSprite, Sprite, TypeBadge, ItemIcon } from './ui/core';
import { RAW, ALL_TYPES, STATS, STAT_SHORT, abilityKo, abilityDesc, itemDesc, moveData, speciesKo, spriteId, toID } from './data';
import { loadCTrainers, CT_MAX, ctLabel, ctDesc, CTIcon, CTrainerEditor, commitCTrainer, type CTrainer } from './custom-trainers';
import { loadFakemon, newFakemon, FAKEMON_MAX, type Fakemon } from './fakemon';
import { loadCAbilities, newCAbility, CAB_MAX, type CAbility } from './custom-ability';
import { loadCMoves, newCMove, CMOVE_MAX, type CMove } from './custom-move';
import { loadCMegas, saveCMegas, newCMega, deleteCMega, megasOf, canMegaBase, cmegaBaseStats, CMEGA_MAX, CMEGA_PER, CMEGA_BONUS, type CMega } from './custom-mega';
import { FakemonEditor, CMoveEditor, CAbilityEditor, CItemEditor, SpeciesPicker, AbilityPicker } from './ui/teambuilder';
import { loadCItems, newCItem, CITEM_ON, CITEM_MAX, IBASE_MAX, type CItem } from './custom-item';
import { UserSpritesModal } from './ui/user-sprites';
import { getUserSprite, listUserSprites, makeUserSprite, putUserSprites, removeUserSprite } from './user-sprites';

export type HubTab = 'trainer' | 'mon' | 'mega' | 'ability' | 'move' | 'item' | 'sprite';
const TABS: [HubTab, string][] = [['trainer', '트레이너'], ['mon', '포켓몬'], ['mega', '메가진화'], ['ability', '특성'], ['move', '기술'], ...(CITEM_ON ? [['item', '도구'] as [HubTab, string]] : []), ['sprite', '그림']];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** 내 그림으로 바꾼 기존 포켓몬 (커스텀 포켓몬·커스텀 메가진화에 넣은 그림은 제외) */
const changedSprites = () => [...new Set(listUserSprites().map(k => k.replace(/-back|-shiny/g, '')))].filter(k => !/^(fakemon|custommega)\d+$/.test(k));
function speciesOfSprite(sid: string) { for (const id in RAW.species) if (!(RAW.species[id] as any).fk && !(RAW.species[id] as any).cm && spriteId(id) === sid) return id; return sid; }

/** 커스텀 메가진화 만들기·고치기 */
export function CMegaEditor({ m: m0, onBack }: { m: CMega; onBack: () => void }) {
	const isNew = !loadCMegas().some(x => x.id === m0.id);
	const [m, setM] = useState<CMega>(() => JSON.parse(JSON.stringify(m0)));
	const [pick, setPick] = useState<'look' | 'ab' | null>(null), [, bump] = useState(0);
	const up = (p: Partial<CMega>) => setM({ ...m, ...p });
	const base: any = RAW.species[m.base], b0 = cmegaBaseStats(m.base), baseTotal = sum(b0), cap = baseTotal + CMEGA_BONUS;
	const bs = m.bs.slice(); bs[0] = b0[0];
	const total = sum(bs), left = cap - total;
	const mineF = getUserSprite(m.id), mineB = getUserSprite(m.id + '-back');
	const look: any = RAW.species[m.look];
	const setStat = (i: number, v: number) => {
		v = Math.max(1, Math.min(255, Math.round(v) || 1));
		if (!m.free) v = Math.min(v, bs[i] + Math.max(0, left));   // 합계 +100 안에서만
		const n = bs.slice(); n[i] = v; up({ bs: n });
	};
	const cancel = async () => { if (isNew) { if (mineF) await removeUserSprite(m.id); if (mineB) await removeUserSprite(m.id + '-back'); } onBack(); };
	const done = () => {
		const n = m.n.trim().slice(0, 12), stone = m.stone.trim().slice(0, 12);
		if (!n) { toast('메가진화 이름을 넣어 주세요'); return; }
		if (!stone) { toast('메가스톤 이름을 넣어 주세요'); return; }
		if (!m.free && total > cap) { toast(`종족값 합계가 ${cap}을 넘습니다 (제한을 풀거나 줄여 주세요)`); return; }
		const list = loadCMegas(), i = list.findIndex(x => x.id === m.id), g = { ...m, n, stone, bs };
		if (i >= 0) list[i] = g; else list.push(g);
		saveCMegas(list); toast(`${n}${isNew ? ' 만들었습니다' : ' 저장했습니다'}`); onBack();
	};
	const del = async () => {
		if (!(await confirmBox('커스텀 메가진화 지우기', `${m.n} — 이 메가스톤(${m.stone})을 쥔 포켓몬에서는 도구가 빠집니다.\n정말 지울까요?`, '지운다', '그만두기'))) return;
		await removeUserSprite(m.id); await removeUserSprite(m.id + '-back'); deleteCMega(m.id); onBack();
	};
	const addImg = (back: boolean) => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.appendChild(inp);
		inp.onchange = async () => { const file = inp.files?.[0]; inp.remove(); if (!file) return; try { await putUserSprites({ [m.id + (back ? '-back' : '')]: await makeUserSprite(file) }); bump(x => x + 1); } catch (e: any) { toast(e?.message || '그림을 읽지 못했습니다'); } };
		inp.click(); };
	const lookCell = (back: boolean) => { const own = back ? mineB : mineF, shown = own || (back ? mineF : null);
		return <div class="mk-look"><div class="fk-pic">{shown ? <img src={shown.src} alt="" /> : <Sprite species={m.look} gen={9} size={96} anim={false} back={back} />}</div>
			<b>{back ? '뒷모습' : '앞모습'}</b><small class="muted">{own ? '넣은 그림' : shown ? '앞모습 그림' : `${look?.n || ''}의 모습`}</small>
			{own ? <button class="btn small" onClick={async () => { await removeUserSprite(m.id + (back ? '-back' : '')); bump(x => x + 1); }}>그림 빼기</button> : <button class="btn small" onClick={() => addImg(back)}>그림 넣기</button>}</div>; };
	const tog = (t: string) => { const has = m.t.includes(t); up({ t: has ? (m.t.length > 1 ? m.t.filter(x => x !== t) : m.t) : m.t.length < 2 ? [...m.t, t] : [m.t[0], t] }); };
	if (pick === 'look') return <SpeciesPicker gen={9} exclude={[]} pickBo title="모습을 빌릴 포켓몬" onBack={() => setPick(null)} onPick={id => { if ((RAW.species[id] as any)?.fk) { toast('기존 포켓몬의 모습만 빌릴 수 있어요'); return; } up({ look: id }); setPick(null); }} />;
	return <Screen top title={isNew ? '커스텀 메가진화 만들기' : '커스텀 메가진화'} onBack={cancel} right={!isNew ? <button class="btn small danger" onClick={del}>삭제</button> : undefined}>
		<h3 class="sec">대상 포켓몬</h3>
		<div class="mg-base"><MiniSprite species={m.base} gen={9} size={48} />
			<span class="grow"><b>{base.n}</b><small class="muted">{(base.g[9].t as string[]).map(t => <TypeBadge type={t} small />)} 합계 {baseTotal} · {base.fk ? '커스텀 포켓몬' : '기존 포켓몬'}</small></span></div>
		<div class="fk-head fk-head2">
			<div class="mg-names"><label class="field-label">메가진화 이름<input value={m.n} maxLength={12} onInput={e => up({ n: (e.target as HTMLInputElement).value })} /></label>
				<label class="field-label">메가스톤 이름<input value={m.stone} maxLength={12} onInput={e => up({ stone: (e.target as HTMLInputElement).value })} /></label></div>
			<div class="mk-looks">{lookCell(false)}{lookCell(true)}</div>
			<button class="btn fk-borrow" onClick={() => setPick('look')}>모습 빌리기 <small class="muted">메가진화·배틀 중 모습도 가능</small></button>
		</div>
		<h3 class="sec">타입 <small class="muted">두 개까지</small></h3>
		<div class="type-filter fk-types">{ALL_TYPES.filter(t => t !== 'Stellar').map(t => <button class={m.t.includes(t) ? 'on' : ''} onClick={() => tog(t)}><TypeBadge type={t} small /></button>)}</div>
		<h3 class="sec">종족값 <small class={!m.free && left < 0 ? 'bad' : 'muted'}>합계 {total} ({base.n} {baseTotal} <b class={total >= baseTotal ? 'mg-up' : 'mg-dn'}>{total >= baseTotal ? '+' : ''}{total - baseTotal}</b>){!m.free && ` · 남은 ${left}`}</small></h3>
		<label class="check opt mg-free"><input type="checkbox" checked={!!m.free} onChange={e => up({ free: (e.target as HTMLInputElement).checked })} />
			<span><b>합계 제한 풀기</b><small>{m.free ? '켜짐: 능력마다 255까지 자유롭게 넣습니다' : `꺼짐: 원래 합계 +${CMEGA_BONUS} 안에서만 나눕니다`}</small></span></label>
		<div class="fk-stats">{STATS.map((k, i) => { const d = bs[i] - b0[i]; return <label class="fk-stat mg-stat"><span>{STAT_SHORT[k]}</span><i>{b0[i]}</i>
			<input type="range" min={1} max={255} value={bs[i]} disabled={i === 0} onInput={e => setStat(i, parseInt((e.target as HTMLInputElement).value, 10))} />
			<input class="fk-num" type="number" min={1} max={255} value={bs[i]} disabled={i === 0} onChange={e => setStat(i, parseInt((e.target as HTMLInputElement).value, 10))} />
			<em class={d > 0 ? 'mg-up' : d < 0 ? 'mg-dn' : ''}>{i === 0 ? '고정' : d > 0 ? `+${d}` : d < 0 ? `${d}` : '±0'}</em></label>; })}</div>
		<h3 class="sec">메가진화 뒤 특성</h3>
		<button class="pick-row" onClick={() => setPick('ab')}><span class="pick-name">{abilityKo(m.ab)}<small class="muted block">{abilityDesc(m.ab)}</small></span><span class="btn small">바꾸기</span></button>
		<h3 class="sec">일반 트레이너가 사용</h3>
		<label class="check opt"><input type="checkbox" checked={!!m.ai} onChange={e => up({ ai: (e.target as HTMLInputElement).checked })} />
			<span><b>{m.ai ? '켜짐' : '꺼짐'}</b><small>치트 팀으로 도전할 때, 일반 상대의 {base.n}도 이 메가스톤을 쥐고 나올 수 있습니다</small></span></label>
		<p class="muted small">HP 는 메가진화해도 변하지 않습니다. 치트 팀에서 {base.n}에게 「{m.stone || '메가스톤'}」을 쥐여 주면 배틀 중 메가진화합니다. 그림을 넣지 않은 쪽은 빌린 포켓몬의 모습이 나옵니다.</p>
		<button class="btn big primary" onClick={done}>{isNew ? '만들기' : '저장'}</button>
		{pick === 'ab' && <Modal title="메가진화 뒤 특성" onClose={() => setPick(null)}><AbilityPicker onPick={a => { up({ ab: a }); setPick(null); }} /></Modal>}
	</Screen>;
}
/** 대상 포켓몬을 골라 새 메가진화를 시작 (한도 확인). 만들 수 없으면 알림 뒤 null */
export function startCMega(base: string): CMega | null {
	const id = toID(base);
	if (!canMegaBase(id)) { toast('이 모습은 메가진화의 대상이 될 수 없어요'); return null; }
	if (loadCMegas().length >= CMEGA_MAX) { toast(`커스텀 메가진화는 ${CMEGA_MAX}개까지 만들 수 있어요`); return null; }
	if (megasOf(id).length >= CMEGA_PER) { toast(`${speciesKo(id)}의 커스텀 메가진화는 ${CMEGA_PER}개까지예요`); return null; }
	return newCMega(id);
}

type Edit = { k: 'trainer'; v: CTrainer | null } | { k: 'mon'; v: Fakemon } | { k: 'mega'; v: CMega } | { k: 'megaBase' } | { k: 'ability'; v: CAbility } | { k: 'move'; v: CMove } | { k: 'item'; v: CItem } | { k: 'sprite'; v: string | null };
const Row = ({ icon, title, desc, onClick, btn = '편집' }: { icon: any; title: any; desc: any; onClick: () => void; btn?: string }) =>
	<button class="option" onClick={onClick}><span class="opt-icon hub-ic">{icon}</span><span class="opt-body"><b>{title}</b><small>{desc}</small></span><span class="btn small">{btn}</span></button>;
const Add = ({ title, desc, onClick, disabled }: { title: string; desc: string; onClick: () => void; disabled?: boolean }) =>
	<button class="option" disabled={disabled} onClick={onClick}><span class="opt-icon"><b class="ct-plus">＋</b></span><span class="opt-body"><b>{title}</b><small>{desc}</small></span></button>;
import { exportTrainers, importTrainers } from './trainer-pack';
import { pickFiles } from './ui/user-sprites';

export function CustomHub({ onBack, tab0 = 'trainer' }: { onBack: () => void; tab0?: HubTab }) {
	const [tab, setTab] = useState<HubTab>(tab0);
	const [ed, setEd] = useState<Edit | null>(null), [, bump] = useState(0);
	const back = () => { setEd(null); bump(x => x + 1); };
	const [busy, setBusy] = useState('');
	const pack = async (f: () => Promise<string>) => { setBusy('처리하는 중…'); try { toast(await f()); } catch (e: any) { toast(String(e?.message || e)); } setBusy(''); bump(x => x + 1); };
	if (ed?.k === 'trainer') return <CTrainerEditor key={ed.v?.id || 'new'} t0={ed.v || undefined} done={r => { commitCTrainer(ed.v, r); back(); }} />;
	if (ed?.k === 'mon') return <FakemonEditor f={ed.v} onBack={back} />;
	if (ed?.k === 'mega') return <CMegaEditor m={ed.v} onBack={back} />;
	if (ed?.k === 'megaBase') return <SpeciesPicker gen={9} exclude={[]} cheat title="메가진화할 포켓몬" onBack={back} onPick={id => { const m = startCMega(id); if (m) setEd({ k: 'mega', v: m }); }} />;
	if (ed?.k === 'ability') return <Screen top title="커스텀 특성" onBack={back}><CAbilityEditor a={ed.v} onDone={back} /></Screen>;
	if (ed?.k === 'item') return <Screen top title="커스텀 도구" onBack={back}><CItemEditor it={ed.v} onDone={back} /></Screen>;
	if (ed?.k === 'move') return <Screen top title="커스텀 기술" onBack={back}><CMoveEditor m={ed.v} gen={9} onDone={back} /></Screen>;
	const trainers = loadCTrainers(), mons = loadFakemon(), megas = loadCMegas(), abs = loadCAbilities(), mvs = loadCMoves(), sprs = changedSprites(), its = loadCItems();
	const count: { [k in HubTab]: number } = { trainer: trainers.length, mon: mons.length, mega: megas.length, ability: abs.length, move: mvs.length, sprite: sprs.length, item: its.length };
	return <Screen top title="커스텀" onBack={onBack}>
		<div class="hub-tabs">{TABS.map(([k, l]) => <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<small>{count[k]}</small></button>)}</div>
		{tab === 'trainer' && <>
			<p class="muted small">모습·이름·대사를 정하고 내 팀을 맡긴 나만의 상대입니다. 프리 배틀과 배틀타워에 나옵니다. ({trainers.length}/{CT_MAX})</p>
			<div class="option-list">{trainers.map(t => <Row icon={<CTIcon t={t} />} title={ctLabel(t)} desc={ctDesc(t)} onClick={() => setEd({ k: 'trainer', v: t })} />)}
				<Add title="커스텀 트레이너 만들기" desc="모습·이름·대사를 정하고 내 팀을 맡깁니다" disabled={trainers.length >= CT_MAX} onClick={() => setEd({ k: 'trainer', v: null })} /></div>
			<h3 class="sec">묶음 파일 <small class="muted">이름·대사·쓰는 모습 그림</small></h3>
			<div class="hub-pack">
				<button class="btn" disabled={!!busy || !trainers.length} onClick={() => pack(async () => { const [n, no] = await exportTrainers(); return `트레이너 ${n}명을 zip 으로 저장했습니다` + (no.length ? ` (그림을 못 담음: ${no.join(', ')})` : ''); })}>⬇ 내보내기</button>
				<button class="btn" disabled={!!busy || trainers.length >= CT_MAX} onClick={() => pack(async () => { const [f] = await pickFiles('.zip,application/zip', false); if (!f) return '취소했습니다'; const [n, sk] = await importTrainers(f); return `트레이너 ${n}명을 불러왔습니다` + (sk ? ` (자리가 없어 ${sk}명 건너뜀)` : '') + ' — 팀을 맡겨 주세요'; })}>⬆ 불러오기</button>
			</div>
			<p class="muted small">{busy || '저장된 커스텀 트레이너의 직함·이름·대사와 지금 쓰는 모습 그림을 zip 하나로 받습니다(trainers.json + images/). 팀은 담기지 않아, 불러온 트레이너에게는 내 팀을 다시 맡겨야 합니다.'}</p></>}
		{tab === 'mon' && <>
			<p class="muted small">이름·타입·종족값·특성·모습을 정한 나만의 포켓몬입니다. 치트 팀에서 쓸 수 있고, 「일반 트레이너가 사용」을 켜면 상대도 씁니다. ({mons.length}/{FAKEMON_MAX})</p>
			<div class="option-list">{mons.map(f => <Row icon={<MiniSprite species={f.id} gen={9} size={40} />} title={<>{f.n}{f.ai && !!f.sets?.length && <i class="tag-cu">상대도 사용</i>}</>}
				desc={<>{f.t.map(t => <TypeBadge type={t} small />)} 합계 {sum(f.bs)} · {abilityKo(f.ab)}</>} onClick={() => setEd({ k: 'mon', v: f })} />)}
				<Add title="커스텀 포켓몬 만들기" desc="이름·타입·종족값·특성·모습을 정합니다" disabled={mons.length >= FAKEMON_MAX} onClick={() => setEd({ k: 'mon', v: newFakemon() })} /></div></>}
		{tab === 'mega' && <>
			<p class="muted small">기존 포켓몬이나 커스텀 포켓몬에게 새 메가진화를 줍니다. 포켓몬마다 {CMEGA_PER}개까지 — 이미 메가진화가 있는 포켓몬도 {CMEGA_PER}개 더 만들 수 있어요. 치트 팀에서 전용 메가스톤을 쥐여 주면 배틀 중 메가진화합니다. ({megas.length}/{CMEGA_MAX})</p>
			<div class="option-list">{megas.map(m => <Row icon={<span class="mg-pair"><MiniSprite species={m.base} gen={9} size={40} /><i class="mg-arrow" /><MiniSprite species={m.id} gen={9} size={40} /></span>}
				title={<>{m.n}<i class="tag-cu">{m.stone}</i></>} desc={<>{m.t.map(t => <TypeBadge type={t} small />)} 합계 {sum(m.bs.map((v, i) => i ? v : cmegaBaseStats(m.base)[0]))} · {abilityKo(m.ab)}{m.ai ? ' · 상대도 사용' : ''}</>} onClick={() => setEd({ k: 'mega', v: m })} />)}
				<Add title="커스텀 메가진화 만들기" desc="대상 포켓몬을 고르고 타입·종족값·특성·모습을 정합니다" disabled={megas.length >= CMEGA_MAX} onClick={() => setEd({ k: 'megaBase' })} /></div></>}
		{tab === 'ability' && <>
			<p class="muted small">「언제 · 조건 → 무엇을」 규칙으로 만드는 특성입니다. 치트 팀의 포켓몬, 커스텀 포켓몬·메가진화에 줄 수 있어요. ({abs.length}/{CAB_MAX})</p>
			<div class="option-list">{abs.map(a => <Row icon={<b class="hub-star">★</b>} title={a.n} desc={abilityDesc(a.id)} onClick={() => setEd({ k: 'ability', v: a })} />)}
				<Add title="커스텀 특성 만들기" desc="기존 특성을 가져와 합치거나 효과를 조합합니다" disabled={abs.length >= CAB_MAX} onClick={() => setEd({ k: 'ability', v: newCAbility() })} /></div></>}
		{tab === 'move' && <>
			<p class="muted small">타입·분류·위력·추가 효과를 정한 기술입니다. 치트 팀의 포켓몬에게 가르칠 수 있어요. ({mvs.length}/{CMOVE_MAX})</p>
			<div class="option-list">{mvs.map(c => { const d = moveData(c.id, 9); return <Row icon={d ? <TypeBadge type={d.type} small /> : null} title={c.n} desc={d ? `${d.category === 'Status' ? '변화' : d.category === 'Physical' ? '물리' : '특수'}${d.category === 'Status' ? '' : ` · 위력 ${d.basePower || '—'}`} · 명중 ${d.accuracy || '—'} · ${d.desc}` : ''} onClick={() => setEd({ k: 'move', v: c })} />; })}
				<Add title="커스텀 기술 만들기" desc="기존 기술을 바탕으로 고치거나 새로 정합니다" disabled={mvs.length >= CMOVE_MAX} onClick={() => setEd({ k: 'move', v: newCMove() })} /></div></>}
		{tab === 'item' && <>
			<p class="muted small">기존 도구를 바탕으로 최대 {IBASE_MAX}개까지 효과를 합친 도구입니다. 치트 팀의 포켓몬에게 지니게 할 수 있어요. ({its.length}/{CITEM_MAX})</p>
			<div class="option-list">{its.map(c => <Row icon={<ItemIcon item={c.id} />} title={c.n} desc={itemDesc(c.id)} onClick={() => setEd({ k: 'item', v: c })} />)}
				<Add title="커스텀 도구 만들기" desc="기존 도구를 가져와 합칩니다" disabled={its.length >= CITEM_MAX} onClick={() => setEd({ k: 'item', v: newCItem() })} /></div></>}
		{tab === 'sprite' && <>
			<p class="muted small">기존 포켓몬의 그림을 내 그림으로 바꿉니다. 앞모습·뒷모습(색이 다른 모습도)을 따로 넣을 수 있고, 배틀·팀 화면에 모두 적용돼요.</p>
			<div class="option-list">{sprs.map(sid => { const id = speciesOfSprite(sid); return <Row icon={<span class="mg-pair"><Sprite species={id} gen={9} size={40} anim={false} /><Sprite species={id} gen={9} size={40} anim={false} back /></span>}
				title={RAW.species[id] ? speciesKo(id) : sid} desc={[getUserSprite(sid) && '앞모습', getUserSprite(sid + '-back') && '뒷모습', (getUserSprite(sid + '-shiny') || getUserSprite(sid + '-back-shiny')) && '색이 다른 모습'].filter(Boolean).join(' · ') + ' 넣은 그림'} onClick={() => setEd({ k: 'sprite', v: id })} />; })}
				<Add title="포켓몬 그림 바꾸기" desc="포켓몬을 고르고 그림을 넣습니다 · 한꺼번에 내보내기·가져오기" onClick={() => setEd({ k: 'sprite', v: null })} /></div></>}
		{ed?.k === 'sprite' && <UserSpritesModal initial={ed.v || undefined} onClose={back} />}
	</Screen>;
}
/** 아케이드 › 커스텀 */
export async function runCustomHub() { await ask<null>(r => <CustomHub onBack={() => r(null)} />); }
