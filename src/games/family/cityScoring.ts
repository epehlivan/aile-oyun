import type { CityCategory, CityCell } from './types';

export const CITY_CATEGORIES: { id: CityCategory; label: string; emoji: string }[] = [
  { id: 'isim', label: 'İsim', emoji: '🧑' },
  { id: 'sehir', label: 'Şehir', emoji: '🏙️' },
  { id: 'hayvan', label: 'Hayvan', emoji: '🦁' },
  { id: 'bitki', label: 'Bitki', emoji: '🌻' },
  { id: 'esya', label: 'Eşya', emoji: '🪑' },
  { id: 'ulke', label: 'Ülke', emoji: '🌍' },
  { id: 'meslek', label: 'Meslek', emoji: '👩‍⚕️' },
  { id: 'yemek', label: 'Yemek', emoji: '🍲' },
];

export function categoryOf(id: CityCategory) {
  return CITY_CATEGORIES.find(c => c.id === id) ?? CITY_CATEGORIES[0];
}

export interface CityDictionaryEntry { id: CityCategory; words: string[]; aliases?: Record<string, string> }

export const CITY_LETTERS = Array.from('ABCÇDEFGHIİJKLMNOÖPRSŞTUÜVYZ');

const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

export function trLower(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('tr-TR');
}

export function trUpper(text: string): string {
  return text.normalize('NFC').toLocaleUpperCase('tr-TR');
}

export function foldText(text: string): string {
  return trLower(text)
    .replace(/[çğıöşü]/g, ch => FOLD[ch])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function answerKey(text: string): string {
  return foldText(text).replace(/ /g, '');
}

function initialOf(text: string): string {
  const match = text.normalize('NFC').match(/\p{L}/u);
  return match ? match[0] : '';
}

function letterClass(ch: string): string {
  const up = trUpper(ch);
  if (CITY_LETTERS.includes(up)) return up;
  const folded = foldText(ch).toUpperCase();
  return folded || up;
}

export interface CityIndex {
  entries: Map<string, Set<string>>;
  counts: Record<string, number>;
  /** Alternate spelling -> canonical answer key. */
  aliases: Map<string, string>;
}

export type CityDictionary = Partial<Record<CityCategory, CityIndex>>;

export function buildDictionary(data: CityDictionaryEntry[]): CityDictionary {
  const dict: CityDictionary = {};
  for (const { id, words, aliases } of data) {
    const entries = new Map<string, Set<string>>();
    const counts: Record<string, number> = {};
    for (const word of words) {
      const key = answerKey(word);
      if (!key) continue;
      const letter = letterClass(initialOf(word));
      let set = entries.get(key);
      if (!set) { set = new Set(); entries.set(key, set); }
      if (!set.has(letter)) {
        set.add(letter);
        counts[letter] = (counts[letter] ?? 0) + 1;
      }
    }
    const aliasMap = new Map<string, string>();
    for (const [alias, target] of Object.entries(aliases ?? {})) {
      const key = answerKey(alias), canonical = answerKey(target);
      if (!key || !entries.has(canonical) || entries.has(key)) continue;
      // Aliases are accepted but do not open up a letter on their own.
      entries.set(key, new Set([letterClass(initialOf(alias))]));
      aliasMap.set(key, canonical);
    }
    dict[id] = { entries, counts, aliases: aliasMap };
  }
  return dict;
}

const ASCII_PAIR: Record<string, string> = { C: 'Ç', O: 'Ö', S: 'Ş', U: 'Ü', I: 'İ' };

/** Whether the typed answer starts with the round letter. */
export function startsWithLetter(text: string, letter: string): 'yes' | 'loose' | 'no' {
  const raw = initialOf(text);
  if (!raw) return 'no';
  const up = trUpper(raw);
  if (up === letter) return 'yes';
  // Phone keyboards without Turkish letters: "cilek" for Ç, "istanbul" typed as "Istanbul".
  if (ASCII_PAIR[up] === letter) return 'loose';
  if (raw === 'I' && letter === 'İ') return 'loose';
  if (letterClass(raw) === letter) return 'yes';
  return 'no';
}

function lookup(index: CityIndex, key: string, letter: string): boolean {
  return !!index.entries.get(key)?.has(letter);
}

const SUFFIXES: Partial<Record<CityCategory, string[]>> = {
  bitki: ['agaci', 'cicegi', 'otu', 'bitkisi', 'fidani'],
  hayvan: ['baligi', 'kusu', 'bocegi', 'yilani'],
  yemek: ['yemegi', 'corbasi', 'tatlisi'],
};

const MODIFIERS = new Set(['kirmizi', 'mavi', 'yesil', 'sari', 'beyaz', 'siyah', 'kara', 'buyuk', 'kucuk', 'eski', 'yeni', 'tahta', 'ahsap', 'cam', 'demir', 'plastik', 'elektrikli', 'oyuncak', 'yavru', 'vahsi', 'evcil', 'yabani', 'yaban', 'taze', 'kuru']);

function known(index: CityIndex, category: CityCategory, text: string, letter: string): boolean {
  const folded = foldText(text);
  const key = folded.replace(/ /g, '');
  if (lookup(index, key, letter)) return true;
  if (category === 'sehir') return false;
  const parts = folded.split(' ');
  if (category === 'isim' && parts.length === 2) {
    return lookup(index, parts[0], letter) && index.entries.has(parts[1]);
  }
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const head = parts.slice(0, -1).join('');
    if (SUFFIXES[category]?.includes(last) && lookup(index, head, letter)) return true;
    if (parts.length === 2 && MODIFIERS.has(parts[0]) && category !== 'ulke' && index.entries.has(last)) return true;
  }
  if (category !== 'isim' && category !== 'ulke') {
    const plural = key.match(/^(.{3,})(lar|ler)$/);
    if (plural && lookup(index, plural[1], letter)) return true;
  }
  return false;
}

