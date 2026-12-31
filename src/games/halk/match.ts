import { levenshtein, normalizeTurkishAnswer } from '../party/common';
import type { HalkAnswer } from './types';

const fillers = new Set([
  'bence', 'sey', 'eee', 'ee', 'eeee', 'ii', 'hmm', 'hm', 'yani', 'evet', 'acaba', 'sanirim', 'galiba',
  'cevap', 'cevabim', 'cevabi', 'tahminim', 'benim', 'bir', 'bu', 'iste', 'halk', 'derim', 'diyorum',
]);

const suffixes = [
  'lari', 'leri', 'lar', 'ler', 'nin', 'nun', 'nin', 'in', 'un', 'si', 'su', 'yi', 'yu',
  'dan', 'den', 'tan', 'ten', 'da', 'de', 'ta', 'te', 'ya', 'ye', 'la', 'le',
  'im', 'um', 'dir', 'dur', 'tir', 'tur', 'lik', 'luk', 'ci', 'cu',
  'a', 'e', 'i', 'u', 'n', 'm', 'y', 's',
].sort((a, b) => b.length - a.length);

export function normalizeHalk(text: string): string {
  return normalizeTurkishAnswer(String(text ?? '').slice(0, 160));
}

function tokens(text: string): string[] {
  const all = normalizeHalk(text).split(' ').filter(Boolean);
  let start = 0;
  while (start < all.length - 1 && fillers.has(all[start])) start++;
  let end = all.length;
  while (end - start > 1 && ['diyorum', 'derim', 'olabilir', 'sanirim', 'bence'].includes(all[end - 1])) end--;
  return all.slice(start, end);
}

/** Strip one common Turkish suffix if the stem stays meaningful. */
function stem(word: string): string {
  for (const suf of suffixes) {
    if (word.length - suf.length >= 3 && word.endsWith(suf)) return word.slice(0, word.length - suf.length);
  }
  return word;
}

function closeWord(a: string, b: string): boolean {
  if (a === b) return true;
  const sa = stem(a), sb = stem(b);
  if (sa === sb || sa === b || a === sb) return true;
  // Suffix differences: one word is the other plus a short ending.
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 4) return true;
  const min = Math.min(a.length, b.length);
  const tolerance = min >= 8 ? 2 : min >= 5 ? 1 : 0;
  return tolerance > 0 && levenshtein(a, b) <= tolerance;
}

function phraseMatches(guess: string[], target: string[]): boolean {
  if (!target.length || !guess.length) return false;
  const g = guess.join(''), t = target.join('');
  if (g === t) return true;
  if (guess.length === target.length && guess.every((w, i) => closeWord(w, target[i]))) return true;
  // The answer said inside a short phrase ("bence cevap kalem olur").
  if (guess.length > target.length && guess.length <= target.length + 3) {
    for (let i = 0; i + target.length <= guess.length; i++) {
      if (guess.slice(i, i + target.length).every((w, j) => closeWord(w, target[j]))) return true;
    }
  }
  const min = Math.min(g.length, t.length);
  const tolerance = min >= 9 ? 2 : min >= 5 ? 1 : 0;
  if (tolerance > 0 && levenshtein(g, t) <= tolerance) return true;
  if (t.length >= 4 && g.length > t.length && g.length - t.length <= 4 && g.startsWith(t)) return true;
  return false;
}

/** Index of the board answer matching the guess, or -1. Revealed answers are still matched (caller decides). */
export function matchHalkAnswer(guess: string, answers: Pick<HalkAnswer, 'text' | 'accepted'>[]): number {
  const g = tokens(guess);
  if (!g.length) return -1;
  // Exact / close matches first, so a variant never steals a better exact hit.
  for (let i = 0; i < answers.length; i++) {
    const variants = [answers[i].text, ...(answers[i].accepted ?? [])];
    if (variants.some(v => normalizeHalk(v).replace(/ /g, '') === g.join(''))) return i;
  }
  for (let i = 0; i < answers.length; i++) {
    const variants = [answers[i].text, ...(answers[i].accepted ?? [])];
    if (variants.some(v => phraseMatches(g, tokens(v)))) return i;
  }
  return -1;
}
