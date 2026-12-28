import { shuffle } from '../../lib/utils';
import type { Level, Settings } from '../types';
import { defaultPartySettings, type PartySettings, type Stroke, type StrokeSegment } from './types';

export const emojiCategories = [
  { id: 'mixed', label: 'Karışık', emoji: '🎲' },
  { id: 'movies', label: 'Filmler & Çizgi Filmler', emoji: '🎬' },
  { id: 'nature', label: 'Hayvanlar & Doğa', emoji: '🌿' },
  { id: 'food', label: 'Yemek & İçecek', emoji: '🍕' },
  { id: 'idioms', label: 'Deyimler & Atasözleri', emoji: '💬' },
  { id: 'places', label: 'Yerler & Nesneler', emoji: '🏠' },
  { id: 'jobs', label: 'Meslekler', emoji: '👩‍⚕️' },
  { id: 'sports', label: 'Spor & Oyun', emoji: '⚽' },
];

export const spyCategories = [
  { id: 'mixed', label: 'Karışık', emoji: '🎲' },
  { id: 'places', label: 'Mekanlar', emoji: '🏫' },
  { id: 'animals', label: 'Hayvanlar', emoji: '🐾' },
  { id: 'foods', label: 'Yemekler', emoji: '🍕' },
  { id: 'jobs', label: 'Meslekler', emoji: '👩‍⚕️' },
  { id: 'objects', label: 'Eşyalar', emoji: '🎒' },
  { id: 'vacation', label: 'Doğa & Tatil', emoji: '🏖️' },
  { id: 'sports', label: 'Spor & Hobi', emoji: '⚽' },
  { id: 'tech', label: 'Araçlar & Teknoloji', emoji: '🚀' },
];

export function categoryLabel(kind: 'emoji' | 'spy', id: string) {
  const list = kind === 'emoji' ? emojiCategories : spyCategories;
  const c = list.find(x => x.id === id);
  return c ? c.emoji + ' ' + c.label : id;
}

export function partySettings(s: Settings): PartySettings {
  return { ...defaultPartySettings, ...(s.party ?? {}) };
}

export function isPartyGame(id: string): boolean {
  return id === 'draw' || id === 'emoji' || id === 'agent';
}

export function normalize(text: string): string {
  return text
    .replace(/[İIı]/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const normalizeTurkishAnswer = normalize;

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function checkGuess(guess: string, answer: string, aliases: string[] = []): 'correct' | 'close' | 'wrong' {
  const g = normalize(guess);
  if (!g) return 'wrong';
  const targets = [answer, ...aliases].map(normalize).filter(Boolean);
  const compact = g.replace(/ /g, '');
  if (targets.some(t => t === g || t.replace(/ /g, '') === compact)) return 'correct';
  if (targets.some(t => levenshtein(g, t) <= 1 || levenshtein(compact, t.replace(/ /g, '')) <= 1)) return 'close';
  return 'wrong';
}

export function upper(text: string): string {
  return text.toLocaleUpperCase('tr-TR');
}

export function makeMask(word: string, revealed: number[] = []): string[] {
  return [...upper(word)].map((ch, i) => {
    if (ch === ' ') return ' ';
    if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
    return revealed.includes(i) ? ch : '';
  });
}

export function hintIndices(word: string): number[] {
  return shuffle([...word].map((ch, i) => /[\p{L}\p{N}]/u.test(ch) ? i : -1).filter(i => i >= 0));
}

export function pickItems<T extends { id: string; difficulty?: string }>(
  items: T[], count: number, seen: string[], level: Level = 'family',
): T[] {
  const seenSet = new Set(seen);
  const priority = (item: T) => {
    if (!item.difficulty || level === 'family') return 0;
    if (level === 'kids') return item.difficulty === 'easy' ? 0 : item.difficulty === 'medium' ? 1 : 2;
    return item.difficulty === 'hard' ? 0 : item.difficulty === 'medium' ? 1 : 2;
  };
  const sorted = shuffle(items).sort((a, b) =>
    priority(a) - priority(b) || Number(seenSet.has(a.id)) - Number(seenSet.has(b.id)));
  // Prefer unseen items within the preferred difficulty; if exhausted, reuse older ones.
  const result = sorted.slice(0, count);
  return result;
}

export const DRAW_COLORS = ['#1f2937', '#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#8b5cf6', '#ec4899'];
export const BOARD_COLOR = '#fffdf5';
export const BRUSH_SIZES = [0.006, 0.014, 0.03];

export function applySegment(strokes: Stroke[], seg: StrokeSegment): Stroke[] {
  const idx = strokes.findIndex(s => s.id === seg.id);
  if (idx < 0) {
    if (seg.start !== 0) return strokes;
    return [...strokes, { id: seg.id, color: seg.color, size: seg.size, points: [...seg.points] }];
  }
  const current = strokes[idx];
  const end = seg.start + seg.points.length;
  if (end <= current.points.length) return strokes;
  if (seg.start > current.points.length) return strokes;
  const next = [...strokes];
  next[idx] = {
    ...current,
    points: [...current.points, ...seg.points.slice(current.points.length - seg.start)],
  };
  return next;
}

export function validSegment(seg: unknown): seg is StrokeSegment {
  if (!seg || typeof seg !== 'object') return false;
  const s = seg as StrokeSegment;
  return typeof s.id === 'string' && s.id.length <= 80 &&
    (DRAW_COLORS.includes(s.color) || s.color === BOARD_COLOR) &&
    typeof s.size === 'number' && s.size > 0 && s.size <= 0.1 &&
    Number.isInteger(s.start) && s.start >= 0 && s.start % 2 === 0 &&
    Array.isArray(s.points) && s.points.length > 0 && s.points.length <= 400 && s.points.length % 2 === 0 &&
    s.points.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1);
}
