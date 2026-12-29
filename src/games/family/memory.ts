import { shuffle } from '../../lib/utils';
import { MEMORY_ITEMS, type MemoryEntry } from './memoryItems';
import type { MemoryLevel, MemoryOption, MemoryQuestion, MemoryQuestionKind, MemoryScene, MemoryTile } from './types';

export const MEMORY_LEVELS: Record<MemoryLevel, { label: string; emoji: string; note: string; items: number; cols: number; rows: number; look: number; answer: number; questions: number; kinds: MemoryQuestionKind[] }> = {
  kolay: { label: 'Kolay', emoji: '🧸', note: 'Çocuklar için', items: 6, cols: 4, rows: 2, look: 10, answer: 25, questions: 3, kinds: ['present', 'absent', 'count', 'missing', 'color'] },
  orta: { label: 'Orta', emoji: '🙂', note: 'Herkes için', items: 10, cols: 5, rows: 3, look: 8, answer: 20, questions: 3, kinds: ['present', 'absent', 'count', 'color', 'place', 'missing', 'changed'] },
  zor: { label: 'Zor', emoji: '🔥', note: 'Hafıza ustaları', items: 15, cols: 6, rows: 3, look: 7, answer: 15, questions: 4, kinds: ['present', 'absent', 'count', 'color', 'place', 'missing', 'changed'] },
};

export const MEMORY_COLORS = [
  { name: 'Kırmızı', hex: '#ef4444' },
  { name: 'Mavi', hex: '#3b82f6' },
  { name: 'Yeşil', hex: '#22c55e' },
  { name: 'Sarı', hex: '#facc15' },
  { name: 'Mor', hex: '#a855f7' },
  { name: 'Turuncu', hex: '#f97316' },
];

export const MEMORY_THEMES = [
  { name: 'Piknik Bahçesi', emoji: '🌳', groups: ['hayvan', 'yiyecek', 'doga', 'oyun'] },
  { name: 'Oyuncak Odası', emoji: '🧸', groups: ['oyun', 'esya', 'tasit', 'hayvan'] },
  { name: 'Sahil Keyfi', emoji: '🏖️', groups: ['hayvan', 'doga', 'tasit', 'yiyecek'] },
  { name: 'Gece Gökyüzü', emoji: '🌙', groups: ['doga', 'tasit', 'esya', 'oyun'] },
  { name: 'Mutfak Masası', emoji: '🍽️', groups: ['yiyecek', 'esya', 'doga', 'hayvan'] },
  { name: 'Şehir Gezisi', emoji: '🏙️', groups: ['tasit', 'yer', 'esya', 'oyun'] },
  { name: 'Orman Kampı', emoji: '⛺', groups: ['hayvan', 'doga', 'esya', 'yer'] },
  { name: 'Okul Bahçesi', emoji: '🏫', groups: ['esya', 'oyun', 'yiyecek', 'yer'] },
  { name: 'Karlı Tepe', emoji: '⛄', groups: ['hayvan', 'esya', 'tasit', 'doga'] },
  { name: 'Çiftlik Sabahı', emoji: '🚜', groups: ['hayvan', 'yiyecek', 'doga', 'tasit'] },
];

const byId = new Map(MEMORY_ITEMS.map(i => [i.id, i]));
export function memoryItem(id: string): MemoryEntry {
  return byId.get(id) ?? MEMORY_ITEMS[0];
}

export type FullQuestion = MemoryQuestion & { correct: number; focus: number[]; note: string };

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const opt = (id: string): MemoryOption => ({ label: memoryItem(id).name, emoji: memoryItem(id).emoji });

function choices(correct: MemoryOption, wrong: MemoryOption[]): { options: MemoryOption[]; correct: number } {
  const options = shuffle([correct, ...wrong.slice(0, 3)]);
  return { options, correct: options.indexOf(correct) };
}

function placeName(index: number, cols: number, rows: number): string {
  const r = Math.floor(index / cols), c = index % cols;
  const v = r === 0 ? 0 : r === rows - 1 ? 2 : 1;
  const x = (c + 0.5) / cols;
  const h = x < 0.34 ? 0 : x > 0.66 ? 2 : 1;
  return [
    ['Sol üstte', 'Üst ortada', 'Sağ üstte'],
    ['Sol ortada', 'Tam ortada', 'Sağ ortada'],
    ['Sol altta', 'Alt ortada', 'Sağ altta'],
  ][v][h];
}

