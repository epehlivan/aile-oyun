import { shuffle } from '../../lib/utils';
import { lingoUsedKey } from './lingoWords';

/**
 * Starting-letter variety for Kelime Avı.
 * - Within a game, a starting letter is not repeated for a length until every feasible letter of that length was used.
 * - Letters are chosen uniformly among feasible letters (not weighted by how many words they have).
 * - Across games, the least recently used letters (per length, stored in localStorage) are preferred.
 */
const PREFIX = 'aile-oyun:lingo-letters:';
const memory = new Map<string, string[]>();

function key(length: number): string {
  return PREFIX + lingoUsedKey(length);
}

export function getLetterHistory(length: number): string[] {
  try {
    const raw = localStorage.getItem(key(length));
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    }
  } catch { /* fall through to memory */ }
  return memory.get(key(length)) ?? [];
}

export function recordLetter(length: number, letter: string): void {
  const history = [...getLetterHistory(length), letter].slice(-400);
  try {
    localStorage.setItem(key(length), JSON.stringify(history));
    memory.delete(key(length));
  } catch {
    memory.set(key(length), history);
  }
}

export function resetLetterHistory(): void {
  for (const length of [4, 5, 6, 7]) {
    try { localStorage.removeItem(key(length)); } catch { /* ignore */ }
    memory.delete(key(length));
  }
}

/** Letters that start at least one word of the pool (Ğ never starts a Turkish word). */
export function feasibleLetters(words: { word: string }[]): string[] {
  return [...new Set(words.map(w => Array.from(w.word)[0]))].filter(l => l && l !== 'Ğ').sort((a, b) => a.localeCompare(b, 'tr'));
}

export function chooseStartingLetter(
  length: number,
  feasible: string[],
  usedInGame: string[],
): { letter: string; cycle: string[] } {
  if (!feasible.length) return { letter: '', cycle: usedInGame };
  let cycle = usedInGame.filter(l => feasible.includes(l));
  let available = feasible.filter(l => !cycle.includes(l));
  if (!available.length) {
    cycle = [];
    available = [...feasible];
  }
  const history = getLetterHistory(length);
  const lastIndex = (letter: string) => history.lastIndexOf(letter);
  // Random order first, so equally recent letters are equally likely.
  const ordered = shuffle(available).sort((a, b) => lastIndex(a) - lastIndex(b));
  const oldest = lastIndex(ordered[0]);
  const ties = ordered.filter(l => lastIndex(l) === oldest);
  const letter = ties[Math.floor(Math.random() * ties.length)];
  return { letter, cycle: [...cycle, letter] };
}
