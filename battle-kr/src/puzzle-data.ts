/** 배틀 퍼즐의 문제 */
import { spToEv, toSimTeam, type PSet } from './sets';
import { Session } from './engine';
import type { PuzzleCfg } from './puzzle-rules';
export interface Puzzle { id: string; name: string; /** 1~3 */ lv: number; rule: string; cfg: PuzzleCfg; mine: PSet[]; foes: PSet[]; hint: string; /** 정답 하나 (엔진 선택 줄) */ sol: string[] }
/** 세트 한 줄: '종/도구/특성/성격/능력 포인트(순서 hp.atk.def.spa.spd.spe)/테라/기술,기술…' */
export function setOf(line: string): PSet {
	const [species, item, ability, nature, sp, tera, moves] = line.split('/');
	const n = sp.split('.').map(Number), k = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
	return { name: '', species, item, ability, nature, moves: moves.split(','), level: 50, teraType: tera || undefined,
		evs: Object.fromEntries(k.map((x, i) => [x, spToEv(n[i] || 0)])) as any, ivs: Object.fromEntries(k.map(x => [x, 31])) as any };
}
const SV = 't_one.sv.yes.yes';
/** 문제: 무작위로 만든 판 가운데 풀이기(puzzle-solve.ts)가 「첫 수가 하나뿐이고, 가장 센 기술만 누르면 지는」 것만 고름.
 *  고치면 test/selfplay.html 의 __pz.solve 로 다시 확인할 것 */
