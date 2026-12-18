/** 팀 편집 */
import { h } from 'preact';
import { useMemo, useState, useRef, useLayoutEffect } from 'preact/hooks';
import { allSpecies, allItems, allNatures, learnset, moveData, speciesData, toID, abilityKo, abilityDesc, itemKo, itemDesc,
	natureKo, moveKo, STAT_KO, STAT_SHORT, STATS, RAW, speciesKo, nickKo, isNick, HP_TYPES, hpBase, ALL_TYPES, typeKo, fixedTera, megaStonesFor, allBalls, type Gen, type StatID } from '../data';
import { typeEff } from './calc';
import { randomSetFor, applySpread, randomTeam, normalizeSP, fillSP, cheatSP, spOf, spToEv, evToSp, SP_MAX, SP_TOTAL, evDisplay, fmtSP, evsFor510, type PSet } from '../sets';
import { ruleById, teamRuleWarnings } from '../rules';
import { loadSettings } from '../store';
import { loadTeams, saveTeams, upsertTeam, deleteTeam, newId, load, save, type SavedTeam } from '../store';
import { Screen, Sprite, MiniSprite, TypeBadge, Modal, toast, confirmBox, ItemIcon, CatIcon, dragSort, moved } from './core';
import { SetCard } from './screens';
import { loadFakemon, saveFakemon, newFakemon, deleteFakemon, fakemonUses, isFakemon, FAKEMON_MAX, FK_SETS, FK_LEGEND_BST, type Fakemon } from '../fakemon';
import { megasOf, CMEGA_PER, stoneIdOf, type CMega } from '../custom-mega';
import { CustomHub, CMegaEditor, startCMega } from '../custom-hub';
import { loadCItems, saveCItems, newCItem, ibasesOf, canBaseItem, autoItemDesc, CITEM_ON, CITEM_MAX, IBASE_MAX, type CItem } from '../custom-item';
import { loadCAbilities, saveCAbilities, newCAbility, newRule, autoDesc, whenText, whatText, effDef, EFFECTS, WHENS, FLAGS, EFFS, CATS, HPS, STATUSES, WEATHERS, TERRAINS, STATS as CSTATS, BATTLE_STATS, CAB_MAX, RULE_MAX, BASE_MAX, basesOf, canBase, type CAbility, type CRule, type When } from '../custom-ability';
import { loadCMoves, saveCMoves, newCMove, newMFx, mfxDef, mfxText, autoMoveDesc, tidyMove, MFX, TARGETS, MOVE_FLAGS, CMOVE_MAX, MFX_MAX, canBaseMove, fromBase, baseTargetLocked, type CMove, type MFx } from '../custom-move';
import { makeUserSprite, putUserSprites, removeUserSprite, getUserSprite } from '../user-sprites';

// 초성 검색
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function chosung(s: string) {
	let out = '';
	for (const ch of s) {
		const c = ch.charCodeAt(0);
		out += c >= 0xAC00 && c <= 0xD7A3 ? CHO[Math.floor((c - 0xAC00) / 588)] : ch;
	}
	return out;
}
export function matches(query: string, ...names: string[]) {
	const q = query.trim().toLowerCase().replace(/\s/g, '');
	if (!q) return true;
	const isCho = /^[ㄱ-ㅎ]+$/.test(q);
	// 숫자만 넣으면 도감 번호로도 찾음 (이름 대신 넘겨받은 숫자 문자열과 같을 때)
	if (/^\d+$/.test(q) && names.some(n => /^\d+$/.test(n) && +n === +q)) return true;
	return names.some(n => {
		if (/^\d+$/.test(n)) return false;
		const nn = n.toLowerCase().replace(/\s/g, '');
		if (nn.includes(q) || toID(n).includes(toID(q) || '\u0000')) return true;
		return isCho && chosung(nn).includes(q);
	});
}

export function newSet(species: string, gen: Gen): PSet {
	// 커스텀 포켓몬: 배우는 기술표가 없으니 빈 세트로 시작 (치트 팀에서 기술을 직접 고름)
	if (isFakemon(species)) { const f: any = speciesData(species, gen); const flat = (v: number) => Object.fromEntries(STATS.map(k => [k, v])) as any;
		return { name: '', species: f.en, item: '', ability: f.ab[0], moves: ['tackle'], nature: 'hardy', evs: flat(0), ivs: flat(31), level: 50, teraType: f.t[0] }; }
	return randomSetFor(species, gen, 50);
}

/** 팀 목록 */
export function TeamList({ onBack, onEdit }: { onBack: () => void; onEdit: (t: SavedTeam) => void }) {
	const [teams, setTeams] = useState(loadTeams());
	/** 팀 이름·포켓몬 이름으로 찾기 (찾는 동안에는 순서 끌기를 쉼 — 보이는 순서와 저장 순서가 달라서) */
	const [q, setQ] = useState('');
	const hit = (t: SavedTeam) => matches(q, t.name, ...t.sets.map(x => speciesKo(x.species)));
	const create = (gen: Gen, random: boolean, cheat = false) => {
		const t: SavedTeam = { id: newId(), name: cheat ? `치트 팀 ${teams.filter(x => x.cheat).length + 1}` : `팀 ${teams.length + 1}`, gen,
			sets: random ? randomTeam({ gen, size: 6, minBst: 470 }) : [], updated: Date.now(), ...(cheat ? { cheat: true } : {}) };
		upsertTeam(t);
		onEdit(t);
	};
	/** 팀 순서: 저장된 순서를 바꿈 (위로·아래로, 이름순·최근 고친 순) */
	const reorder = (list: SavedTeam[]) => { saveTeams(list); setTeams(loadTeams()); };
	return <Screen title="팀 편집" onBack={onBack}>
		<div class="team-new">
			<button class="btn primary" onClick={() => create(9, false)}>+ 새 팀</button>
			<button class="btn ghost" onClick={() => create(9, true)}>🎲 추천 팀</button>
			<button class="btn ghost" onClick={() => create(9, false, true)}>🃏 치트 팀</button>
		</div>
		<p class="muted small">치트 팀: 아무 기술·특성이나 넣고 능력 포인트 제한(합계 66) 없이 만들 수 있어요. 각 배틀 모드의 형식 선택 화면에서 ‘치트 팀 허용’을 켜면 쓸 수 있고, 전적에 남지 않습니다.</p>
		<ImportBox onImported={() => setTeams(loadTeams())} />
		{!teams.length && <p class="empty-msg">아직 팀이 없습니다. 새 팀을 만들거나 추천팀을 받아 보세요.</p>}
		{teams.length > 1 && <input class="search" placeholder="팀 이름·포켓몬으로 찾기 (초성 가능)" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />}
		{teams.length > 1 && q.trim() && !teams.some(hit) && <p class="empty-msg">맞는 팀이 없습니다.</p>}
		{teams.length > 1 && <div class="team-sort"><span>순서</span>
			<button class="btn small ghost" onClick={() => reorder(teams.slice().sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })))}>이름순</button>
			<button class="btn small ghost" onClick={() => reorder(teams.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)))}>최근 고친 순</button><small class="drag-hint">팀을 꾹 눌러 끌면 순서를 바꿀 수 있어요</small></div>}
		<div class="card-list">
			{teams.map((t, ti) => !hit(t) ? null : <div class="team-row clickable" key={t.id} onClick={() => onEdit(t)} {...dragSort('teams', ti, (a, b) => reorder(moved(teams, a, b)), !q.trim())}>
				<div class="team-row-head"><b>{t.name}</b>{t.cheat && <span class="cheat-tag">치트</span>}<span class="muted">{t.sets.length}/6</span>
					<button class="btn small" onClick={e => { e.stopPropagation(); upsertTeam({ ...JSON.parse(JSON.stringify(t)), id: newId(), name: t.name + ' 복사본' }); setTeams(loadTeams()); toast('팀을 복제했습니다'); }}>복제</button></div>
				<div class="preview-row">{t.sets.map(s => <MiniSprite species={s.species} gen={t.gen} size={40} shiny={s.shiny} />)}</div>
			</div>)}
		</div>
	</Screen>;
}

