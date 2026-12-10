/** 커스텀 트레이너 묶음(zip): 저장된 커스텀 트레이너의 이름·직함·대사·설정과 지금 쓰는 모습 그림(넣은 그림이든 빌려 쓰는 그림이든)
 *  zip 구조: trainers.json (목록) · images/<번호>-<이름>.png (트레이너마다 한 장). 팀은 담지 않음 — 불러온 뒤 내 팀을 맡김 */
import { readZip, writeZip, type ZipEntry } from './zip';
import { saveBlob } from './sprite-pack';
import { loadCTrainers, saveCTrainers, CT_MAX, CT_LINES, type CTrainer } from './custom-trainers';
import { SPRITE_URL, PLAYER_SPRITES } from './trainer-lines';
import { myTrainerSrc, addMyTrainer } from './user-sprites';
import { newId } from './store';
import { httpUrl } from './online';

interface PackEntry { title: string; name: string; lines: CTrainer['lines']; skill: CTrainer['skill']; music: CTrainer['music']; tower?: CTrainer['tower']; /** 원래 모습 id */ sprite: string; /** zip 안의 그림 경로 (못 담았으면 없음) */ image?: string }
const enc = new TextEncoder(), dec = new TextDecoder();
const dataUrlBytes = (u: string) => Uint8Array.from(atob(u.split(',')[1] || ''), c => c.charCodeAt(0));
const safe = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24) || 'trainer';
async function spriteBytes(id: string): Promise<Uint8Array | null> {
	try {
		if (id.startsWith('my:')) { const src = myTrainerSrc(id); return src ? dataUrlBytes(src) : null; }
		// 앱 안(오프라인 묶음)·같은 사이트의 그림은 바로 읽고, 쇼다운 그림 서버 것은 읽기가 막혀 있어 우리 서버를 거쳐 받음
		for (const u of [SPRITE_URL(id), httpUrl(`/trainer-sprite?id=${encodeURIComponent(id)}`)]) {
			try { const r = await fetch(u); if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x89 && b[1] === 0x50) return b; } } catch {}
		}
		return null;
	} catch { return null; }
}
/** 내보내기. 반환: [트레이너 수, 그림을 담지 못한 트레이너 이름들] */
export async function exportTrainers(list: CTrainer[] = loadCTrainers()): Promise<[number, string[]]> {
	if (!list.length) throw new Error('저장된 커스텀 트레이너가 없습니다');
	const files: ZipEntry[] = [], out: PackEntry[] = [], noImg: string[] = [];
	const imgOf = new Map<string, string>();   // 같은 모습을 여러 명이 쓰면 그림은 한 장
	for (const [i, t] of list.entries()) {
		let image = imgOf.get(t.sprite);
		if (!image) {
			const data = await spriteBytes(t.sprite);
			if (data) { image = `images/${String(i + 1).padStart(2, '0')}-${safe(t.name)}.png`; files.push({ name: image, data }); imgOf.set(t.sprite, image); } else noImg.push(t.name);
		}
		out.push({ title: t.title, name: t.name, lines: t.lines, skill: t.skill, music: t.music, ...(t.tower ? { tower: t.tower } : {}), sprite: t.sprite, ...(image ? { image } : {}) });
	}
	files.unshift({ name: 'trainers.json', data: enc.encode(JSON.stringify({ app: 'battlesim-kr', kind: 'custom-trainers', v: 1, trainers: out }, null, '\t')) });
	await saveBlob('배틀시뮬-커스텀트레이너.zip', writeZip(files));
	return [list.length, noImg];
}
/** 불러오기: 기존 것은 그대로 두고 새로 더함. 그림은 「내 그림」으로 들어감(기본 주인공 모습은 그대로). 반환: [더한 수, 자리가 없어 건너뛴 수] */
export async function importTrainers(file: File): Promise<[number, number]> {
	const entries = await readZip(await file.arrayBuffer());
	const meta = entries.find(e => e.name === 'trainers.json');
	let pack: any = null;
	try { pack = meta && JSON.parse(dec.decode(meta.data)); } catch {}
	if (pack?.kind !== 'custom-trainers' || !Array.isArray(pack.trainers)) throw new Error('커스텀 트레이너 묶음 파일이 아닙니다');
	const cur = loadCTrainers(), added: CTrainer[] = [], imgId = new Map<string, string>();
	let skipped = 0;
	for (const e of pack.trainers as PackEntry[]) {
		if (cur.length + added.length >= CT_MAX) { skipped++; continue; }
		let sprite = PLAYER_SPRITES[0].id;
		if (PLAYER_SPRITES.some(p => p.id === e.sprite)) sprite = e.sprite;
		else if (e.image) {
			const img = entries.find(x => x.name === e.image);
			if (img) {
				let id = imgId.get(e.image);
				if (!id) { try { id = await addMyTrainer(new Blob([img.data as BlobPart], { type: 'image/png' })); imgId.set(e.image, id); await new Promise(r => setTimeout(r, 2)); } catch {} }
				if (id) sprite = id;
			}
		}
		const str = (v: any, max: number, d = '') => typeof v === 'string' && v.trim() ? v.slice(0, max) : d;
		added.push({ id: newId(), title: str(e.title, 12), name: str(e.name, 12, '트레이너'), sprite, team: '', skill: e.skill === 's' || e.skill === 'h' ? e.skill : 'n',
			music: e.music === 'boss' || e.music === 'champion' ? e.music : 'battle',
			lines: { intro: str(e.lines?.intro, 80, CT_LINES.intro), win: str(e.lines?.win, 80, CT_LINES.win), lose: str(e.lines?.lose, 80, CT_LINES.lose) } });
	}
	if (added.length) saveCTrainers([...cur, ...added]);
	return [added.length, skipped];
}
