/** 배틀 기록 보기 (배틀 화면의 「배틀 기록」 창)
 *  기록은 글자 줄(log) 그대로 두고 — 「기록 복사」·리플레이가 씀 — 줄마다 어떤 일인지(meta: 배틀 화면이 그 줄을 넣을 때의 프로토콜 명령·누구·기술)만 곁에 적어 둔 것으로 묶어 그림.
 *  턴 띠 → 기술 하나와 그 결과(HP 변화·상성·반동·열매)를 한 칸으로, 교체·메가진화·테라스탈은 띠 한 줄, 날씨·턴 끝 효과는 작은 안내 줄. 최근 턴이 위. */
import { h } from 'preact';
import { PokeIcon, TYPE_COLOR } from './core';
import { moveData, moveKo, toID } from '../data';

export interface LogMeta { /** 프로토콜 명령 (move, switch, -damage …) */ c: string; foe?: boolean; /** 그때의 포켓몬 (아이콘) */ sp?: string; nick?: string; /** 기술 id */ mv?: string; /** [from] */ from?: string; /** 턴 끝의 날씨 안내([upkeep]) */ up?: boolean }
type Item = { t: 'act'; foe: boolean; sp: string; nick: string; mv: string; body: any[] } | { t: 'loose'; body: any[] } | { t: 'ev'; foe?: boolean; gold?: boolean; text: string } | { t: 'field'; text: string };

const HP_RE = /^\s*└ (상대 )?(.+) HP (\d+)(%?) → (\d+)(?:%| \/ (\d+))? \(([+−])(\d+)%?\)$/;
const EVENT = new Set(['switch', 'drag', 'replace', '-mega', '-primal', '-burst', '-terastallize', 'detailschange', '-zpower']);
const GOLD = new Set(['-mega', '-primal', '-burst', '-terastallize', 'detailschange', '-zpower']);
const FIELD = new Set(['-weather', '-fieldstart', '-fieldend', '-sidestart', '-sideend', 'upkeep']);
/** 턴이 끝날 때 들어오는 데미지·회복 (기술 칸에 넣지 않음) */
const RESIDUAL = /^(psn|tox|brn|Leech Seed|Sandstorm|Hail|Salt Cure|Curse|Nightmare|partiallytrapped|Grassy Terrain|Aqua Ring|Ingrain|Wish|item: (Leftovers|Black Sludge|Sticky Barb)|ability: (Poison Heal|Rain Dish|Ice Body|Dry Skin|Solar Power|Bad Dreams)|move: (Bind|Wrap|Fire Spin|Whirlpool|Sand Tomb|Clamp|Infestation|Magma Storm|Snap Trap|Thunder Cage|Future Sight|Doom Desire|Wish|Leech Seed))/;

function HpRow({ m }: { m: RegExpExecArray }) {
	const foe = !!m[1], pct = !!m[4], a = +m[3], b = +m[5], max = +m[6] || 100, up = m[7] === '+';
	const w0 = pct ? a : Math.round(a / max * 100), w = pct ? b : Math.round(b / max * 100);
	return <div class="g3-hp"><span class={'g3-who ' + (foe ? 'foe' : 'me')}>{m[2]}</span>
		<span class="g3-bar"><i class="was" style={{ width: Math.max(w, w0) + '%' }} /><i class={w > 50 ? 'g' : w > 20 ? 'y' : 'r'} style={{ width: w + '%' }} /></span>
		<span class="g3-num">{a}{pct ? '%' : ''} → <b>{b}{pct ? '%' : ''}</b></span><span class={'g3-d ' + (up ? 'up' : 'dn')}>{up ? '+' : '−'}{m[8]}{pct ? '%' : ''}</span></div>;
}
const clean = (l: string) => l.replace(/^\((.*)\)$/, '$1');

