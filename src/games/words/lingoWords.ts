import { bindGameData } from '../../lib/dataLoader';
import { lingoLengthPools } from './lingoPools';

export { lingoLengthPools };

export type LingoTag = 'cocuk' | 'aile' | 'zor';
export interface LingoWord {
  word: string;
  tag: LingoTag;
}

export type LingoLength = 4 | 5 | 6 | 7;
export const LINGO_LENGTHS: LingoLength[] = [4, 5, 6, 7];

export const TURKISH_ALPHABET = Array.from('ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ');

export function turkishUpper(text: string): string {
  return text.normalize('NFC').toLocaleUpperCase('tr-TR');
}

/** Five-letter pool (kept under the original name and storage key). */
export const lingoWords: LingoWord[] = [];
bindGameData('lingo', lingoWords);

export function lingoPoolFor(length: number): LingoWord[] {
  if (length === 4 || length === 6 || length === 7) return lingoLengthPools[length];
  return lingoWords;
}

/** Used-item storage key per length; five-letter words keep the historical "lingo" key. */
export function lingoUsedKey(length: number): string {
  return length === 5 ? 'lingo' : 'lingo' + length;
}

export function lingoWordLength(word: string | null | undefined): number {
  return word ? Array.from(word).length : 5;
}

/**
 * Word length of each stage, short to long (4 → 7).
 * 3 → 4,5,6 · 5 → 4,5,5,6,7 · 7 → 4,4,5,5,6,6,7 · 10 → 4,4,5,5,5,6,6,6,7,7
 */
const STAGE_LENGTHS: Record<number, number[]> = {
  1: [5],
  2: [4, 5],
  3: [4, 5, 6],
  4: [4, 5, 6, 7],
  5: [4, 5, 5, 6, 7],
  6: [4, 4, 5, 6, 6, 7],
  7: [4, 4, 5, 5, 6, 6, 7],
  8: [4, 4, 5, 5, 6, 6, 7, 7],
  9: [4, 4, 5, 5, 6, 6, 6, 7, 7],
  10: [4, 4, 5, 5, 5, 6, 6, 6, 7, 7],
};

export function lingoStageLengths(stages: number): number[] {
  const n = Math.max(1, Math.floor(stages || 1));
  if (STAGE_LENGTHS[n]) return [...STAGE_LENGTHS[n]];
  // Longer games: spread the stages evenly over 4, 5, 6 and 7 letters.
  return Array.from({ length: n }, (_, i) => 4 + Math.min(3, Math.floor((i * 4) / n)));
}

export function lingoStageLengthsText(stages: number): string {
  return lingoStageLengths(stages).join('·');
}
