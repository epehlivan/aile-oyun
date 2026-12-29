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

/** Last words that are too generic to count as the answer by themselves. */
const genericCores = new Set([
  'harf', 'olmak', 'yapmak', 'etmek', 'etmemek', 'durmak', 'gun', 'gunu', 'suyu',
  'kat', 'sinif', 'duzey', 'kaplama', 'baslik', 'giyim', 'basari', 'ahlak', 'urun',
  'urunu', 'guc', 'gucu', 'grup', 'sey', 'bir', 'degil', 'ile', 've', 'olan',
  'icin', 'gibi', 'daha', 'cok', 'kez', 'adet', 'tane', 'kisi', 'yer', 'yeri',
  'zaman', 'hal', 'durum', 'durumu', 'sekil', 'sekli', 'tur', 'turu',
  'cesit', 'cesidi', 'kisim', 'bolum', 'bolumu', 'taraf', 'tarafi', 'yon', 'yonu', 'bey', 'kiz', 'sira', 'nokta', 'basi', 'sesi',
  'söylemek', 'soylemek', 'asmak', 'tutmak', 'hayati', 'alani', 'duzeni',
]);

function stripParens(answer: string): string {
  return answer.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function stemPossessive(word: string): string {
  // fırçası -> fırça, böceği -> böcek, kemiği -> kemik, kutusu -> kutu
  if (word.length < 5) return word;
  if (word.endsWith('si') || word.endsWith('sı') || word.endsWith('su') || word.endsWith('sü')) {
    return word.slice(0, -2);
  }
  if (word.endsWith('ği')) return word.slice(0, -2) + 'k';
  if (word.endsWith('gi') || word.endsWith('gı') || word.endsWith('gu') || word.endsWith('gü')) {
    return word.slice(0, -2) + 'k';
  }
  if (/[aeıioöuü][iıuü]$/.test(word) && word.length >= 5) return word.slice(0, -1);
  return word;
}

/** Core word of a multi-word answer, or '' when the fragment would be generic. */
export function passaCoreAnswer(answer: string): string {
  const base = stripParens(answer);
  const tokens = normalize(base).split(' ').filter(Boolean);
  if (tokens.length < 2) return '';
  const last = tokens[tokens.length - 1];
  if (!last || last.length < 3 || /^\d+$/.test(last) || genericCores.has(last)) return '';
  // A trailing verb-like ending is not a noun core.
  if (tokens.every(t => t === tokens[0])) return '';
  return last;
}

export function matchesPassa(guess: string, clue: Pick<PassaClue, 'answer' | 'acceptedAnswers'>): boolean {
  const g = normalize(guess).replace(/ /g, '');
  if (!g) return false;
  const answers = [clue.answer, ...clue.acceptedAnswers];
  if (answers.some(a => normalize(stripParens(a)).replace(/ /g, '') === g || normalize(a).replace(/ /g, '') === g)) return true;
  return answers.some(a => {
    const core = passaCoreAnswer(a);
    if (!core) return false;
    if (core.replace(/ /g, '') === g) return true;
    const stem = stemPossessive(core);
    return stem.length >= 3 && stem === g;
  });
}
