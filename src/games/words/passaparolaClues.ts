import { bindGameData } from '../../lib/dataLoader';
import { normalize } from '../party/common';

export const WHEEL_LETTERS = Array.from('ABCÇDEFGHİKLMNOÖPRSŞTUÜVYZ');

export type PassaSet = 'genel' | 'cocuk' | 'gunluk';

export interface PassaClue {
  id: string;
  letter: string;
  set: PassaSet;
  clue: string;
  answer: string;
  acceptedAnswers: string[];
}

export const passaSets: { id: PassaSet | 'mixed'; label: string; emoji: string }[] = [
  { id: 'mixed', label: 'Karışık', emoji: '🎲' },
  { id: 'genel', label: 'Aile & Genel Kültür', emoji: '🌍' },
  { id: 'cocuk', label: 'Çocuk Dostu', emoji: '🧸' },
  { id: 'gunluk', label: 'Günlük Hayat', emoji: '🏠' },
];

export const passaClues: PassaClue[] = [];
bindGameData('passaparola', passaClues);

export function matchesPassa(guess: string, clue: Pick<PassaClue, 'answer' | 'acceptedAnswers'>): boolean {
  const g = normalize(guess).replace(/ /g, '');
  if (!g) return false;
  return [clue.answer, ...clue.acceptedAnswers].some(a => normalize(a).replace(/ /g, '') === g);
}