export function BattleLog({ log, meta }: { log: string[]; meta: (LogMeta | undefined)[] }) {
	// 턴별로 나눔 (맨 앞의 승부 시작 줄들은 '시작' 묶음)
	const turns: { title: string; idx: number[] }[] = [];
	log.forEach((l, i) => { if (l.startsWith('──')) turns.push({ title: l.replace(/[─\s]/g, ''), idx: [] }); else { if (!turns.length) turns.push({ title: '시작', idx: [] }); turns[turns.length - 1].idx.push(i); } });
	const build = (idx: number[]): Item[] => {
		const out: Item[] = []; let cur: Item | null = null;
		const loose = () => { if (!cur || (cur.t !== 'act' && cur.t !== 'loose')) { cur = { t: 'loose', body: [] }; out.push(cur); } return cur as any; };
		for (const i of idx) {
			const l = log[i], m = meta[i], hp = HP_RE.exec(l);
			if (m?.c === 'move' && m.mv && !hp) { cur = { t: 'act', foe: !!m.foe, sp: m.sp || '', nick: m.nick || '', mv: m.mv, body: [] }; out.push(cur); continue; }
			const resid = !!m && (m.c === '-damage' || m.c === '-heal') && !!m.from && RESIDUAL.test(m.from);
			if (m && EVENT.has(m.c) && !hp) { out.push({ t: 'ev', foe: m.foe, gold: GOLD.has(m.c), text: l }); cur = null; continue; }
			// 날씨·필드·장막: 기술로 생긴 것(리플렉터·비바라기, 깨트리기로 장막 부수기)은 그 기술 칸 안에, 턴 끝 안내·시간이 다 된 것·특성으로 생긴 것은 칸 밖에
			if (m && FIELD.has(m.c) && !hp) {
				const ends = m.c === '-fieldend' || m.c === '-sideend';
				const inAct = cur?.t === 'act' && m.c !== 'upkeep' && !m.up && (ends ? /^move/.test(m.from || '') : !/^ability/.test(m.from || ''));
				if (inAct) { (cur as any).body.push(<div class="g3-note">{clean(l)}</div>); continue; }
				out.push({ t: 'field', text: clean(l) }); cur = null; continue;
			}
			// 턴 끝 효과·승부 결과·트레이너 대사(곁들인 정보 없음)는 기술 칸 밖에
			if ((resid || !m || m.c === 'win' || m.c === 'tie') && cur?.t === 'act') cur = null;
			const box = loose();
			if (hp) box.body.push(<HpRow m={hp} />);
			else if (m?.c === '-supereffective') box.body.push(<div class="g3-row"><span class="g3-tag super">{l}</span></div>);
			else if (m?.c === '-resisted') box.body.push(<div class="g3-row"><span class="g3-tag weak">{l}</span></div>);
			else if (m?.c === '-crit') box.body.push(<div class="g3-row"><span class="g3-tag crit">{l}</span></div>);
			else box.body.push(<div class={'g3-note' + (m?.c === 'faint' ? ' faint' : '')}>{clean(l)}</div>);
		}
		return out;
	};
	return <div class="g3">{turns.slice().reverse().map(t => <div class="g3-t" key={t.title}>
		<div class="g3-turn"><b>{t.title}</b></div>
		{build(t.idx).map(it => it.t === 'act' ? <div class={'g3-act ' + (it.foe ? 'foe' : 'me')}>
			<div class="g3-head">{it.sp && <PokeIcon species={it.sp} />}<span class="g3-name"><small>{it.foe ? '상대' : '내 편'}</small><b>{it.nick}</b></span>
				<span class="g3-mv" style={{ '--tc': TYPE_COLOR[(moveData(toID(it.mv), 9) as any)?.type] || '#aab6d8' } as any}><i />{moveKo(it.mv)}</span></div>
			{it.body}</div>
			: it.t === 'loose' ? <div class="g3-loose">{it.body}</div>
			: it.t === 'ev' ? <div class={'g3-note ev ' + (it.foe === undefined ? '' : it.foe ? 'foe' : 'me')}><i class={'dot' + (it.gold ? ' gold' : '')} />{it.text}</div>
			: <div class="g3-note field"><i class="dot blue" />{it.text}</div>)}
	</div>)}</div>;
}