export function createMemoryRound(level: MemoryLevel, recent: string[], previousTheme = -1): { scene: MemoryScene; questions: FullQuestion[]; used: string[] } {
  const cfg = MEMORY_LEVELS[level];
  const theme = pick(MEMORY_THEMES.map((_, i) => i).filter(i => i !== previousTheme));
  const groups = MEMORY_THEMES[theme].groups;
  const recentSet = new Set(recent);
  const fresh = (list: MemoryEntry[]) => [...shuffle(list.filter(i => !recentSet.has(i.id))), ...shuffle(list.filter(i => recentSet.has(i.id)))];
  const themed = fresh(MEMORY_ITEMS.filter(i => groups.includes(i.group)));
  const others = fresh(MEMORY_ITEMS.filter(i => !groups.includes(i.group)));
  const ordered = [...themed.filter(i => !recentSet.has(i.id)), ...others.filter(i => !recentSet.has(i.id)), ...themed.filter(i => recentSet.has(i.id)), ...others.filter(i => recentSet.has(i.id))];

  const kinds = shuffle(cfg.kinds).slice(0, cfg.questions);
  // Make sure the first question is a friendly one.
  if (kinds[0] === 'missing' || kinds[0] === 'changed') kinds.push(kinds.shift()!);

  const repeat = kinds.includes('count') ? 2 + Math.floor(Math.random() * (level === 'kolay' ? 2 : 3)) : 1;
  const uniqueCount = cfg.items - (repeat - 1);
  const chosen = ordered.slice(0, uniqueCount);
  const outside = shuffle(ordered.slice(uniqueCount, uniqueCount + 40));
  const ids = chosen.map(i => i.id);
  const counted = ids[0];
  const placed = shuffle([...ids, ...Array.from({ length: repeat - 1 }, () => counted)]);

  const size = cfg.cols * cfg.rows;
  const slots = shuffle(Array.from({ length: size }, (_, i) => i)).slice(0, placed.length);
  const tiles: (MemoryTile | null)[] = Array.from({ length: size }, () => null);
  const palette = shuffle(MEMORY_COLORS.map((_, i) => i));
  slots.forEach((slot, i) => { tiles[slot] = { item: placed[i], color: palette[i % palette.length] }; });
  const scene: MemoryScene = { theme, cols: cfg.cols, rows: cfg.rows, tiles };

  const singles = shuffle(ids.filter(id => id !== counted || repeat === 1));
  let singleAt = 0;
  const nextSingle = () => singles[singleAt++ % singles.length];
  let outAt = 0;
  const nextOut = (n: number) => { const r = outside.slice(outAt, outAt + n).map(i => i.id); outAt += n; return r; };
  const slotsOf = (id: string) => tiles.flatMap((t, i) => t?.item === id ? [i] : []);

  const questions: FullQuestion[] = kinds.map(kind => {
    switch (kind) {
      case 'present': {
        const id = nextSingle();
        return { kind, text: 'Bunlardan hangisi sahnede vardı?', ...choices(opt(id), nextOut(3).map(opt)), focus: slotsOf(id), note: memoryItem(id).name + ' sahnedeydi.' };
      }
      case 'absent': {
        const [id] = nextOut(1);
        const wrong = shuffle(ids).slice(0, 3).map(opt);
        return { kind, text: 'Bunlardan hangisi sahnede yoktu?', ...choices(opt(id), wrong), focus: [], note: memoryItem(id).name + ' sahnede hiç yoktu.' };
      }
      case 'count': {
        const start = Math.max(1, repeat - Math.floor(Math.random() * 3));
        const nums = [0, 1, 2, 3].map(i => start + i);
        const options = nums.map(n => ({ label: n + ' tane' }));
        return { kind, text: 'Sahnede kaç tane ' + memoryItem(counted).name.toLocaleLowerCase('tr-TR') + ' vardı?', subject: counted, options, correct: nums.indexOf(repeat), focus: slotsOf(counted), note: 'Sahnede ' + repeat + ' tane ' + memoryItem(counted).name.toLocaleLowerCase('tr-TR') + ' vardı.' };
      }
      case 'color': {
        const id = nextSingle();
        const slot = slotsOf(id)[0];
        const color = tiles[slot]!.color;
        const o = (c: number): MemoryOption => ({ label: MEMORY_COLORS[c].name, color: c });
        const wrong = shuffle(MEMORY_COLORS.map((_, i) => i).filter(c => c !== color)).map(o);
        return { kind, text: memoryItem(id).name + ' hangi renk kutunun içindeydi?', subject: id, ...choices(o(color), wrong), focus: [slot], note: memoryItem(id).name + ', ' + MEMORY_COLORS[color].name.toLocaleLowerCase('tr-TR') + ' kutudaydı.' };
      }
      case 'place': {
        const id = nextSingle();
        const slot = slotsOf(id)[0];
        const name = placeName(slot, cfg.cols, cfg.rows);
        const all = [...new Set(tiles.map((_, i) => placeName(i, cfg.cols, cfg.rows)))].filter(n => n !== name);
        return { kind, text: memoryItem(id).name + ' sahnenin neresindeydi?', subject: id, ...choices({ label: name }, shuffle(all).map(label => ({ label }))), focus: [slot], note: memoryItem(id).name + ' ' + name.toLocaleLowerCase('tr-TR') + ' duruyordu.' };
      }
      case 'missing': {
        const id = nextSingle();
        const slot = slotsOf(id)[0];
        const altered: MemoryScene = { ...scene, tiles: tiles.map((t, i) => i === slot ? null : t) };
        return { kind, text: 'Sahneden hangisi kayboldu?', altered, ...choices(opt(id), nextOut(3).map(opt)), focus: [slot], note: 'Kaybolan ' + memoryItem(id).name.toLocaleLowerCase('tr-TR') + ' idi.' };
      }
      case 'changed': {
        const id = nextSingle();
        const slot = slotsOf(id)[0];
        const [replacement] = nextOut(1);
        const altered: MemoryScene = { ...scene, tiles: tiles.map((t, i) => i === slot ? { item: replacement, color: t!.color } : t) };
        const wrong = shuffle(ids.filter(x => x !== id && (x !== counted || repeat === 1))).slice(0, 3).map(opt);
        return { kind, text: 'Sahnede yeni beliren hangisi?', altered, ...choices(opt(replacement), wrong), focus: [slot], note: memoryItem(id).name + ' yerine ' + memoryItem(replacement).name.toLocaleLowerCase('tr-TR') + ' gelmişti.' };
      }
    }
  });
  return { scene, questions, used: ids };
}
