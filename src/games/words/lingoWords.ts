import { bindGameData } from '../../lib/dataLoader';

export type LingoTag = 'cocuk' | 'aile' | 'zor';
export interface LingoWord {
  word: string;
  tag: LingoTag;
}

export const TURKISH_ALPHABET = Array.from('ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ');

export function turkishUpper(text: string): string {
  return text.normalize('NFC').toLocaleUpperCase('tr-TR');
}

export const lingoWords: LingoWord[] = [];
bindGameData('lingo', lingoWords);