export const PUZZLES: Puzzle[] = [
	{ id: 'p01', name: '북 치는 밤', lv: 1, rule: SV, cfg: { limit: 3, p1: [{}, { hp: 50 }, {}], p2: [{ hp: 80 }, { hp: 70 }] }, sol: ['move 3', 'move 1 terastallize', 'move 1'], hint: '상대가 첫 턴에 쓰는 기술이 통하지 않는 순간이 있어요. 그 한 턴을 준비에 쓰세요.',
		mine: ['azumarill/sitrusberry/hugepower/adamant/32.32.0.0.0.0/Water/aquajet,playrough,bellydrum,superpower', 'lopunny/silkscarf/limber/jolly/0.32.0.0.0.32/Fighting/fakeout,closecombat,uturn,healingwish', 'mimikyu/lifeorb/disguise/adamant/0.32.0.0.0.32/Ghost/shadowsneak,playrough,swordsdance,shadowclaw'].map(setOf),
		foes: ['dragapult/lifeorb/infiltrator/timid/0.0.0.32.0.32//dracometeor,shadowball,flamethrower', 'amoonguss/leftovers/regenerator/calm/32.0.0.0.32.0//spore,gigadrain,sludgebomb'].map(setOf) },
	{ id: 'p02', name: '헛손질', lv: 1, rule: SV, cfg: { limit: 3, p1: [{}, { hp: 15 }, {}], p2: [{ hp: 80 }, { hp: 60 }] }, sol: ['move 3', 'move 2', 'move 4 terastallize'], hint: '선공기 「기습」은 상대가 공격해 올 때만 성공합니다. 공격하지 않으면?',
		mine: ['mimikyu/lifeorb/disguise/adamant/0.32.0.0.0.32/Ghost/shadowsneak,playrough,swordsdance,shadowclaw', 'weavile/focussash/pressure/jolly/0.32.0.0.0.32/Ice/tripleaxel,knockoff,iceshard,swordsdance', 'toxapex/blacksludge/regenerator/bold/32.0.32.0.0.0/Fairy/toxic,haze,recover,surf'].map(setOf),
		foes: ['kingambit/blackglasses/defiant/adamant/32.32.0.0.0.0//suckerpunch,ironhead', 'corviknight/leftovers/mirrorarmor/impish/32.0.32.0.0.0//bravebird,roost'].map(setOf) },
	{ id: 'p03', name: '문 닫힌 사이', lv: 1, rule: SV, cfg: { limit: 3, p1: [{}, { hp: 50 }], p2: [{ hp: 50 }, { hp: 70 }] }, sol: ['switch 2', 'move 2', 'move 1 terastallize'], hint: '상대가 몸을 지키는 턴에는 때리지 말고, 데려올 포켓몬을 데려오세요.',
		mine: ['gengar/focussash/cursedbody/timid/0.0.0.32.0.32/Ghost/shadowball,sludgebomb,destinybond,hypnosis', 'kingdra/lifeorb/swiftswim/modest/0.0.0.32.0.32/Water/muddywater,dracometeor,hurricane,focusenergy'].map(setOf),
		foes: ['toxapex/blacksludge/regenerator/bold/32.0.32.0.0.0//banefulbunker,surf,recover', 'ursaluna/flameorb/guts/adamant/32.32.0.0.0.0//facade,earthquake'].map(setOf) },
	{ id: 'p04', name: '충격의 바통', lv: 1, rule: SV, cfg: { limit: 3, p1: [{}, {}, { hp: 15 }], p2: [{ hp: 60 }, { hp: 90 }] }, sol: ['move 2', 'switch 3', 'move 2', 'move 3'], hint: '쓰러뜨리면서 동시에 교체할 수 있는 기술이 있어요. 마지막은 빠른 한 방으로.',
		mine: ['rotomwash/sitrusberry/levitate/bold/32.0.32.0.0.0/Steel/hydropump,voltswitch,willowisp,painsplit', 'umbreon/leftovers/synchronize/calm/32.0.0.0.32.0/Poison/foulplay,wish,yawn,protect', 'weavile/focussash/pressure/jolly/0.32.0.0.0.32/Ice/tripleaxel,knockoff,iceshard,swordsdance'].map(setOf),
		foes: ['skarmory/leftovers/sturdy/impish/32.0.32.0.0.0//irondefense,bodypress,roost', 'volcarona/leftovers/flamebody/timid/0.0.0.32.0.32//quiverdance,fierydance,bugbuzz'].map(setOf) },
	{ id: 'p05', name: '길동무', lv: 2, rule: SV, cfg: { limit: 3, p1: [{ hp: 50 }, { hp: 50 }], p2: [{ hp: 80 }, { hp: 40 }] }, sol: ['switch 2', 'move 3', 'switch 2', 'move 2'], hint: '약한 공격 한 번에 쓰러질 체력이라면, 그것도 무기가 됩니다.',
		mine: ['pelipper/damprock/drizzle/modest/32.0.0.32.0.0/Ground/hurricane,surf,uturn,tailwind', 'gengar/focussash/cursedbody/timid/0.0.0.32.0.32/Ghost/shadowball,sludgebomb,destinybond,hypnosis'].map(setOf),
		foes: ['toxapex/blacksludge/regenerator/bold/32.0.32.0.0.0//banefulbunker,surf,recover', 'glimmora/focussash/corrosion/timid/0.0.0.32.0.32//stealthrock,powergem,sludgewave'].map(setOf) },
	{ id: 'p06', name: '위협의 값', lv: 2, rule: SV, cfg: { limit: 3, p1: [{}, { hp: 15 }], p2: [{}, {}] }, sol: ['move 3', 'switch 2', 'move 1', 'move 1'], hint: '교체로 들어온 포켓몬이 버틸 수 있으려면, 상대의 공격이 약해져 있어야 해요.',
		mine: ['rillaboom/miracleseed/grassysurge/adamant/0.32.0.0.0.32/Grass/grassyglide,woodhammer,uturn,swordsdance', 'gyarados/leftovers/intimidate/adamant/0.32.0.0.0.32/Ground/waterfall,dragondance,earthquake,thunderwave'].map(setOf),
		foes: ['weavile//pressure/jolly/0.32.0.0.0.32//knockoff,iceshard', 'volcarona/leftovers/flamebody/timid/0.0.0.32.0.32//quiverdance,fierydance,bugbuzz'].map(setOf) },
	{ id: 'p07', name: '남은 체력 2', lv: 2, rule: SV, cfg: { limit: 3, p1: [{}, { hp: 1 }], p2: [{}, { hp: 70 }] }, sol: ['switch 2', 'move 2 terastallize', 'switch 2', 'move 3'], hint: '마지막 일을 다 하고 쓰러지는 것도 교체입니다. 턴을 쓰지 않고 다음 포켓몬이 나와요.',
		mine: ['corviknight/leftovers/pressure/impish/32.0.32.0.0.0/Dragon/bodypress,irondefense,bravebird,roost', 'rillaboom/miracleseed/grassysurge/adamant/0.32.0.0.0.32/Grass/grassyglide,woodhammer,uturn,swordsdance'].map(setOf),
		foes: ['clefable/leftovers/unaware/bold/32.0.32.0.0.0//calmmind,moonblast', 'gengar/lifeorb/cursedbody/timid/0.0.0.32.0.32//shadowball,sludgebomb'].map(setOf) },
	{ id: 'p08', name: '먼저 쓰러진 꽃', lv: 2, rule: SV, cfg: { limit: 3, p1: [{ hp: 30 }, {}], p2: [{}, { hp: 50 }] }, sol: ['move 1', 'move 2', 'switch 2', 'move 1'], hint: '에스퍼 기술이 통하지 않는 포켓몬이 마지막에 서 있어야 해요. 그 턴을 어떻게 벌까요?',
		mine: ['venusaur/lifeorb/chlorophyll/modest/0.0.0.32.0.32/Fire/gigadrain,sludgebomb,weatherball,sleeppowder', 'umbreon/leftovers/synchronize/calm/32.0.0.0.32.0/Poison/foulplay,wish,yawn,protect'].map(setOf),
		foes: ['gyarados/leftovers/moxie/jolly/0.32.0.0.0.32//dragondance,waterfall,earthquake', 'alakazam/focussash/magicguard/timid/0.0.0.32.0.32//psychic,dazzlinggleam'].map(setOf) },
	{ id: 'p09', name: '문 뒤의 강철', lv: 3, rule: SV, cfg: { limit: 3, p1: [{}, {}, { hp: 15 }], p2: [{}, { hp: 90 }] }, sol: ['move 3', 'move 2 terastallize', 'move 1'], hint: '테라스탈은 공격뿐 아니라 버티는 데에도 씁니다. 약점 타입을 바꿔 보세요.',
		mine: ['gholdengo/leftovers/goodasgold/modest/32.0.0.32.0.0/Fairy/makeitrain,shadowball,nastyplot,thunderwave', 'gengar/focussash/cursedbody/timid/0.0.0.32.0.32/Ghost/shadowball,sludgebomb,destinybond,hypnosis', 'mimikyu/lifeorb/disguise/adamant/0.32.0.0.0.32/Ghost/shadowsneak,playrough,swordsdance,shadowclaw'].map(setOf),
		foes: ['heatran/leftovers/flashfire/modest/0.0.0.32.0.32//protect,lavaplume,earthpower', 'amoonguss/leftovers/regenerator/calm/32.0.0.0.32.0//spore,gigadrain,sludgebomb'].map(setOf) },
	{ id: 'p10', name: '풀숲의 질주', lv: 3, rule: SV, cfg: { limit: 4, p1: [{ hp: 30 }, { hp: 30 }], p2: [{ hp: 90 }, { hp: 50 }, { hp: 40 }] }, sol: ['move 1 terastallize', 'move 1', 'move 4', 'move 2'], hint: '땅이 풀로 덮여 있는 동안엔 빠른 공격이 먼저 나갑니다. 상대가 지키는 턴도 세어 두세요.',
		mine: ['rillaboom/miracleseed/grassysurge/adamant/0.32.0.0.0.32/Grass/grassyglide,woodhammer,uturn,swordsdance', 'hatterene/leftovers/magicbounce/quiet/32.0.0.32.0.0/Fairy/trickroom,psychic,drainingkiss,mysticalfire'].map(setOf),
		foes: ['greattusk/leftovers/protosynthesis/jolly/0.32.0.0.0.32//headlongrush,closecombat', 'dondozo/leftovers/unaware/impish/32.0.32.0.0.0//wavecrash,rest', 'heatran/leftovers/flashfire/modest/0.0.0.32.0.32//protect,lavaplume,earthpower'].map(setOf) },
	{ id: 'p11', name: '회복의 벽', lv: 3, rule: SV, cfg: { limit: 3, p1: [{}, {}, {}], p2: [{ hp: 40 }, { hp: 50 }] }, sol: ['switch 3', 'move 1 terastallize', 'move 4'], hint: '상대가 회복한 직후의 한 턴이 기회예요. 타입을 하나 더 강하게.',
		mine: ['umbreon/leftovers/synchronize/calm/32.0.0.0.32.0/Poison/foulplay,wish,yawn,protect', 'venusaur/lifeorb/chlorophyll/modest/0.0.0.32.0.32/Fire/gigadrain,sludgebomb,weatherball,sleeppowder', 'breloom/focussash/technician/adamant/0.32.0.0.0.32/Fighting/machpunch,bulletseed,spore,rocktomb'].map(setOf),
		foes: ['blissey/leftovers/naturalcure/calm/32.0.32.0.0.0//softboiled,seismictoss', 'volcarona/leftovers/flamebody/timid/0.0.0.32.0.32//quiverdance,fierydance,bugbuzz'].map(setOf) },
	{ id: 'p12', name: '되돌려 준 힘', lv: 3, rule: SV, cfg: { limit: 4, p1: [{ hp: 15 }, { hp: 15 }], p2: [{ hp: 70 }, { hp: 80 }, { hp: 70 }] }, sol: ['move 1', 'switch 2', 'move 1 terastallize', 'move 1'], hint: '상대의 공격이 올라간 만큼 돌려줄 수 있는 기술이 있어요. 반동으로 쓰러지는 순간까지 계산하세요.',
		mine: ['umbreon/leftovers/synchronize/calm/32.0.0.0.32.0/Poison/foulplay,wish,yawn,protect', 'kingdra/lifeorb/swiftswim/modest/0.0.0.32.0.32/Water/muddywater,dracometeor,hurricane,focusenergy'].map(setOf),
		foes: ['gyarados/leftovers/moxie/jolly/0.32.0.0.0.32//dragondance,waterfall,earthquake', 'skarmory/leftovers/sturdy/impish/32.0.32.0.0.0//irondefense,bodypress,roost', 'scizor/leftovers/technician/adamant/32.32.0.0.0.0//swordsdance,bulletpunch'].map(setOf) },
];

/** 문제의 시작 상태 그대로 배틀을 엶 (문제 보기·정답 풀이·풀이기) */
export function openPuzzle(z: Puzzle): Session {
	const s = new Session({ gen: 9 as any, doubles: false, aiSkill: 1, seed: [1, 2, 3, 4], ruleId: z.rule, puzzle: z.cfg,
		p1: { name: '나', team: toSimTeam(z.mine) as any }, p2: { name: '상대', team: toSimTeam(z.foes) as any } });
	s.start(); return s;
}