export function judgeAnswer(dict: CityDictionary, category: CityCategory, text: string, letter: string): Pick<CityCell, 'text' | 'key' | 'auto' | 'valid' | 'reason'> {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, 40);
  const raw = answerKey(clean);
  if (!raw) return { text: '', key: '', auto: false, valid: false, reason: 'empty' };
  const key = dict[category]?.aliases.get(raw) ?? raw;
  const start = startsWithLetter(clean, letter);
  if (start === 'no') return { text: clean, key, auto: false, valid: false, reason: 'letter' };
  const index = dict[category];
  const ok = !!index && known(index, category, clean, letter);
  if (!ok) {
    // An ASCII initial that belongs to the plain letter is a wrong letter.
    const plain = trUpper(initialOf(clean));
    const reason = start === 'loose' && index && known(index, category, clean, plain) ? 'letter' : 'unknown';
    return { text: clean, key, auto: false, valid: false, reason };
  }
  return { text: clean, key, auto: true, valid: true, reason: '' };
}

export function scoreBoard(board: Record<string, CityCell[]>): { board: Record<string, CityCell[]>; totals: Record<string, number> } {
  const ids = Object.keys(board);
  const width = ids.length ? board[ids[0]].length : 0;
  const next: Record<string, CityCell[]> = Object.fromEntries(ids.map(id => [id, board[id].map(c => ({ ...c, points: 0 as const }))]));
  const totals: Record<string, number> = Object.fromEntries(ids.map(id => [id, 0]));
  for (let i = 0; i < width; i++) {
    const counts = new Map<string, number>();
    for (const id of ids) {
      const cell = next[id][i];
      if (cell.valid && cell.key) counts.set(cell.key, (counts.get(cell.key) ?? 0) + 1);
    }
    for (const id of ids) {
      const cell = next[id][i];
      if (!cell.valid || !cell.key) continue;
      cell.points = (counts.get(cell.key) ?? 0) > 1 ? 5 : 10;
      totals[id] += cell.points;
    }
  }
  return { board: next, totals };
}

export function buildBoard(dict: CityDictionary, categories: CityCategory[], letter: string, answers: Record<string, string[]>) {
  const board: Record<string, CityCell[]> = {};
  for (const [id, values] of Object.entries(answers)) {
    board[id] = categories.map((cat, i) => ({ ...judgeAnswer(dict, cat, values[i] ?? '', letter), points: 0 as const }));
  }
  return scoreBoard(board);
}

/** Toggle validity of an answer and every identical answer in the same category. */
export function toggleCell(board: Record<string, CityCell[]>, playerId: string, index: number) {
  const cell = board[playerId]?.[index];
  if (!cell || !cell.key) return null;
  const valid = !cell.valid;
  const next: Record<string, CityCell[]> = {};
  for (const [id, cells] of Object.entries(board)) {
    next[id] = cells.map((c, i) => i === index && c.key === cell.key ? { ...c, valid } : c);
  }
  return scoreBoard(next);
}

export function letterStrength(dict: CityDictionary, categories: CityCategory[], letter: string): number {
  const counts = categories.map(c => dict[c]?.counts[letter] ?? 0);
  if (!counts.length) return 0;
  const min = Math.min(...counts);
  const avg = counts.reduce((a, b) => a + Math.min(b, 30), 0) / counts.length;
  return min * 2 + avg;
}

const LETTER_MIN: Partial<Record<CityCategory, number>> = { sehir: 1, ulke: 1 };

/** Letters with enough answers, strongest first. With Şehir on, only letters that start a Turkish province. */
export function letterPool(dict: CityDictionary, categories: CityCategory[], rounds: number): string[] {
  const count = (c: CityCategory, l: string) => dict[c]?.counts[l] ?? 0;
  const candidates = categories.includes('sehir') ? CITY_LETTERS.filter(l => count('sehir', l) > 0) : CITY_LETTERS;
  const ranked = candidates
    .map(letter => ({ letter, score: letterStrength(dict, categories, letter) }))
    .sort((a, b) => b.score - a.score);
  const good = ranked.filter(r => categories.every(c => count(c, r.letter) >= (LETTER_MIN[c] ?? 6)));
  const want = Math.min(candidates.length, Math.max(18, rounds + 4));
  const chosen = good.length >= want ? good : [...good, ...ranked.filter(r => !good.includes(r))].slice(0, want);
  return chosen.map(r => r.letter);
}

export function drawLetter(pool: string[], used: string[], skipped: string[], current = ''): string {
  const free = pool.filter(l => !used.includes(l) && l !== current);
  const fresh = free.filter(l => !skipped.includes(l));
  const list = fresh.length ? fresh : free.length ? free : CITY_LETTERS.filter(l => !used.includes(l) && l !== current);
  return list[Math.floor(Math.random() * list.length)] ?? current;
}