/** 쇼다운 텍스트 가져오기 (영문/한글 이름 모두) */
const KO_LOOKUP: { [ko: string]: string } = {};
function koLookup(name: string): string {
	if (!Object.keys(KO_LOOKUP).length) {
		for (const table of [RAW.species, RAW.moves, RAW.items, RAW.abilities, RAW.natures] as any[]) {
			for (const id in table) KO_LOOKUP[table[id].n.replace(/\s/g, '')] = id;
		}
	}
	const k = name.trim().replace(/\s/g, '');
	return KO_LOOKUP[k] || toID(name);
}
export function importText(text: string, gen: Gen): PSet[] {
	const sets: PSet[] = [];
	for (const block of text.split(/\n\s*\n/)) {
		const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
		if (!lines.length) continue;
		let [first, item] = lines[0].split('@').map(s => s.trim());
		let species = first;
		let gender = '';
		const gm = /^(.*?)\s*\(([MF])\)$/.exec(first);
		if (gm) { first = gm[1].trim(); gender = gm[2]; species = first; }
		// 이름에 괄호가 들어간 포켓몬(불비달마(가라르), 로토무(워시로토무) 등): 줄 전체가 포켓몬 이름이면 그대로,
		// 아니면 「닉네임 (포켓몬)」 — 포켓몬 이름 안의 괄호 때문에 '(' 마다 나눠 보며 뒤쪽이 포켓몬 이름인 곳을 찾음
		let nick = '';
		const isSp = (x: string) => !!speciesData(koLookup(x), gen);
		if (!isSp(first) && first.endsWith(')')) {
			for (let i = first.indexOf('('); i >= 0; i = first.indexOf('(', i + 1)) {
				// 안쪽 괄호에서 자르면 닫는 괄호가 하나 남으므로 그것도 떼어 봄
				const inner = [first.slice(i + 1, -1).trim(), first.slice(i + 1, -1).replace(/\)\s*$/, '').trim()].find(isSp);
				if (inner) { species = inner; nick = first.slice(0, i).replace(/\([^()]*$/, '').trim(); break; }
			}
		}
		const sid = koLookup(species);
		const sd = speciesData(sid, gen);
		if (!sd) continue;
		const set: PSet = {
			name: nick && toID(nick) !== sid && nick !== nickKo(sid) ? nick.slice(0, 12) : nickKo(sid), species: sd.en, item: item ? koLookup(item) : '', ability: sd.ab[0], moves: [], nature: 'serious',
			evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, level: 50,
		};
		if (gender) set.gender = gender;
		for (const l of lines.slice(1)) {
			if (/^(Ability|특성):/i.test(l)) set.ability = koLookup(l.split(':')[1]);
			else if (/^(EVs|노력치|SPs?|능력 ?포인트):/i.test(l) || /^(IVs|개체값):/i.test(l)) {
				const isSp = /^(SPs?|능력 ?포인트)/i.test(l);
				const target = /^(EVs|노력치)/i.test(l) || isSp ? set.evs : set.ivs;
				for (const part of l.split(':')[1].split('/')) {
					const m = /(\d+)\s*(.+)/.exec(part.trim());
					if (!m) continue;
					const key = { hp: 'hp', atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe', 공격: 'atk', 방어: 'def', 특공: 'spa', 특방: 'spd', 스피드: 'spe', 특수공격: 'spa', 특수방어: 'spd' }[toID(m[2]) || m[2].trim()] as StatID;
					if (key) target[key] = isSp ? spToEv(parseInt(m[1], 10)) : parseInt(m[1], 10);
				}
			} else if (/Nature$/i.test(l) || /성격$/.test(l)) set.nature = koLookup(l.replace(/\s*(Nature|성격)$/i, ''));
			else if (l.startsWith('-')) {
				const mid = koLookup(l.slice(1).replace(/\[.*\]/, ''));
				if (moveData(mid, gen)) set.moves.push(mid);
			} else if (/^Shiny: Yes/i.test(l) || /^색이 다른: 예/.test(l)) set.shiny = true;
			else if (/^Gigantamax: Yes/i.test(l) || /^거다이맥스: 예/.test(l)) set.gigantamax = true;
			else if (/^(Ball|볼):/i.test(l)) { const b = koLookup(l.split(':')[1]); if (RAW.items[b]?.ball) set.pokeball = b; }
			else if (/^(Tera ?Type|테라타입):/i.test(l)) { const t = l.split(':')[1].trim(); set.teraType = ALL_TYPES.find(x => x.toLowerCase() === t.toLowerCase() || typeKo(x) === t) || set.teraType; }
		}
		if (!set.moves.length) continue;
		// 본가 노력치(합계 510)를 꽉 채운 세트(예: 252/252/4 = 65포인트)는 챔피언스의 남는 1포인트를 4를 준 능력에 더함 (→ 32/32/2)
		const evSum = Object.values(set.evs).reduce((a, v) => a + (v || 0), 0);
		if (evSum >= 508 && evSum <= 510) { fillSP(set); sets.push(set); continue; }
		sets.push(normalizeSP(set));
	}
	return sets.slice(0, 6);
}
export function exportText(sets: PSet[]) {
	return sets.map(s => {
		const nick = isNick(s.name, s.species) ? `${s.name} (${speciesKo(s.species)})` : speciesKo(s.species);
		const lines = [`${nick}${s.gender ? ` (${s.gender})` : ''}${s.item ? ' @ ' + itemKo(s.item) : ''}`, `특성: ${abilityKo(s.ability)}`,
			evDisplay() ? `노력치: ${(() => { const e = evsFor510(spOf(s)); return STATS.filter(k => e[k]).map(k => `${e[k]} ${STAT_SHORT[k]}`).join(' / '); })()}`
				: `능력 포인트: ${(() => { const p = spOf(s); return STATS.filter(k => p[k]).map(k => `${p[k]} ${STAT_SHORT[k]}`).join(' / '); })()}`,
			`${natureKo(s.nature)} 성격`, `테라타입: ${typeKo(fixedTera(s.species) || s.teraType || speciesData(toID(s.species), 9)?.t[0] || 'Normal')}`,
			...(s.gigantamax ? ['거다이맥스: 예'] : []), ...(s.pokeball && s.pokeball !== 'pokeball' ? [`볼: ${itemKo(s.pokeball)}`] : []), ...(s.shiny ? ['색이 다른: 예'] : []), ...s.moves.map(m => `- ${moveData(m, 5)?.name || m}`)];
		return lines.join('\n');
	}).join('\n\n');
}

function ImportBox({ onImported }: { onImported: () => void }) {
	const [open, setOpen] = useState(false);
	const [text, setText] = useState('');
	const gen: Gen = 9;
	if (!open) return <button class="btn ghost small" onClick={() => setOpen(true)}>텍스트로 팀 가져오기</button>;
	return <Modal title="팀 가져오기" onClose={() => setOpen(false)}>
		<p class="muted">쇼다운 형식(영어/한글 이름) 텍스트를 붙여 넣으세요.</p>
		<textarea rows={10} value={text} onInput={e => setText((e.target as HTMLTextAreaElement).value)}
			placeholder={'한카리아스 @ 구애스카프\n특성: 모래숨기\n능력 포인트: 32 공격 / 2 HP / 32 스피드\n명랑 성격\n- 역린\n- 지진\n- 스톤에지\n- 불꽃엄니'} />
		<div class="row end">
			<button class="btn primary" onClick={() => {
				const sets = importText(text, gen);
				if (!sets.length) { toast('읽을 수 있는 포켓몬이 없습니다'); return; }
				upsertTeam({ id: newId(), name: '가져온 팀', gen, sets, updated: Date.now() });
				toast(`${sets.length}마리를 가져왔습니다`);
				setOpen(false); onImported();
			}}>가져오기</button>
		</div>
	</Modal>;
}

/** 팀 하나 편집 */
export function TeamEditor({ team: initial, onBack }: { team: SavedTeam; onBack: () => void }) {
	const [team, setTeam] = useState<SavedTeam>(JSON.parse(JSON.stringify(initial)));
	const [editing, setEditing] = useState<number | null>(null);
	const [adding, setAdding] = useState(false);
	const [exportOpen, setExportOpen] = useState(false);
	const [importOpen, setImportOpen] = useState(false);
	const [importText2, setImportText2] = useState('');
	const [hub, setHub] = useState(false);
	const commit = (t: SavedTeam) => { setTeam(t); upsertTeam(t); };
	const g = team.gen;

	if (hub) return <CustomHub tab0="mon" onBack={() => setHub(false)} />;
	if (adding) {
		// 치트 팀은 같은 포켓몬을 여러 마리 넣을 수 있음 (배틀 때 이름에 번호가 붙음)
		return <SpeciesPicker gen={g} cheat={!!team.cheat} exclude={team.cheat ? [] : team.sets.map(s => toID(s.species))} onBack={() => setAdding(false)}
			onPick={sid => { const t = { ...team, sets: [...team.sets, newSet(sid, g)] }; commit(t); setAdding(false); setEditing(t.sets.length - 1); }} />;
	}
	if (editing !== null && team.sets[editing]) {
		return <SetEditor set={team.sets[editing]} gen={g} cheat={!!team.cheat} onBack={() => setEditing(null)}
			onChange={s => { const sets = team.sets.slice(); sets[editing] = s; commit({ ...team, sets }); }}
			onDelete={() => { commit({ ...team, sets: team.sets.filter((_, i) => i !== editing) }); setEditing(null); }} />;
	}
	return <Screen title={team.name} onBack={onBack} right={<button class="icon-btn" onClick={async () => {
		if (await confirmBox('팀 삭제', `"${team.name}" 팀을 삭제할까요?`, '삭제')) { deleteTeam(team.id); onBack(); }
	}} aria-label="삭제">🗑</button>}>
		<label class="field-label">팀 이름
			<input value={team.name} onInput={e => commit({ ...team, name: (e.target as HTMLInputElement).value })} />
		</label>
		{team.cheat ? <><p class="cheat-note">🃏 치트 팀 — 같은 포켓몬 여러 마리 가능, 기술·특성 제한 없음, 능력 포인트 능력마다 최대 32(합계 제한 없음), 레벨 자유. 배틀 모드에서 ‘치트 팀 허용’을 켜야 쓸 수 있고 전적에 남지 않습니다.</p><button class="btn hub-open" onClick={() => setHub(true)}>🛠 커스텀 <small class="muted">포켓몬·메가진화·특성·기술 만들기</small></button></>
			: <><p class="muted">내셔널 도감 · 레벨 50 · 같은 포켓몬은 1마리씩 · 메가스톤·Z크리스탈 사용 가능</p><TeamWarnings sets={team.sets} /></>}
		<div class="card-list">
			{team.sets.map((s, i) => <div class="drag-wrap" {...dragSort('tsets', i, (a, b) => commit({ ...team, sets: moved(team.sets, a, b) }))}><SetCard set={s} gen={g} onClick={() => setEditing(i)} /></div>)}
		</div>
		{team.sets.length > 1 && <p class="drag-hint">포켓몬을 꾹 눌러 끌면 순서를 바꿀 수 있어요</p>}
		{team.sets.length < 6 && <button class="btn primary big" onClick={() => setAdding(true)}>+ 포켓몬 추가</button>}
		<div class="row wrap">
			<button class="btn ghost" onClick={() => setExportOpen(true)}>텍스트로 내보내기</button>
			{team.sets.length < 6 && <button class="btn ghost" onClick={() => setImportOpen(true)}>텍스트로 추가</button>}
		</div>
		{importOpen && <Modal title="텍스트로 포켓몬 추가" onClose={() => setImportOpen(false)}>
			<p class="muted">쇼다운 형식 텍스트. 빈 줄로 구분하면 여러 마리를 한 번에 추가합니다 (최대 6마리까지).</p>
			<textarea rows={10} value={importText2} onInput={e => setImportText2((e.target as HTMLTextAreaElement).value)} />
			<div class="row end"><button class="btn primary" onClick={() => {
				const sets = importText(importText2, g);
				if (!sets.length) { toast('읽을 수 있는 포켓몬이 없습니다'); return; }
				const room = 6 - team.sets.length;
				const add = sets.slice(0, room);
				commit({ ...team, sets: [...team.sets, ...add] });
				toast(`${add.length}마리를 추가했습니다${sets.length > room ? ` (${sets.length - room}마리는 자리가 없어 제외)` : ''}`);
				setImportOpen(false); setImportText2('');
			}}>추가</button></div>
		</Modal>}
		{team.sets.length > 0 && <TeamAnalysis sets={team.sets} />}
		{exportOpen && <Modal title="내보내기" onClose={() => setExportOpen(false)}>
			<textarea rows={14} readOnly value={exportText(team.sets)} />
			<button class="btn primary" onClick={() => { navigator.clipboard?.writeText(exportText(team.sets)).then(() => toast('복사했습니다'), () => toast('복사 실패')); }}>복사</button>
		</Modal>}
	</Screen>;
}

export function SpeciesPicker({ gen, exclude, onPick, onBack, cheat, title, pickBo }: { gen: Gen; exclude: string[]; onPick: (id: string) => void; onBack: () => void; /** 치트 팀: 커스텀 포켓몬을 만들고 고를 수 있음 */ cheat?: boolean; title?: string; /** 메가진화 같은 배틀 중 모습도 고를 수 있음 (커스텀 포켓몬의 모습 빌리기) */ pickBo?: boolean }) {
	const [q, setQ] = useState('');
	const [fk, setFk] = useState<Fakemon | null>(null), [, bump] = useState(0);
	if (fk) return <FakemonEditor f={fk} onBack={() => { setFk(null); bump(x => x + 1); }} />;
	const fks = cheat ? loadFakemon() : [];
	// 메가진화·원시회귀 같은 배틀 전용 모습(bo)도 목록에 보이지만 고를 수는 없고, 누르면 능력치 창이 열림
	const list = useMemo(() => allSpecies(gen).filter(s => s && (s.ls !== undefined || s.base)), [gen]);
	const [view, setView] = useState<string | null>(null);
	const [type, setType] = useState('');
	const [sort, setSort] = useState<'num' | 'bst' | 'name' | 'spe' | 'atk'>('num');
	const tot = (x: any) => x.bs.reduce((p: number, c: number) => p + c, 0);
	let shown = list.filter(s => s && matches(q, s.n, s.en, String(s.num)) && (!type || s.t.includes(type)));
	if (sort !== 'num') shown = shown.slice().sort((a, b) => sort === 'bst' ? tot(b) - tot(a) : sort === 'spe' ? b!.bs[5] - a!.bs[5] :
		sort === 'atk' ? Math.max(b!.bs[1], b!.bs[3]) - Math.max(a!.bs[1], a!.bs[3]) : a!.n.localeCompare(b!.n, 'ko'));
	shown = shown.slice(0, 150);
	return <Screen top title={title || '포켓몬 고르기'} onBack={onBack}>
		{cheat && <div class="fk-box">
			<h3 class="sec">🃏 커스텀 포켓몬 <small class="muted">{fks.length}/{FAKEMON_MAX}</small></h3>
			{fks.map(f => <div class="fk-row"><button class="pick-row" onClick={() => onPick(f.id)}>
				<MiniSprite species={f.id} gen={gen} size={40} />
				<span class="pick-name">{f.n}</span>
				<span class="pick-types">{f.t.map(x => <TypeBadge type={x} small />)}</span>
				<small class="muted bst">합계 {f.bs.reduce((a, b) => a + b, 0)}</small></button>
				<button class="btn small" onClick={() => setFk(f)}>편집</button></div>)}
			<button class="btn fk-add" disabled={fks.length >= FAKEMON_MAX} onClick={() => setFk(newFakemon())}>＋ 커스텀 포켓몬 만들기</button>
		</div>}
		<input class="search" placeholder="이름·도감 번호 검색 (초성 가능: ㅎㅋㄹ)" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} autoFocus={!cheat} />
		<div class="sort-bar"><span>정렬</span>{([['num', '도감'], ['name', '가나다'], ['bst', '종족값'], ['atk', '공격력'], ['spe', '스피드']] as const).map(([k, l]) =>
			<button class={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</div>
		<div class="type-filter"><button class={!type ? 'on' : ''} onClick={() => setType('')}>전체</button>
			{ALL_TYPES.filter(t => t !== 'Stellar').map(t => <button class={type === t ? 'on' : ''} onClick={() => setType(type === t ? '' : t)}><TypeBadge type={t} small /></button>)}</div>
		<div class="pick-list">
			{shown.map(s => s && <button class={'pick-row' + (s.bo && !pickBo ? ' bo-only' : '')} disabled={!s.bo && exclude.includes(s.id)} onClick={() => s.bo && !pickBo ? setView(s.id) : onPick(s.id)}>
				<MiniSprite species={s.id} gen={gen} size={40} />
				<span class="pick-name">{s.n}<small class="muted"> #{s.num}</small>{s.bo && <i class="bo-tag">{pickBo ? '배틀 중 모습' : '배틀 중 모습 · 보기만'}</i>}</span>
				<span class="pick-types">{s.t.map(t => <TypeBadge type={t} small />)}</span>
				<small class="muted bst">{sort === 'spe' ? `스피드 ${s.bs[5]}` : sort === 'atk' ? `공 ${s.bs[1]}/특 ${s.bs[3]}` : `합계 ${tot(s)}`}</small>
			</button>)}
		</div>
		{view && <Modal title={speciesData(view, gen)?.n || ''} onClose={() => setView(null)}><FormView id={view} gen={gen} /></Modal>}
	</Screen>;
}
/** 커스텀 포켓몬(페이크몬) 만들기·고치기 — 치트 팀 전용 (fakemon.ts) */
export function FakemonEditor({ f: f0, onBack }: { f: Fakemon; onBack: () => void }) {
	const isNew = !loadFakemon().some(x => x.id === f0.id);
	const [f, setF] = useState<Fakemon>(() => JSON.parse(JSON.stringify(f0)));
	const [pick, setPick] = useState<'look' | 'ab' | 'imp' | null>(null), [, bump] = useState(0);
	const up = (p: Partial<Fakemon>) => setF({ ...f, ...p });
	/** AI용 세트: 편집 중인 칸 */
	const [setIdx, setSetIdx] = useState<number | null>(null);
	const aiSets: PSet[] = (f.sets || []) as PSet[];
	/** 지금 내용을 저장 (세트 편집은 저장된 포켓몬이어야 함 — 화면은 그대로) */
	const persist = (g: Fakemon = f) => { const n = (g.n.trim() || f0.n).slice(0, 12), list = loadFakemon(), i = list.findIndex(x => x.id === g.id), v = { ...g, n, ai: !!g.ai && !!g.sets?.length, bs: g.bs.map(x => Math.max(1, Math.min(255, Math.round(x) || 1))) };
		if (i >= 0) list[i] = v; else list.push(v); saveFakemon(list); return v; };
	const setSets = (sets: PSet[], more: Partial<Fakemon> = {}) => { const g = { ...f, ...more, sets, ai: (more.ai ?? f.ai) && sets.length > 0 }; setF(g); return g; };
	const addSet = (st?: PSet) => { if (aiSets.length >= FK_SETS) { toast(`AI용 세트는 ${FK_SETS}개까지예요`); return; }
		const g0 = persist();   // 새 포켓몬이면 먼저 저장해야 세트를 만들 수 있음
		const ns: PSet = st ? { ...JSON.parse(JSON.stringify(st)), name: '' } : newSet(g0.id, 9);
		const g = setSets([...aiSets, ns]); persist(g); if (!st) setSetIdx(g.sets!.length - 1); else toast('AI용 세트로 가져왔습니다'); };
	/** 내 치트 팀에 넣어 둔 이 포켓몬의 세트 */
	const teamSets = loadTeams().flatMap(t => t.sets.filter(x => toID(x.species) === f.id).map(x => ({ t, set: x })));
	const sameSet = (a: PSet, b: PSet) => a.item === b.item && a.ability === b.ability && a.moves.join() === b.moves.join() && a.nature === b.nature;
	const mineF = getUserSprite(f.id), mineB = getUserSprite(f.id + '-back'), mine = mineF || mineB;
	const total = f.bs.reduce((a, b) => a + b, 0);
	const look: any = RAW.species[f.look];
	const cancel = async () => { if (isNew) { if (mineF) await removeUserSprite(f.id); if (mineB) await removeUserSprite(f.id + '-back'); } onBack(); };
	const done = () => {
		const n = f.n.trim().slice(0, 12);
		if (!n) { toast('이름을 넣어 주세요'); return; }
		const list = loadFakemon(), i = list.findIndex(x => x.id === f.id), g = { ...f, n, bs: f.bs.map(v => Math.max(1, Math.min(255, Math.round(v) || 1))) };
		if (i >= 0) list[i] = g; else list.push(g);
		saveFakemon(list); toast(`${n}${isNew ? ' 만들었습니다' : ' 저장했습니다'}`); onBack();
	};
	const del = async () => {
		const u = fakemonUses(f.id);
		if (!(await confirmBox('커스텀 포켓몬 지우기', `${f.n}${u ? ` — 이 포켓몬을 쓰는 팀 ${u}개에서도 빠집니다.` : ''}\n정말 지울까요?`, '지운다', '그만두기'))) return;
		await removeUserSprite(f.id); await removeUserSprite(f.id + '-back'); deleteFakemon(f.id); onBack();
	};
	/** 그림 넣기: 앞모습(key = id) · 뒷모습(key = id-back) */
	const addImg = (back: boolean) => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.appendChild(inp);
		inp.onchange = async () => { const file = inp.files?.[0]; inp.remove(); if (!file) return; try { await putUserSprites({ [f.id + (back ? '-back' : '')]: await makeUserSprite(file) }); bump(x => x + 1); } catch (e: any) { toast(e?.message || '그림을 읽지 못했습니다'); } };
		inp.click(); };
	const lookCell = (back: boolean) => { const own = back ? mineB : mineF, shown = own || (back ? mineF : null);
		return <div class="mk-look"><div class="fk-pic">{shown ? <img src={shown.src} alt="" /> : <Sprite species={f.look} gen={9} size={96} anim={false} back={back} />}</div>
			<b>{back ? '뒷모습' : '앞모습'}</b><small class="muted">{own ? '넣은 그림' : shown ? '앞모습 그림' : `${look?.n || ''}의 모습`}</small>
			{own ? <button class="btn small" onClick={async () => { await removeUserSprite(f.id + (back ? '-back' : '')); bump(x => x + 1); }}>그림 빼기</button> : <button class="btn small" onClick={() => addImg(back)}>그림 넣기</button>}</div>; };
	const tog = (t: string) => { const has = f.t.includes(t); up({ t: has ? (f.t.length > 1 ? f.t.filter(x => x !== t) : f.t) : f.t.length < 2 ? [...f.t, t] : [f.t[0], t] }); };
	if (pick === 'look') return <SpeciesPicker gen={9} exclude={[]} pickBo title="모습을 빌릴 포켓몬" onBack={() => setPick(null)} onPick={id => { up({ look: id }); setPick(null); }} />;
	if (setIdx !== null && aiSets[setIdx]) return <SetEditor set={aiSets[setIdx]} gen={9} cheat onBack={() => { persist(); setSetIdx(null); }}
		onChange={x => { const sets = aiSets.slice(); sets[setIdx] = x; setSets(sets); }}
		onDelete={() => { const g = setSets(aiSets.filter((_, i) => i !== setIdx)); persist(g); setSetIdx(null); }} />;
	return <Screen top title={isNew ? '커스텀 포켓몬 만들기' : '커스텀 포켓몬'} onBack={cancel} right={!isNew ? <button class="btn small danger" onClick={del}>삭제</button> : undefined}>
		<div class="fk-head fk-head2">
			<label class="field-label">이름<input value={f.n} maxLength={12} onInput={e => up({ n: (e.target as HTMLInputElement).value })} /></label>
			<div class="mk-looks">{lookCell(false)}{lookCell(true)}</div>
			<button class="btn fk-borrow" onClick={() => setPick('look')}>모습 빌리기 <small class="muted">메가진화·배틀 중 모습도 가능</small></button>
		</div>
		<h3 class="sec">타입 <small class="muted">두 개까지</small></h3>
		<div class="type-filter fk-types">{ALL_TYPES.filter(t => t !== 'Stellar').map(t => <button class={f.t.includes(t) ? 'on' : ''} onClick={() => tog(t)}><TypeBadge type={t} small /></button>)}</div>
		<h3 class="sec">종족값 <small class={total > 720 ? 'bad' : 'muted'}>합계 {total}</small></h3>
		<div class="fk-stats">{STATS.map((k, i) => <label class="fk-stat"><span>{STAT_SHORT[k]}</span>
			<input type="range" min={1} max={255} value={f.bs[i]} onInput={e => { const bs = f.bs.slice(); bs[i] = parseInt((e.target as HTMLInputElement).value, 10) || 1; up({ bs }); }} />
			<input class="fk-num" type="number" min={1} max={255} value={f.bs[i]} onInput={e => { const bs = f.bs.slice(); bs[i] = Math.max(1, Math.min(255, parseInt((e.target as HTMLInputElement).value, 10) || 1)); up({ bs }); }} /></label>)}</div>
		<h3 class="sec">기본 특성</h3>
		<button class="pick-row" onClick={() => setPick('ab')}><span class="pick-name">{abilityKo(f.ab)}<small class="muted block">{abilityDesc(f.ab)}</small></span><span class="btn small">바꾸기</span></button>
		<h3 class="sec">일반 트레이너가 사용</h3>
		<label class="check opt"><input type="checkbox" checked={!!f.ai && aiSets.length > 0} onChange={e => { const on = (e.target as HTMLInputElement).checked;
			if (on && !aiSets.length) { (e.target as HTMLInputElement).checked = false; toast('AI용 세트를 먼저 하나 넣어 주세요'); if (teamSets.length) setPick('imp'); return; } up({ ai: on }); }} />
			<span><b>{f.ai && aiSets.length ? '켜짐' : '꺼짐'}</b><small>치트 팀으로 도전할 때 타워·프리 배틀 등의 일반 상대도 이 포켓몬을 씁니다</small></span></label>
		<div class="info-box">등장 구간은 <b>종족값 합계 {total}</b>로 정해집니다 — 그 합계의 포켓몬이 나오는 상대가 씁니다.<br />{total >= FK_LEGEND_BST ? <b class="bad">합계 {FK_LEGEND_BST} 이상: 초전설 칸으로 취급해 마릿수 제한을 따릅니다.</b> : `합계 ${FK_LEGEND_BST} 이상이면 초전설 칸으로 취급해 마릿수 제한을 따릅니다.`}</div>
		<h3 class="sec">AI용 세트 <small class="muted">{aiSets.length}/{FK_SETS} · 상대는 이 중 하나로 나옵니다</small></h3>
		{aiSets.map((x, i) => <div class="ai-set"><div class="hd"><b>세트 {i + 1}</b><button class="btn small" onClick={() => { persist(); setSetIdx(i); }}>편집</button>
			<button class="btn small danger" onClick={() => { const g = setSets(aiSets.filter((_, k) => k !== i)); if (!isNew) persist(g); }}>빼기</button></div>
			<small>{x.item ? itemKo(x.item) : '도구 없음'} · {abilityKo(x.ability)} · {natureKo(x.nature)}</small>
			<div class="mv">{x.moves.map(mv => <span>{moveKo(mv)}</span>)}</div></div>)}
		<div class="ai-row"><button class="btn" disabled={aiSets.length >= FK_SETS || !teamSets.length} onClick={() => setPick('imp')}>내 팀에서 가져오기</button>
			<button class="btn" disabled={aiSets.length >= FK_SETS} onClick={() => addSet()}>＋ 새로 만들기</button></div>
		{!teamSets.length && <p class="muted small">치트 팀에 이 포켓몬을 넣어 두면 그 세트를 가져올 수 있어요.</p>}
		{pick === 'imp' && <Modal title="내 팀에서 가져오기" onClose={() => setPick(null)}>
			<p class="muted small">치트 팀에 넣어 둔 {f.n}의 세트입니다. 누르면 AI용 세트로 복사됩니다.</p>
			<div class="option-list">{teamSets.map(({ t, set }) => { const had = aiSets.some(a => sameSet(a, set)), cm = (RAW.items as any)[toID(set.item)]?.cm;
				return <button class="option" disabled={had || aiSets.length >= FK_SETS} onClick={() => addSet(set)}>
					<span class="opt-body"><b>{t.name}{cm && <i class="tag-cu">메가진화용</i>}</b><small>{set.item ? itemKo(set.item) : '도구 없음'} · {set.moves.map(mv => moveKo(mv)).join(' / ')}</small></span>
					<span class="btn small">{had ? '가져옴' : '가져오기'}</span></button>; })}</div>
			<p class="muted small">커스텀 메가스톤을 쥔 세트는 그 메가진화의 「일반 트레이너가 사용」이 켜져 있을 때만 메가진화 담당으로 나옵니다.</p>
		</Modal>}
		<p class="muted small">기술은 팀에 넣은 뒤 포켓몬 편집에서 고릅니다(치트 팀은 모든 기술 가능). 울음소리·무게는 모습을 빌린 포켓몬을 따릅니다. 그림을 넣지 않은 쪽은 빌린 포켓몬의 모습이 나오고, 앞모습만 넣으면 뒷모습에도 같은 그림을 씁니다.</p>
		<button class="btn big primary" onClick={done}>{isNew ? '만들기' : '저장'}</button>
		{pick === 'ab' && <Modal title="기본 특성" onClose={() => setPick(null)}><AbilityPicker onPick={a => { up({ ab: a }); setPick(null); }} /></Modal>}
	</Screen>;
}
/** 배틀 중에만 되는 모습(메가진화·원시회귀 등)의 능력치 보기: 종족값과 레벨 50 실수치 (고를 수는 없음) */
export function FormView({ id, gen }: { id: string; gen: Gen }) {
	const f: any = speciesData(id, gen), b: any = f?.base ? speciesData(f.base, gen) : null;
	if (!f) return null;
	const req = f.req ? itemKo(f.req) : '';
	const val = (i: number, sp: number, nat: number) => statValue(f.bs[i], spToEv(sp), 31, 50, nat, i === 0);
	const tot = (x: any) => x.bs.reduce((p: number, c: number) => p + c, 0);
	return <div class="bo-view">
		<div class="bo-head"><Sprite species={id} gen={gen} size={96} />
			<div><div>{f.t.map((t: string) => <TypeBadge type={t} />)}</div>
				<p class="muted small">{b ? `${b.n}의 배틀 중 모습` : '배틀 중 모습'}{req ? ` · ${req} 필요` : ''}<br />팀에 직접 넣을 수는 없어요 — 능력치 확인용입니다.</p>
				<p class="small">특성: {f.ab.map((a: string) => abilityKo(a)).join(' · ')}</p></div></div>
		<table><thead><tr><th>능력</th><th>종족값</th>{b && <th>변화</th>}<th>최소</th><th>무보정</th><th>최대</th></tr></thead><tbody>
			{STATS.map((k, i) => { const d = b ? f.bs[i] - b.bs[i] : 0; return <tr><td>{STAT_SHORT[k]}</td><td><b>{f.bs[i]}</b></td>{b && <td class={d > 0 ? 'up' : d < 0 ? 'dn' : ''}>{d > 0 ? '+' + d : d || '—'}</td>}
				<td>{val(i, 0, i === 0 ? 1 : 0.9)}</td><td>{val(i, 0, 1)}</td><td>{val(i, SP_MAX, i === 0 ? 1 : 1.1)}</td></tr>; })}
			<tr><td>합계</td><td><b>{tot(f)}</b></td>{b && <td class={tot(f) > tot(b) ? 'up' : ''}>{tot(f) - tot(b) > 0 ? '+' + (tot(f) - tot(b)) : tot(f) - tot(b) || '—'}</td>}<td /><td /><td /></tr>
		</tbody></table>
		<p class="muted small">실수치는 레벨 50 기준 — 최소: 능력 포인트 0·성격 하락 / 무보정: 포인트 0·보정 없음 / 최대: 포인트 {SP_MAX}·성격 상승 (HP는 성격 영향 없음)</p>
		<p class="small">{abilityDesc(f.ab[0])}</p>
	</div>;
}

/** 이 포켓몬의 배틀 중 모습(메가진화·원시회귀·폼체인지 등) 목록: 누르면 그 모습의 능력치가 펼쳐짐 (보기만 — 고를 수는 없음) */
export function BattleForms({ species, gen }: { species: string; gen: Gen }) {
	const baseId = RAW.species[toID(species)]?.base || toID(species);
	const forms = useMemo(() => Object.keys(RAW.species).filter(id => RAW.species[id].base === baseId && id !== toID(species)).map(id => speciesData(id, gen) as any).filter(f => f && f.bo), [baseId, species, gen]);
	const [v, setV] = useState<string | null>(null);
	if (!forms.length) return null;
	return <div class="bo-forms"><h3 class="sec">배틀 중 모습 <small class="muted">보기만 · 팀에 넣을 수는 없어요</small></h3>
		<div class="chips-row">{forms.map(f => <button class={'chipbtn' + (v === f.id ? ' on' : '')} aria-pressed={v === f.id} onClick={() => setV(v === f.id ? null : f.id)}>{f.n}</button>)}</div>
		{v && <FormView id={v} gen={gen} />}</div>;
}

function statValue(base: number, ev: number, iv: number, level: number, nat: number, hp: boolean) {
	if (hp) return base === 1 ? 1 : Math.floor((2 * base + iv + Math.floor(ev / 4)) * level / 100) + level + 10;
	return Math.floor((Math.floor((2 * base + iv + Math.floor(ev / 4)) * level / 100) + 5) * nat);
}

/** 성격 표: 가로줄 = 올라가는 능력, 세로줄 = 내려가는 능력. 대각선은 보정 없는 성격 */
const NAT_STATS: StatID[] = ['atk', 'def', 'spa', 'spd', 'spe'];
const NAT_NEUTRAL = ['quirky', 'bashful', 'hardy', 'docile', 'serious'];
export function NatureTable({ value, onPick }: { value: string; onPick: (id: string) => void }) {
	const all = allNatures(), cur = toID(value);
	const at = (u: number, d: number) => u === d ? all.find(n => n.id === NAT_NEUTRAL[u]) : all.find(n => n.p === NAT_STATS[u] && n.m === NAT_STATS[d]);
	return <div class="nat-wrap">
		<div class="nat-tb" role="grid" aria-label="성격 표">
			<span class="nat-corner"><i class="up">오름</i><i class="down">내림</i></span>
			{NAT_STATS.map(k => <span class="nat-h down">{STAT_SHORT[k]}</span>)}
			{NAT_STATS.map((k, u) => [<span class="nat-h up">{STAT_SHORT[k]}</span>,
				...NAT_STATS.map((_, d) => { const n = at(u, d); return n ? <button class={'nat-c' + (u === d ? ' neutral' : '') + (cur === n.id ? ' cur' : '')} onClick={() => onPick(n.id)} aria-label={u === d ? `${n.n} (보정 없음)` : `${n.n}: ${STAT_SHORT[NAT_STATS[u]]} 오름, ${STAT_SHORT[NAT_STATS[d]]} 내림`}>{n.n}</button> : <span class="nat-c" />; })])}
		</div>
		<p class="muted small">왼쪽 <b class="nat-up">빨간 칸</b>의 능력이 오르고(×1.1), 위쪽 <b class="nat-down">파란 칸</b>의 능력이 내려갑니다(×0.9). 대각선의 흐린 칸은 보정이 없는 성격이에요.</p>
	</div>;
}

/** 잠재파워의 타입 고르기 (16타입) */
export function HpTypeGrid({ value, onPick }: { value: string; onPick: (type: string) => void }) {
	return <div class="hp-types"><p class="muted small">잠재파워의 타입{value ? '' : ' — 고르지 않으면 악타입'}</p>
		<div class="cp-opts grid">{HP_TYPES.map(t => <button class={'cp-opt' + (value === t.toLowerCase() ? ' cur' : '')} onClick={() => onPick(t)}><TypeBadge type={t} small /></button>)}</div></div>;
}
export function SetEditor({ set, gen, onChange, onDelete, onBack, cheat }: { set: PSet; gen: Gen; onChange: (s: PSet) => void; onDelete: () => void; onBack: () => void; cheat?: boolean }) {
	const [s, setS] = useState<PSet>(() => (cheat ? cheatSP : normalizeSP)(JSON.parse(JSON.stringify(set))));
	// 고르기는 화면을 바꾸지 않고 팝업 창에서 (챔피언스 모드의 포켓몬 창과 같은 방식)
	const [picker, setPicker] = useState<null | { kind: 'move'; idx: number } | { kind: 'item' } | { kind: 'nature' } | { kind: 'ability' } | { kind: 'tera' } | { kind: 'sp' } | { kind: 'etc' }>(null);
	const openPicker = (p: NonNullable<typeof picker>) => setPicker(p), close = () => setPicker(null);
	/** 치트 팀: 도구 고르기에서 연 커스텀 메가진화 편집 */
	const [megaEd, setMegaEd] = useState<CMega | null>(null);
	/** 이 포켓몬 한 마리의 텍스트 내보내기·불러오기 창 */
	const [txt, setTxt] = useState<string | null>(null);
	const up = (patch: Partial<PSet>) => { const n = { ...s, ...patch }; setS(n); onChange(n); };
	const sd = speciesData(toID(s.species), gen)!;
	// 같은 포켓몬의 다른 모습 (메가·원시·거다이맥스처럼 배틀 중 바뀌는 모습과 배틀 전용 모습 제외)
	const baseId = RAW.species[toID(s.species)]?.base || toID(s.species);
	const formes = useMemo(() => Object.keys(RAW.species).filter(id => (id === baseId || RAW.species[id].base === baseId)).map(id => speciesData(id, gen)!)
		.filter(f => f && (cheat ? true : (!f.bo && !f.req))), [baseId, gen, cheat]);
	const nat = RAW.natures[s.nature];
	const sp = cheat ? Object.fromEntries(STATS.map(k => [k, evToSp(s.evs[k] || 0)])) as { [k in StatID]: number } : spOf(s);
	const spTotal = STATS.reduce((a, k) => a + sp[k], 0);
	const setSp = (n: { [k in StatID]: number }) => {
		const evs = { ...s.evs };
		for (const k of STATS) evs[k] = spToEv(n[k]);
		up({ evs, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } });
	};
	const natMulOf = (k: StatID) => nat?.p === k ? 1.1 : nat?.m === k ? 0.9 : 1;
	const statOf = (k: StatID, i: number) => statValue(sd.bs[i], s.evs[k], 31, s.level, natMulOf(k), k === 'hp');
	const row = (kind: NonNullable<typeof picker>['kind'], label: string, val: any, dis = false) => <button class="cp-mrow" disabled={dis} onClick={() => openPicker({ kind } as any)}><small>{label}</small><b>{val}</b><em>{dis ? '' : '바꾸기'}</em></button>;
	const tera = fixedTera(s.species) || s.teraType || sd.t[0];
	const spText = STATS.map(k => sp[k] ? `${STAT_SHORT[k]} ${fmtSP(sp[k])}` : '').filter(Boolean).join(' · ') || '나누지 않음';
	const mvIdx = picker?.kind === 'move' ? picker.idx : -1;

	if (megaEd) return <CMegaEditor m={megaEd} onBack={() => setMegaEd(null)} />;
	return <Screen title={sd.n} onBack={onBack} right={<button class="icon-btn" onClick={onDelete} aria-label="삭제">🗑</button>}>
		<div class="cp-mp set-mp">
			<div class="cp-mp-head"><span class="cp-mp-spr big"><Sprite species={s.species} gen={gen} size={96} shiny={s.shiny} /></span>
				<div><span>{sd.t.map(t => <TypeBadge type={t} />)}</span>
					<div class="set-namerow"><input class="set-nick" aria-label="닉네임" maxLength={12} placeholder={nickKo(toID(s.species))} value={isNick(s.name, s.species) ? s.name : ''}
							onInput={e => { const v = (e.target as HTMLInputElement).value.replace(/[,|[\]]/g, ''); up({ name: v.trim() ? v : nickKo(toID(s.species)) }); }} />
						<button class={'set-tg shiny' + (s.shiny ? ' on' : '')} onClick={() => up({ shiny: !s.shiny })} aria-pressed={!!s.shiny} aria-label="색이 다른 포켓몬" title="색이 다른 포켓몬"><i /></button>
						<button class={'set-tg gender ' + (sd.gr || s.gender || 'R')} disabled={!!sd.gr} onClick={() => up({ gender: s.gender === 'M' ? 'F' : s.gender === 'F' ? '' : 'M' })} aria-label="성별" title={sd.gr ? '성별 고정' : '성별: 누르면 수컷 → 암컷 → 무작위'}>{(sd.gr || s.gender) === 'M' ? '수컷' : (sd.gr || s.gender) === 'F' ? '암컷' : sd.gr === 'N' ? '없음' : '무작위'}</button></div>
					<div class="set-headbtns"><button class="btn small" onClick={() => openPicker({ kind: 'etc' })}>모습·볼</button>
						<button class="btn ghost small" onClick={() => { const n = randomSetFor(toID(s.species), gen, 50); n.shiny = s.shiny; setS(n); onChange(n); toast('추천 세트로 바꿨습니다'); }}>추천 세트</button>
						<button class="btn ghost small set-txtbtn" onClick={() => setTxt(exportText([s]))}>텍스트 내보내기·불러오기</button></div>
				</div></div>
			<div class="cp-pn set-pn"><div class="cp-mrows">
				{row('item', '도구', s.item ? <><ItemIcon item={s.item} size={24} />{itemKo(s.item)}</> : '없음')}
				{row('ability', '특성', abilityKo(s.ability), !cheat && sd.ab.length < 2)}
				<p class="cp-mdesc">{abilityDesc(s.ability)}</p>
				{row('nature', '성격', <>{nat?.n || s.nature}{nat?.p ? <small> {STAT_SHORT[nat.p]}▲ {STAT_SHORT[nat.m]}▼</small> : null}</>)}
				{row('tera', '테라 타입', <><TypeBadge type={tera} small />{fixedTera(s.species) ? <small> 고정</small> : null}</>, !!fixedTera(s.species))}
				{row('sp', evDisplay() ? '노력치' : '능력 포인트', <small class={spTotal > SP_TOTAL ? 'bad' : ''}>{spText} ({cheat ? spTotal : `${spTotal}/${SP_TOTAL}`})</small>)}
			</div></div>
			<div class="cp-mmoves set-moves">{[0, 1, 2, 3].map(i => { const m = s.moves[i], md = m ? moveData(m, gen) : null;
				return <button onClick={() => openPicker({ kind: 'move', idx: Math.min(i, s.moves.length) })} {...dragSort('setmv', i, (a, b) => { if (s.moves[a]) up({ moves: moved(s.moves, a, Math.min(b, s.moves.length - 1)) }); }, !!m)}>
					{md ? <><span class="pm-icons"><TypeBadge type={md.type} small /><CatIcon cat={md.category} /></span><b>{md.name}</b>
						<em>{md.category === 'Status' ? '변화' : `위력 ${md.basePower || '-'}`} · 명중 {md.accuracy || '-'} · PP {md.pp}</em></> : <b class="muted">+ 기술 선택</b>}</button>; })}</div>
			<div class="set-stats">{STATS.map((k, i) => <span class={natMulOf(k) > 1 ? 'up' : natMulOf(k) < 1 ? 'down' : ''}><small>{STAT_SHORT[k]}</small><b>{statOf(k, i)}</b></span>)}</div>
			<BattleForms species={s.species} gen={gen} />
			{cheat ? <div class="set-row"><span>레벨 {s.level}</span><input type="range" min={1} max={100} value={s.level} onInput={e => up({ level: parseInt((e.target as HTMLInputElement).value, 10) })} /></div>
				: <p class="muted small">레벨 {s.level} (모드에 따라 50/100으로 맞춰짐) · 줄이나 기술을 누르면 바꾸는 창이 열립니다 · 기술을 꾹 눌러 끌면 순서가 바뀝니다</p>}
		</div>
		{txt !== null && <Modal title="텍스트 내보내기 · 불러오기" onClose={() => setTxt(null)}><div class="set-txt">
			<p class="muted small">이 포켓몬의 세트입니다. 복사해 두거나, 다른 세트를 붙여 넣고 「불러오기」를 누르면 이 칸의 포켓몬이 그 세트로 바뀝니다. (쇼다운 형식 · 한국어 이름 모두 가능)</p>
			<textarea rows={10} value={txt} onInput={e => setTxt((e.target as HTMLTextAreaElement).value)} />
			<div class="row"><button class="btn" onClick={() => { navigator.clipboard?.writeText(txt).then(() => toast('복사했습니다'), () => toast('복사 실패')); }}>복사</button>
				<button class="btn primary" onClick={() => { const got = importText(txt, gen);
					if (!got.length) { toast('포켓몬을 찾지 못했습니다'); return; }
					const n = (cheat ? cheatSP : normalizeSP)(got[0]); setS(n); onChange(n); setTxt(null); toast(`${speciesKo(n.species)} 세트를 불러왔습니다${got.length > 1 ? ' (첫 번째 포켓몬만)' : ''}`); }}>불러오기</button></div></div></Modal>}
		{picker?.kind === 'move' && <Modal title={s.moves[mvIdx] ? `${moveData(s.moves[mvIdx], gen)?.name || ''} 바꾸기` : '기술 고르기'} onClose={close}>
			{s.moves[mvIdx] && <div class="set-mvacts"><button class="btn small ghost" disabled={s.moves.length <= 1} onClick={() => { up({ moves: s.moves.filter((_, k) => k !== mvIdx) }); close(); }}>빼기</button></div>}
			{s.moves[mvIdx] && hpBase(toID(s.moves[mvIdx])) === 'hiddenpower' && <HpTypeGrid value={toID(s.moves[mvIdx]).slice(11)} onPick={t => { const moves = s.moves.slice(); moves[mvIdx] = 'hiddenpower' + t.toLowerCase(); up({ moves }); close(); }} />}
			<MovePicker gen={gen} species={toID(s.species)} current={s.moves} all={cheat}
				onPick={mid => { const moves = s.moves.slice(); if (mvIdx < moves.length) moves[mvIdx] = mid; else moves.push(mid);
					// 잠재파워를 고르면 이어서 타입을 고르게 창을 열어 둠 (같은 잠재파워를 두 칸에 넣지는 못함)
					const uniq = moves.filter((m, k) => m && moves.findIndex(x => hpBase(toID(x)) === hpBase(toID(m))) === k);
					up({ moves: uniq }); if (mid === 'hiddenpower' && uniq.includes(mid)) setPicker({ kind: 'move', idx: uniq.indexOf(mid) }); else close(); }} /></Modal>}
		{picker?.kind === 'item' && <Modal title="도구 고르기" onClose={close}><ItemPicker gen={gen} cheat={cheat} species={cheat ? toID(s.species) : undefined} onMega={m => { close(); setMegaEd(m); }} onPick={id => { up({ item: id }); close(); }} /></Modal>}
		{picker?.kind === 'ability' && <Modal title="특성" onClose={close}>
			<div class="cp-opts">{sd.ab.map(a => <button class="cp-opt" disabled={s.ability === a} onClick={() => { up({ ability: a }); close(); }}><div><b>{abilityKo(a)}</b><small>{abilityDesc(a)}</small></div>{s.ability === a && <em>지금</em>}</button>)}</div>
			{cheat && <><h3 class="sec">🃏 다른 특성 (치트)</h3><AbilityPicker onPick={a => { up({ ability: a }); close(); }} /></>}</Modal>}
		{picker?.kind === 'nature' && <Modal title="성격" onClose={close}><NatureTable value={s.nature} onPick={id => { up({ nature: id }); close(); }} /></Modal>}
		{picker?.kind === 'tera' && <Modal title="테라스탈 타입" onClose={close}>
			<div class="cp-opts grid">{ALL_TYPES.map(t => <button class={'cp-opt' + (tera === t ? ' cur' : '')} disabled={tera === t} onClick={() => { up({ teraType: t }); close(); }}><TypeBadge type={t} small /><div><b>{typeKo(t)}</b></div></button>)}</div></Modal>}
		{picker?.kind === 'etc' && <Modal title="모습 · 볼" onClose={close}><div class="set-etc">
			{formes.length > 1 && <label class="sel-row"><span>모습</span>
				<select value={toID(s.species)} onChange={e => {
					const f = speciesData((e.target as HTMLSelectElement).value, gen)!;
					// 바꾼 모습이 배울 수 없는 기술은 뺌 (치트 팀은 그대로)
					const legal = new Set(learnset(f.id, gen));
					const moves = cheat ? s.moves : s.moves.filter(m => !m || legal.has(toID(m)));
					const dropped = s.moves.filter(m => m && !moves.includes(m));
					up({ species: f.en, name: !isNick(s.name, s.species) ? nickKo(toID(f.en)) : s.name, ability: f.ab.includes(s.ability) ? s.ability : f.ab[0], teraType: s.teraType && (sd.t.includes(s.teraType) ? f.t[0] : s.teraType), moves });
					if (dropped.length) toast(`${f.n} 모습이 배울 수 없는 기술을 뺐어요: ${dropped.map(m => moveData(toID(m), gen)?.name || m).join(', ')}`);
				}}>{formes.map(f => <option value={f.id}>{f.n}{cheat && (f.req || f.bo) ? ' (배틀 중 모습)' : ''}</option>)}</select></label>}
			{sd.gx && <label class="check"><input type="checkbox" checked={!!s.gigantamax} onChange={e => up({ gigantamax: (e.target as HTMLInputElement).checked })} /> 거다이맥스 <small class="muted">(다이맥스할 때 거다이맥스 모습·기술)</small></label>}
			<h3 class="sec">볼 <small class="muted">나올 때 볼의 색과 빛이 달라집니다</small></h3>
			<div class="ball-grid">{allBalls().map(b => <button class={'ball-cell' + ((s.pokeball || 'pokeball') === b.id ? ' on' : '')} onClick={() => up({ pokeball: b.id })}>
				<ItemIcon item={b.id} size={30} /><span>{b.n}</span></button>)}</div>
		</div></Modal>}
		{picker?.kind === 'sp' && <Modal title={`${evDisplay() ? '노력치' : '능력 포인트'} · ${cheat ? `${spTotal} (제한 없음)` : `${spTotal} / ${SP_TOTAL}`}`} onClose={close}>
			<div class="chips-row">{SP_PRESETS.map(([label, sp]) => <button class="chipbtn" onClick={() => setSp({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...sp })}>{label}</button>)}
				<button class="chipbtn" onClick={() => { const n = applySpread({ ...s, evs: { ...s.evs } }, gen); up({ evs: fillSP({ ...s, evs: n.evs, ivs: { ...s.ivs } }).evs, nature: n.nature }); }}>자동 배분</button>
				<button class="chipbtn" onClick={() => setSp({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 })}>초기화</button></div>
			<div class="ev-table">
				{STATS.map((k, i) => {
					const natMul = natMulOf(k);
					const change = (v: number) => {
						v = Math.max(0, Math.min(SP_MAX, v, cheat ? SP_MAX : SP_TOTAL - (spTotal - sp[k])));
						setSp({ ...sp, [k]: v });
					};
					return <div class="ev-row">
						<span class={'ev-label' + (natMul > 1 ? ' up' : natMul < 1 ? ' down' : '')}>{STAT_SHORT[k]}{natMul > 1 ? '▲' : natMul < 1 ? '▼' : ''}</span>
						<span class="ev-base">{sd.bs[i]}</span>
						<button class="sp-step" onClick={() => change(sp[k] - 1)} aria-label="빼기">−</button>
						<input type="range" min={0} max={SP_MAX} step={1} value={sp[k]} onInput={e => change(parseInt((e.target as HTMLInputElement).value, 10))} />
						<button class="sp-step" onClick={() => change(sp[k] + 1)} aria-label="더하기">+</button>
						<span class="ev-val">{fmtSP(sp[k])}</span>
						<b class="ev-stat">{statOf(k, i)}</b>
					</div>;
				})}
			</div>
			<p class="muted small">{evDisplay()
				? '노력치로 표시(설정에서 바꿈): 4 다음부터 8씩, 능력마다 최대 252 · 레벨 50에서 능력치 +1. 규칙은 챔피언스 방식 합계 66포인트라 본가 510보다 1포인트(노력치 8) 더 쓸 수 있습니다(예: 252/252/12). 개체값은 모두 최대.'
				: '포켓몬 챔피언스 방식: 능력마다 0~32포인트, 합계 66포인트. 개체값은 없고(모두 최대), 레벨 50에서 1포인트 = 능력치 +1.'}</p>
			<button class="btn big primary" onClick={close}>확인</button></Modal>}
	</Screen>;
}

type MoveSort = 'name' | 'power' | 'type' | 'acc' | 'pp';
const ko = (a: string, b: string) => a.localeCompare(b, 'ko');
/** 검색어와 가까운 이름을 먼저 (완전히 같음 → 앞부분이 같음 → 포함 → 나머지) */
const qRank = (q: string, n: string) => { q = q.trim().replace(/\s/g, ''); n = n.replace(/\s/g, ''); return !q ? 0 : n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; };
function MovePicker({ gen, species, current, onPick, all, pool }: { gen: Gen; species: string; current: string[]; onPick: (id: string) => void; all?: boolean; /** 모든 기존 기술만 (연출 빌리기) */ pool?: boolean }) {
	const [q, setQ] = useState('');
	const [sort, setSort] = useState<MoveSort>(() => (load<MoveSort>('moveSort', 'name')));
	const [cat, setCat] = useState<'' | 'Physical' | 'Special' | 'Status'>('');
	const [type, setType] = useState('');
	const [ed, setEd] = useState<CMove | null>(null), [ver, bump] = useState(0);
	const moves = useMemo(() => (all || pool ? Object.keys(RAW.moves).filter(id => !(RAW.moves as any)[id].z && !(RAW.moves as any)[id].x && !(RAW.moves as any)[id].cu) : learnset(species, gen)).map(id => moveData(id, gen)!).filter(Boolean), [species, gen, all, ver]);
	const mine = all ? loadCMoves() : [];
	if (ed) return <CMoveEditor m={ed} gen={gen} onDone={() => { setEd(null); bump(x => x + 1); }} />;
	const pow = (m: any) => m.category === 'Status' ? -1 : (m.basePower || 0);
	const shown = moves.filter(m => matches(q, m.name, m.id) && (!cat || m.category === cat) && (!type || m.type === type)).sort((a, b) => qRank(q, a.name) - qRank(q, b.name) ||
		sort === 'power' ? pow(b) - pow(a) || ko(a.name, b.name) :
		sort === 'type' ? ALL_TYPES.indexOf(a.type) - ALL_TYPES.indexOf(b.type) || pow(b) - pow(a) :
		sort === 'acc' ? (b.accuracy || 101) - (a.accuracy || 101) || ko(a.name, b.name) :
		sort === 'pp' ? b.pp - a.pp || ko(a.name, b.name) : ko(a.name, b.name));
	const types = ALL_TYPES.filter(t => moves.some(m => m.type === t));
	const setS = (v: MoveSort) => { setSort(v); save('moveSort', v); };
	return <>
		{all && <div class="fk-box">
			<h3 class="sec">🃏 커스텀 기술 <small class="muted">{mine.length}/{CMOVE_MAX}</small></h3>
			{mine.map(c => { const m = moveData(c.id, gen); return m && <div class="fk-row"><button class="pick-row move" disabled={current.includes(c.id)} onClick={() => onPick(c.id)}>
				<span class="pm-icons"><TypeBadge type={m.type} small /><CatIcon cat={m.category} /></span>
				<span class="pick-name">{m.name}<small class="muted block">{m.desc}</small></span>
				<span class="mv-stats"><span><i>위력</i>{m.category === 'Status' ? '—' : m.basePower || '—'}</span><span><i>명중</i>{m.accuracy || '—'}</span><span><i>PP</i>{m.pp}</span></span></button>
				<button class="btn small" onClick={() => setEd(c)}>편집</button></div>; })}
			<button class="btn fk-add" disabled={mine.length >= CMOVE_MAX} onClick={() => setEd(newCMove())}>＋ 커스텀 기술 만들기</button>
		</div>}
		<input class="search" placeholder="기술 검색" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
		<div class="sort-bar"><span>정렬</span>{([['name', '가나다'], ['power', '위력'], ['type', '타입'], ['acc', '명중'], ['pp', 'PP']] as const).map(([k, l]) =>
			<button class={sort === k ? 'on' : ''} onClick={() => setS(k)}>{l}</button>)}</div>
		<div class="sort-bar"><span>분류</span>{([['', '전체'], ['Physical', '물리'], ['Special', '특수'], ['Status', '변화']] as const).map(([k, l]) =>
			<button class={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{l}</button>)}</div>
		<div class="type-filter"><button class={!type ? 'on' : ''} onClick={() => setType('')}>전체</button>
			{types.map(t => <button class={type === t ? 'on' : ''} onClick={() => setType(type === t ? '' : t)}><TypeBadge type={t} small /></button>)}</div>
		<p class="muted small">{shown.length}개</p>
		<div class="pick-list">
			{shown.map(m => <button class="pick-row move" disabled={current.includes(m.id)} onClick={() => onPick(m.id)}>
				<span class="pm-icons"><TypeBadge type={m.type} small /><CatIcon cat={m.category} /></span>
				<span class="pick-name">{m.name}<small class="muted block">{m.desc}</small></span>
				<span class="mv-stats"><span><i>위력</i>{m.category === 'Status' ? '—' : m.basePower || '—'}</span><span><i>명중</i>{m.accuracy || '—'}</span><span><i>PP</i>{m.pp}</span></span>
			</button>)}
		</div>
	</>;
}

export function AbilityPicker({ onPick }: { onPick: (id: string) => void }) {
	const [q, setQ] = useState('');
	const [ed, setEd] = useState<CAbility | null>(null), [ver, bump] = useState(0);
	const list = useMemo(() => Object.entries(RAW.abilities).filter(([, a]: [string, any]) => !a.cu).map(([id, a]: [string, any]) => ({ id, n: a.n as string })).sort((a, b) => ko(a.n, b.n)), [ver]);
	const mine = loadCAbilities();
	if (ed) return <CAbilityEditor a={ed} onDone={() => { setEd(null); bump(x => x + 1); }} />;
	return <>
		<div class="fk-box">
			<h3 class="sec">🃏 커스텀 특성 <small class="muted">{mine.length}/{CAB_MAX}</small></h3>
			{mine.map(a => <div class="fk-row"><button class="pick-row" onClick={() => onPick(a.id)}><span class="pick-name">{a.n}<small class="muted block">{abilityDesc(a.id)}</small></span></button>
				<button class="btn small" onClick={() => setEd(a)}>편집</button></div>)}
			<button class="btn fk-add" disabled={mine.length >= CAB_MAX} onClick={() => setEd(newCAbility())}>＋ 커스텀 특성 만들기</button>
		</div>
		<input class="search" placeholder="특성 검색" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
		<div class="pick-list">{list.filter(a => matches(q, a.n, a.id)).sort((a, b) => qRank(q, a.n) - qRank(q, b.n)).map(a => <button class="pick-row" onClick={() => onPick(a.id)}>
			<span class="pick-name">{a.n}<small class="muted block">{abilityDesc(a.id)}</small></span></button>)}</div>
	</>;
}

/** 커스텀 기술 만들기·고치기 (custom-move.ts) */
export function CMoveEditor({ m: m0, gen, onDone }: { m: CMove; gen: Gen; onDone: () => void }) {
	const isNew = !loadCMoves().some(x => x.id === m0.id);
	const [m, setM] = useState<CMove>(() => JSON.parse(JSON.stringify(m0)));
	const [open, setOpen] = useState<number | null>(null), [pickAn, setPickAn] = useState(false), [pickBase, setPickBase] = useState(false);
	const baseInfo: any = m.base && canBaseMove(m.base) ? (RAW.moves as any)[m.base] : null, tLock = baseTargetLocked(m);
	const up = (p: Partial<CMove>) => setM({ ...m, ...p });
	const st = m.cat === 'Status';
	const setFx = (i: number, f: MFx) => { const fx = m.fx.slice(); fx[i] = f; up({ fx }); };
	const done = () => { const n = m.n.trim().slice(0, 12); if (!n) { toast('이름을 넣어 주세요'); return; }
		const list = loadCMoves(), i = list.findIndex(x => x.id === m.id), g = tidyMove({ ...m, n, d: m.d?.trim() || undefined });
		if (i >= 0) list[i] = g; else list.push(g);
		saveCMoves(list); toast(`${n} ${isNew ? '만들었습니다' : '저장했습니다'}`); onDone(); };
	const del = async () => { if (!(await confirmBox('커스텀 기술 지우기', `${m.n}${'\n'}이 기술을 넣어 둔 포켓몬은 그 칸의 기술을 쓸 수 없게 됩니다. 정말 지울까요?`, '지운다', '그만두기'))) return; saveCMoves(loadCMoves().filter(x => x.id !== m.id)); onDone(); };
	const sel = (v: string | undefined, opts: [string, string][], on: (v: string) => void) => <select value={v || ''} onChange={e => on((e.target as HTMLSelectElement).value)}>{opts.map(([k, l]) => <option value={k}>{l}</option>)}</select>;
	const numIn = (v: number | undefined, on: (n: number) => void, min: number, max: number) => <input class="ca-num" type="number" min={min} max={max} value={v ?? ''} onInput={e => { const x = parseInt((e.target as HTMLInputElement).value, 10); if (!isNaN(x)) on(Math.max(min, Math.min(max, x))); }} />;
	if (pickAn) return <><p class="muted small">연출(애니메이션·효과음)을 빌릴 기술을 골라 주세요.</p><MovePicker gen={gen} species="" current={[]} onPick={id => { up({ an: id }); setPickAn(false); }} all={false} pool /></>;
	if (pickBase) return <><p class="muted small">바탕으로 삼을 기존 기술을 골라 주세요. 그 기술의 수치·고유 효과·연출을 가져옵니다.</p><MovePicker gen={gen} species="" current={[]} onPick={id => { if (!canBaseMove(id)) { toast('이 기술은 바탕으로 쓸 수 없어요'); return; } setM(fromBase(m, id)); setOpen(null); setPickBase(false); }} all={false} pool /></>;
	const fxOpts = MFX.filter(x => x.only !== (st ? 'attack' : 'status'));
	const seg = <K extends string>(items: [K, string][], v: K, on: (k: K) => void) => <div class="seg">{items.map(([k, l]) => <button class={v === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>;
	return <div class="ca-ed">
		<label class="field-label">이름<input value={m.n} maxLength={12} onInput={e => up({ n: (e.target as HTMLInputElement).value })} /></label>
		<label class="field-label">설명 <small class="muted">비워 두면 자동으로 만듭니다</small><input value={m.d || ''} maxLength={80} placeholder={autoMoveDesc(tidyMove(m))} onInput={e => up({ d: (e.target as HTMLInputElement).value })} /></label>
		<h3 class="sec">바탕 기술 <small class="muted">기존 기술의 효과·연출을 가져와 고침</small></h3>
		{baseInfo && <div class="mk-fx"><div class="mk-fx-head ca-base"><span class="mk-chip what">{baseInfo.n}</span><small>{baseInfo.d}</small></div>
			<button class="mk-x" aria-label="바탕 기술 빼기" onClick={() => up({ base: undefined })}><i /></button></div>}
		<button class="btn mk-add" onClick={() => setPickBase(true)}>{baseInfo ? '다른 기술로 바꾸기' : '＋ 기존 기술을 바탕으로'}</button>
		{baseInfo && <p class="muted small">바탕 기술의 고유 효과는 그대로 남고, 아래에서 고친 타입·수치와 추가 효과가 덮어쓰거나 더해집니다. 위력이 상황에 따라 정해지는 기술은 위력 칸이 적용되지 않아요.</p>}
		<h3 class="sec">타입</h3>
		<div class="type-filter fk-types">{ALL_TYPES.filter(t => t !== 'Stellar').map(t => <button class={m.type === t ? 'on' : ''} onClick={() => up({ type: t })}><TypeBadge type={t} small /></button>)}</div>
		<h3 class="sec">기본 수치</h3>
		<div class="set-row"><span>분류</span>{seg([['Physical', '물리'], ['Special', '특수'], ['Status', '변화']], m.cat, k => { if (baseInfo && (k === 'Status') !== st) { toast('바탕 기술이 있으면 공격 기술과 변화 기술 사이는 바꿀 수 없어요'); return; } up({ cat: k, fx: m.fx.filter(f => mfxDef(f.k)?.only !== (k === 'Status' ? 'attack' : 'status')) }); })}</div>
		<div class="mk-nums">
			<label class="mk-num"><span>위력</span>{st ? <input value="—" disabled /> : numIn(m.bp, n => up({ bp: n }), 1, 250)}</label>
			<label class="mk-num"><span>명중 <small>(0=필중)</small></span>{numIn(m.acc, n => up({ acc: n }), 0, 100)}</label>
			<label class="mk-num"><span>PP</span>{numIn(m.pp, n => up({ pp: n }), 1, 40)}</label>
			<label class="mk-num"><span>우선도</span>{numIn(m.pri, n => up({ pri: n }), -7, 5)}</label>
		</div>
		<div class="set-row"><span>대상</span>{tLock ? <small class="muted">바탕 기술 그대로</small> : seg(TARGETS, m.target, k => up({ target: k }))}</div>
		<div class="mk-flags">{MOVE_FLAGS.map(([k, l]) => <label class="check"><input type="checkbox" checked={m.flags.includes(k)} onChange={() => up({ flags: m.flags.includes(k) ? m.flags.filter(x => x !== k) : [...m.flags, k] })} /> {l} 기술</label>)}
			{!st && <label class="check"><input type="checkbox" checked={!!m.crit} onChange={() => up({ crit: !m.crit })} /> 반드시 급소</label>}</div>
		<h3 class="sec">추가 효과 <small class="muted">{m.fx.length}/{MFX_MAX} (눌러서 고침)</small></h3>
		{m.fx.map((f, i) => { const [w, n, v] = mfxText(f, m.cat), d = mfxDef(f.k)!; return <div class={'mk-fx' + (open === i ? ' open' : '')}>
			<button class="mk-fx-head" onClick={() => setOpen(open === i ? null : i)}><span class="mk-chip when">{w}</span><i class="mk-arrow" /><span class="mk-chip what">{n}</span>{v && <b class="mk-val">{v}</b>}</button>
			<button class="mk-x" aria-label="이 효과 지우기" onClick={() => { up({ fx: m.fx.filter((_, k) => k !== i) }); setOpen(null); }}><i /></button>
			{open === i && <div class="ca-form">
				<label class="ca-what"><span>무엇을</span>{sel(f.k, fxOpts.map(x => [x.id, x.name]), k => { const nd = mfxDef(k)!; setFx(i, { k, ...(nd.def || {}) }); })}</label>
				{d.a && <label><span>대상</span>{sel(f.a, d.a === 'stat' ? CSTATS : d.a === 'status' ? STATUSES : d.a === 'weather' ? WEATHERS : TERRAINS, a => setFx(i, { ...f, a }))}</label>}
				{d.n === 'rank' && <label><span>랭크</span>{numIn(f.n, n => setFx(i, { ...f, n }), -6, 6)}</label>}
				{d.n === 'pct' && <label><span>%</span>{numIn(f.n, n => setFx(i, { ...f, n }), 1, 100)}</label>}
				{d.n === 'hits' && <label><span>횟수</span>{sel(String(f.n || 2), [['2', '2회'], ['3', '3회'], ['25', '2~5회']], n => setFx(i, { ...f, n: +n }))}</label>}
				{d.c && !st && <label><span>확률 %</span>{numIn(f.c, c => setFx(i, { ...f, c }), 1, 100)}</label>}
			</div>}</div>; })}
		<button class="btn mk-add" disabled={m.fx.length >= MFX_MAX} onClick={() => { up({ fx: [...m.fx, newMFx(m.cat)] }); setOpen(m.fx.length); }}>＋ 효과 추가</button>
		<h3 class="sec">연출</h3>
		<button class="pick-row" onClick={() => setPickAn(true)}><span class="pick-name">{moveKo(m.an)}의 연출을 빌림<small class="muted block">기존 기술의 애니메이션·효과음을 그대로 씁니다</small></span><span class="btn small">바꾸기</span></button>
		<div class="ca-btns">{!isNew && <button class="btn danger" onClick={del}>삭제</button>}<button class="btn ghost" onClick={onDone}>그만두기</button><button class="btn primary" onClick={done}>{isNew ? '만들기' : '저장'}</button></div>
	</div>;
}
/** 커스텀 특성 만들기·고치기 (custom-ability.ts): 「언제 · 조건 → 무엇을」 규칙을 네 줄까지 */
export function CAbilityEditor({ a: a0, onDone }: { a: CAbility; onDone: () => void }) {
	const isNew = !loadCAbilities().some(x => x.id === a0.id);
	const [a, setA] = useState<CAbility>(() => JSON.parse(JSON.stringify(a0)));
	const [open, setOpen] = useState<number | null>(isNew ? 0 : null);
	const bases = basesOf(a);
	const [bq, setBq] = useState<string | null>(null);
	const AB: any = RAW.abilities;
	const bfound = bq === null ? [] : Object.keys(AB).filter(id => canBase(id) && !bases.includes(id) && (!bq.trim() || matches(bq, AB[id].n, id))).sort((x, y) => AB[x].n.localeCompare(AB[y].n, 'ko')).slice(0, 40);
	const setRule = (i: number, r: CRule) => { const rules = a.rules.slice(); rules[i] = r; setA({ ...a, rules }); };
	const done = () => { const n = a.n.trim().slice(0, 12); if (!n) { toast('이름을 넣어 주세요'); return; } if (!a.rules.length && !bases.length) { toast('바탕 특성이나 효과를 하나 이상 넣어 주세요'); return; }
		const list = loadCAbilities(), i = list.findIndex(x => x.id === a.id), g = { ...a, n, d: a.d?.trim() || undefined, base: bases.length ? bases : undefined };
		if (i >= 0) list[i] = g; else list.push(g);
		saveCAbilities(list); toast(`${n} ${isNew ? '만들었습니다' : '저장했습니다'}`); onDone(); };
	const del = async () => { if (!(await confirmBox('커스텀 특성 지우기', `${a.n}${'\n'}이 특성을 지닌 포켓몬은 특성이 없는 것처럼 싸우게 됩니다. 정말 지울까요?`, '지운다', '그만두기'))) return; saveCAbilities(loadCAbilities().filter(x => x.id !== a.id)); onDone(); };
	const sel = (v: string | undefined, opts: [string, string][], on: (v: string) => void, none?: string) => <select value={v || ''} onChange={e => on((e.target as HTMLSelectElement).value)}>
		{none !== undefined && <option value="">{none}</option>}{opts.map(([k, l]) => <option value={k}>{l}</option>)}</select>;
	const numIn = (v: number | undefined, on: (n: number) => void, step = 1, min = -6, max = 6) => <input class="ca-num" type="number" step={step} min={min} max={max} value={v ?? ''} onInput={e => { const x = parseFloat((e.target as HTMLInputElement).value); if (!isNaN(x)) on(Math.max(min, Math.min(max, x))); }} />;
	const TYPES: [string, string][] = ALL_TYPES.filter(t => t !== 'Stellar').map(t => [t, typeKo(t)]);
	const ruleForm = (r: CRule, i: number) => { const d = effDef(r.e)!, up = (p: Partial<CRule>) => setRule(i, { ...r, ...p }), mvw = r.w === 'use' || r.w === 'hit' || r.w === 'afterhit';
		const f = r.f || {}, s = r.s || {}, uf = (p: any) => { const n: any = { ...f, ...p }; for (const k in n) if (!n[k]) delete n[k]; up({ f: Object.keys(n).length ? n : undefined }); }, us = (p: any) => { const n: any = { ...s, ...p }; for (const k in n) if (!n[k]) delete n[k]; up({ s: Object.keys(n).length ? n : undefined }); };
		const effs = EFFECTS.filter(x => x.on.includes(r.w));
		return <div class="ca-form">
			<label><span>언제</span>{sel(r.w, WHENS as any, w => { const nr = newRule(w as When); setRule(i, { ...nr, s: r.s, f: (w === 'use' || w === 'hit' || w === 'afterhit') ? r.f : undefined }); })}</label>
			{mvw && <><label><span>기술 타입</span>{sel(f.type, TYPES, v => uf({ type: v }), '모든 타입')}</label>
				<label><span>기술 분류</span>{sel(f.cat, CATS, v => uf({ cat: v }), '상관없음')}</label>
				<label><span>기술 성질</span>{sel(f.flag, FLAGS, v => uf({ flag: v }), '상관없음')}</label>
				<label><span>상성</span>{sel(f.eff, EFFS.map(([k, l]) => [k, l + ' 기술']) as any, v => uf({ eff: v }), '상관없음')}</label>
				<label><span>위력 상한</span>{sel(f.bp ? String(f.bp) : '', [['60', '위력 60 이하'], ['80', '위력 80 이하']], v => uf({ bp: v ? +v : 0 }), '상관없음')}</label></>}
			<label><span>내 HP</span>{sel(s.hp, HPS, v => us({ hp: v }), '상관없음')}</label>
			<label><span>내 상태</span>{sel(s.st, [['any', '상태이상일 때'], ['none', '상태이상이 아닐 때'], ...STATUSES.map(([k, l]) => [k, l + ' 상태일 때'])] as any, v => us({ st: v }), '상관없음')}</label>
			<label><span>날씨</span>{sel(s.wx, WEATHERS, v => us({ wx: v }), '상관없음')}</label>
			<label><span>필드</span>{sel(s.tr, TERRAINS, v => us({ tr: v }), '상관없음')}</label>
			<label><span>도구</span>{sel(s.ni ? '1' : '', [['1', '도구가 없을 때']], v => us({ ni: !!v }), '상관없음')}</label>
			<label class="ca-what"><span>무엇을</span>{sel(r.e, effs.map(x => [x.id, x.name]), e => { const nd = effDef(e)!; setRule(i, { w: r.w, f: r.f, s: r.s, e, ...(nd.def || {}) }); })}</label>
			{d.a && <label><span>대상</span>{sel(r.a, d.a === 'stat' ? CSTATS : d.a === 'bstat' ? BATTLE_STATS : d.a === 'type' ? TYPES : d.a === 'status' ? (r.e === 'nostatus' ? [['all', '모든 상태이상'], ...STATUSES] : STATUSES.filter(x => x[0] !== 'frz' || true)) : d.a === 'weather' ? WEATHERS : TERRAINS, v => up({ a: v }))}</label>}
			{d.n && <label><span>{d.n === 'mult' ? '배율' : d.n === 'rank' ? '랭크' : d.n === 'pct' ? '% (최대 HP)' : '더하기'}</span>{d.n === 'mult' ? numIn(r.n, n => up({ n }), 0.1, 0, 4) : d.n === 'pct' ? numIn(r.n, n => up({ n }), 1, 1, 100) : d.n === 'rank' ? numIn(r.n, n => up({ n: Math.round(n) }), 1, -6, 6) : numIn(r.n, n => up({ n: Math.round(n) }), 1, 1, 5)}</label>}
			{d.c && <label><span>확률 %</span>{numIn(r.c, c => up({ c: Math.round(c) }), 1, 1, 100)}</label>}
		</div>; };
	return <div class="ca-ed">
		<label class="field-label">이름<input value={a.n} maxLength={12} onInput={e => setA({ ...a, n: (e.target as HTMLInputElement).value })} /></label>
		<label class="field-label">설명 <small class="muted">비워 두면 효과에서 자동으로 만듭니다</small><input value={a.d || ''} maxLength={80} placeholder={autoDesc(a)} onInput={e => setA({ ...a, d: (e.target as HTMLInputElement).value })} /></label>
		<h3 class="sec">바탕 특성 <small class="muted">{bases.length}/{BASE_MAX} · 기존 특성을 가져와 합침</small></h3>
		{bases.map(id => <div class="mk-fx"><div class="mk-fx-head ca-base"><span class="mk-chip what">{AB[id].n}</span><small>{AB[id].d}</small></div>
			<button class="mk-x" aria-label="이 바탕 특성 빼기" onClick={() => setA({ ...a, base: bases.filter(x => x !== id) })}><i /></button></div>)}
		{bq === null ? <button class="btn mk-add" disabled={bases.length >= BASE_MAX} onClick={() => setBq('')}>＋ 기존 특성 가져오기</button> : <div class="ca-pick">
			<div class="ca-pick-top"><input class="search" value={bq} placeholder="특성 이름 검색" onInput={e => setBq((e.target as HTMLInputElement).value)} /><button class="btn small" onClick={() => setBq(null)}>닫기</button></div>
			<div class="ca-pick-list">{bfound.map(id => <button onClick={() => { setA({ ...a, base: [...bases, id] }); setBq(null); }}><b>{AB[id].n}</b><small>{AB[id].d}</small></button>)}{!bfound.length && <p class="muted">해당하는 특성이 없어요</p>}</div>
		</div>}
		<h3 class="sec">추가 효과 <small class="muted">{a.rules.length}/{RULE_MAX} · 언제 → 무엇을 (눌러서 고침)</small></h3>
		{a.rules.map((r, i) => { const [n, v] = whatText(r); return <div class={'mk-fx' + (open === i ? ' open' : '')}>
			<button class="mk-fx-head" onClick={() => setOpen(open === i ? null : i)}><span class="mk-chip when">{whenText(r)}</span><i class="mk-arrow" /><span class="mk-chip what">{n}</span>{v && <b class="mk-val">{v}</b>}</button>
			<button class="mk-x" aria-label="이 효과 지우기" onClick={() => { setA({ ...a, rules: a.rules.filter((_, k) => k !== i) }); setOpen(null); }}><i /></button>
			{open === i && ruleForm(r, i)}</div>; })}
		<button class="btn mk-add" disabled={a.rules.length >= RULE_MAX} onClick={() => { setA({ ...a, rules: [...a.rules, newRule('use')] }); setOpen(a.rules.length); }}>＋ 효과 추가</button>
		<p class="muted small">예) 원격: 기술을 쓸 때 → 접촉하지 않는 기술로 · 예리함: 베기 기술을 쓸 때 → 위력 ×1.5 · 불가사의부적: 효과가 굉장하지 않은 기술을 맞을 때 → 무효 · 근성: 상태이상일 때 항상 → 내 공격 ×1.5</p>
		<div class="ca-btns">{!isNew && <button class="btn danger" onClick={del}>삭제</button>}<button class="btn ghost" onClick={onDone}>그만두기</button><button class="btn primary" onClick={done}>{isNew ? '만들기' : '저장'}</button></div>
	</div>;
}

/** 커스텀 도구 만들기·고치기 (custom-item.ts): 기존 도구를 바탕으로 최대 3개까지 합침 */
export function CItemEditor({ it: it0, onDone }: { it: CItem; onDone: () => void }) {
	const isNew = !loadCItems().some(x => x.id === it0.id);
	const [it, setIt] = useState<CItem>(() => JSON.parse(JSON.stringify(it0)));
	const bases = ibasesOf(it), IT: any = RAW.items;
	const [bq, setBq] = useState<string | null>(isNew ? '' : null);
	const found = bq === null ? [] : Object.keys(IT).filter(id => canBaseItem(id) && !bases.includes(id) && (!bq.trim() || matches(bq, IT[id].n, id))).sort((x, y) => IT[x].n.localeCompare(IT[y].n, 'ko')).slice(0, 40);
	const done = () => { const n = it.n.trim().slice(0, 12); if (!n) { toast('이름을 넣어 주세요'); return; } if (!bases.length) { toast('바탕 도구를 하나 이상 골라 주세요'); return; }
		const list = loadCItems(), i = list.findIndex(x => x.id === it.id), g = { ...it, n, d: it.d?.trim() || undefined, base: bases };
		if (i >= 0) list[i] = g; else list.push(g);
		saveCItems(list); toast(`${n} ${isNew ? '만들었습니다' : '저장했습니다'}`); onDone(); };
	const del = async () => { if (!(await confirmBox('커스텀 도구 지우기', `${it.n}${'\n'}이 도구를 지닌 포켓몬은 도구가 없는 것처럼 싸우게 됩니다. 정말 지울까요?`, '지운다', '그만두기'))) return; saveCItems(loadCItems().filter(x => x.id !== it.id)); onDone(); };
	return <div class="ca-ed">
		<label class="field-label">이름<input value={it.n} maxLength={12} onInput={e => setIt({ ...it, n: (e.target as HTMLInputElement).value })} /></label>
		<label class="field-label">설명 <small class="muted">비워 두면 바탕 도구에서 자동으로 만듭니다</small><input value={it.d || ''} maxLength={80} placeholder={autoItemDesc(it)} onInput={e => setIt({ ...it, d: (e.target as HTMLInputElement).value })} /></label>
		<h3 class="sec">바탕 도구 <small class="muted">{bases.length}/{IBASE_MAX} · 기존 도구의 효과를 가져와 합침</small></h3>
		{bases.map(id => <div class="mk-fx"><div class="mk-fx-head ca-base"><ItemIcon item={id} /><span class="mk-chip what">{IT[id].n}</span><small>{itemDesc(id)}</small></div>
			<button class="mk-x" aria-label="이 바탕 도구 빼기" onClick={() => setIt({ ...it, base: bases.filter(x => x !== id) })}><i /></button></div>)}
		{bq === null ? <button class="btn mk-add" disabled={bases.length >= IBASE_MAX} onClick={() => setBq('')}>＋ 기존 도구 가져오기</button> : <div class="ca-pick">
			<div class="ca-pick-top"><input class="search" value={bq} placeholder="도구 이름 검색" onInput={e => setBq((e.target as HTMLInputElement).value)} /><button class="btn small" onClick={() => setBq(null)}>닫기</button></div>
			<div class="ca-pick-list">{found.map(id => <button onClick={() => { setIt({ ...it, base: [...bases, id] }); setBq(null); }}><b>{IT[id].n}</b><small>{itemDesc(id)}</small></button>)}{!found.length && <p class="muted">해당하는 도구가 없어요</p>}</div>
		</div>}
		<p class="muted small">예) 먹다남은음식 + 울퉁불퉁멧 · 구애스카프 + 생명의구슬 · 무거운부츠 + 돌격조끼. 그림은 첫 바탕 도구의 것을 씁니다. 열매나 기합의띠처럼 한 번 쓰고 사라지는 도구를 섞으면, 그것이 쓰이는 순간 도구가 통째로 사라져요. 메가스톤·Z크리스탈은 바탕으로 쓸 수 없습니다.</p>
		<div class="ca-btns">{!isNew && <button class="btn danger" onClick={del}>삭제</button>}<button class="btn ghost" onClick={onDone}>그만두기</button><button class="btn primary" onClick={done}>{isNew ? '만들기' : '저장'}</button></div>
	</div>;
}

type ItemSort = 'name' | 'popular';
function ItemPicker({ gen, onPick, cheat, species, onMega }: { gen: Gen; onPick: (id: string) => void; /** 치트 팀: 규칙과 관계없이 고를 수 있는 도구(레전드플레이트)도 */ cheat?: boolean; /** 치트 팀: 이 포켓몬의 커스텀 메가스톤을 맨 위에 */ species?: string; onMega?: (m: CMega) => void }) {
	const mine = species ? megasOf(species) : [];
	const [q, setQ] = useState('');
	const [filter, setFilter] = useState<'all' | 'battle' | 'berry' | 'mega' | 'z'>('all');
	const [sort, setSort] = useState<ItemSort>(() => load<ItemSort>('itemSort', 'popular'));
	const items = useMemo(() => allItems(gen, cheat).filter(i => !/mail$|^tr\d|^tm\d|fossil|shard/.test(i.id))
		.filter(i => filter === 'all' ? true : filter === 'mega' ? !!(i as any).mega : filter === 'z' ? !!(i as any).zt :
			filter === 'berry' ? i.id.endsWith('berry') : !(i as any).mega && !(i as any).zt && !i.id.endsWith('berry')), [gen, filter]);
	const popular = ['leftovers', 'lifeorb', 'choicescarf', 'choiceband', 'choicespecs', 'focussash', 'assaultvest', 'sitrusberry', 'lumberry', 'expertbelt', 'heavydutyboots', 'boosterenergy', 'blacksludge', 'eviolite', 'rockyhelmet', 'airballoon', 'lightclay', 'covertcloak', 'clearamulet', 'loadeddice', 'mirrorherb', 'weaknesspolicy', 'safetygoggles', 'quickclaw'];
	const shown = items.filter(i => matches(q, i.n, i.id)).sort((a, b) => {
		const r = qRank(q, a.n) - qRank(q, b.n);
		if (r) return r;
		if (sort === 'popular') {
			const pa = popular.indexOf(a.id), pb = popular.indexOf(b.id);
			const d = (pa < 0 ? 999 : pa) - (pb < 0 ? 999 : pb);
			if (d) return d;
		}
		return ko(a.n, b.n);
	});
	const setS = (v: ItemSort) => { setSort(v); save('itemSort', v); };
	const [ied, setIed] = useState<CItem | null>(null), [, ibump] = useState(0);
	const myItems = cheat && CITEM_ON ? loadCItems() : [];
	if (ied) return <CItemEditor it={ied} onDone={() => { setIed(null); ibump(x => x + 1); }} />;
	return <>
		{cheat && CITEM_ON && <div class="fk-box">
			<h3 class="sec">🃏 커스텀 도구 <small class="muted">{myItems.length}/{CITEM_MAX}</small></h3>
			{myItems.map(c => <div class="fk-row"><button class="pick-row" onClick={() => onPick(c.id)}><ItemIcon item={c.id} /><span class="pick-name">{c.n}<small class="muted block">{itemDesc(c.id)}</small></span></button>
				<button class="btn small" onClick={() => setIed(c)}>편집</button></div>)}
			<button class="btn fk-add" disabled={myItems.length >= CITEM_MAX} onClick={() => setIed(newCItem())}>＋ 커스텀 도구 만들기</button>
		</div>}
		{species && onMega && <div class="fk-box">
			<h3 class="sec">🃏 커스텀 메가스톤 <small class="muted">{mine.length}/{CMEGA_PER}</small></h3>
			{mine.map(m => <div class="fk-row"><button class="pick-row" onClick={() => onPick(stoneIdOf(m.id))}><MiniSprite species={m.id} gen={gen} size={40} />
				<span class="pick-name">{m.stone}<small class="muted block">{speciesKo(species)} → {m.n} {m.t.map(t => <TypeBadge type={t} small />)}</small></span></button>
				<button class="btn small" onClick={() => onMega(m)}>편집</button></div>)}
			<button class="btn fk-add" disabled={mine.length >= CMEGA_PER} onClick={() => { const m = startCMega(species); if (m) onMega(m); }}>＋ {speciesKo(species)}의 메가진화 만들기</button>
		</div>}
		<input class="search" placeholder="도구 검색" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
		<div class="sort-bar"><span>정렬</span>{([['popular', '자주 쓰는 순'], ['name', '가나다']] as const).map(([k, l]) =>
			<button class={sort === k ? 'on' : ''} onClick={() => setS(k)}>{l}</button>)}</div>
		<div class="sort-bar"><span>분류</span>{([['all', '전체'], ['battle', '지닌 도구'], ['berry', '열매'], ['mega', '메가스톤'], ['z', 'Z']] as const).map(([k, l]) =>
			<button class={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
		<div class="pick-list">
			<button class="pick-row" onClick={() => onPick('')}><span class="item-icon none" /><span class="pick-name">없음</span></button>
			{shown.map(i => <button class="pick-row" onClick={() => onPick(i.id)}>
				<ItemIcon item={i.id} />
				<span class="pick-name">{i.n}<small class="muted block">{itemDesc(i.id)}</small></span>
			</button>)}
		</div>
	</>;
}

const SP_PRESETS: [string, Partial<{ [k in StatID]: number }>][] = [
	['공격·스피드', { atk: 32, spe: 32, hp: 2 }], ['특공·스피드', { spa: 32, spe: 32, hp: 2 }],
	['HP·공격', { hp: 32, atk: 32, def: 2 }], ['HP·특공', { hp: 32, spa: 32, spd: 2 }],
	['HP·방어', { hp: 32, def: 32, spd: 2 }], ['HP·특방', { hp: 32, spd: 32, def: 2 }],
	['균형', { hp: 11, atk: 11, def: 11, spa: 11, spd: 11, spe: 11 }],
];

/** 팀 규칙 경고 (배틀타워 규칙 기준) */
function TeamWarnings({ sets }: { sets: PSet[] }) {
	const w: string[] = [];
	const items = sets.map(s => s.item).filter(Boolean);
	const dupItems = [...new Set(items.filter((it, i) => items.indexOf(it) !== i))];
	if (dupItems.length) w.push(`같은 도구가 여러 마리에게 있어요: ${dupItems.map(itemKo).join(', ')} (배틀타워 규칙에서는 금지 — 자동으로 다른 도구로 바뀝니다)`);
	const nums = sets.map(s => speciesData(toID(s.species), 9)?.num);
	if (nums.some((n, i) => nums.indexOf(n) !== i)) w.push('같은 종류의 포켓몬이 2마리 이상 있어요.');
	w.push(...teamRuleWarnings(ruleById(loadSettings().battleRule), sets));
	const noMoves = sets.filter(s => !s.moves.length).map(s => s.name);
	if (noMoves.length) w.push(`기술이 없는 포켓몬: ${noMoves.join(', ')}`);
	const megas = sets.filter(s => RAW.items[s.item]?.mega);
	if (megas.length > 1) w.push(`메가스톤이 ${megas.length}개예요. 한 배틀에 메가진화는 1번만 할 수 있어요.`);
	const wrongMega = sets.filter(s => RAW.items[s.item]?.mega && !megaStonesFor(s.species).includes(s.item));
	if (wrongMega.length) w.push(`맞지 않는 메가스톤: ${wrongMega.map(s => `${s.name}(${itemKo(s.item)})`).join(', ')}`);
	const zs = sets.filter(s => RAW.items[s.item]?.zt);
	if (zs.length > 1) w.push(`Z크리스탈이 ${zs.length}개예요. Z기술은 한 배틀에 1번만 쓸 수 있어요.`);
	const choiceStatus = sets.filter(s => /^choice/.test(s.item) && s.moves.some(m => moveData(m, 9)?.category === 'Status'));
	if (choiceStatus.length) w.push(`구애 도구 + 변화 기술: ${choiceStatus.map(s => s.name).join(', ')} (변화 기술에 묶이면 곤란해요)`);
	const av = sets.filter(s => s.item === 'assaultvest' && s.moves.some(m => moveData(m, 9)?.category === 'Status'));
	if (av.length) w.push(`돌격조끼를 들면 변화 기술을 쓸 수 없어요: ${av.map(s => s.name).join(', ')}`);
	if (sets.length && sets.length < 3) w.push('3마리 이상이어야 배틀에 쓸 수 있어요.');
	if (!w.length) return null;
	return <div class="notice">{w.map(x => <div>⚠ {x}</div>)}</div>;
}

/** 팀 상성 분석: 타입별로 약점인 포켓몬 수 / 반감 이하인 포켓몬 수 */
function TeamAnalysis({ sets }: { sets: PSet[] }) {
	const types = ALL_TYPES.filter(t => t !== 'Stellar');
	const rows = types.map(t => {
		let weak = 0, resist = 0;
		for (const s of sets) {
			const sd = speciesData(toID(s.species), 9);
			if (!sd) continue;
			let e = typeEff(t, sd.t);
			const ab = toID(s.ability);
			if ((t === 'Ground' && (ab === 'levitate' || s.item === 'airballoon')) || (t === 'Water' && ['waterabsorb', 'stormdrain', 'dryskin'].includes(ab)) ||
				(t === 'Electric' && ['voltabsorb', 'motordrive', 'lightningrod'].includes(ab)) || (t === 'Fire' && ['flashfire', 'wellbakedbody'].includes(ab)) ||
				(t === 'Grass' && ab === 'sapsipper')) e = 0;
			if (e > 1) weak++; else if (e < 1) resist++;
		}
		return { t, weak, resist };
	});
	const danger = rows.filter(r => r.weak >= 3 || (r.weak >= 2 && r.resist === 0));
	const cover = new Set<string>();
	for (const s of sets) for (const m of s.moves) { const md = moveData(m, 9); if (md && md.category !== 'Status') cover.add(md.type); }
	const unhit = types.filter(def => ![...cover].some(atk => typeEff(atk, [def]) > 1));
	return <div class="team-analysis">
		<h3 class="sec">팀 상성 분석</h3>
		<div class="ta-grid">{rows.map(r => <div class={'ta-cell' + (r.weak >= 3 ? ' bad' : r.weak >= 2 && r.resist === 0 ? ' warn' : '')}>
			<TypeBadge type={r.t} small /><span class="ta-w">약 {r.weak}</span><span class="ta-r">반 {r.resist}</span></div>)}</div>
		{danger.length > 0 && <p class="small">⚠ 주의할 약점: {danger.map(r => typeKo(r.t)).join(', ')}</p>}
		<p class="small muted">공격 기술 타입 {cover.size}종 · 효과 굉장으로 찌를 수 없는 타입: {unhit.length ? unhit.map(typeKo).join(', ') : '없음'}</p>
	</div>;
}
