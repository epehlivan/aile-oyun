import type { GameState } from '../types';

/** Turkish locative for a player's name: Anne'de, Baba'da, Mehmet'te. */
export function passaTurnLabel(name: string): string {
  const clean = name.trim();
  const chars = Array.from(clean);
  while (chars.length && !/[\p{L}\p{N}]/u.test(chars[chars.length - 1])) chars.pop();
  if (!chars.length || chars.length !== Array.from(clean).length) return 'Sıra ' + clean + ' oyuncusunda';
  let spoken = clean.toLocaleLowerCase('tr-TR');
  const digits: Record<string, string> = {
    '0': 'sıfır', '1': 'bir', '2': 'iki', '3': 'üç', '4': 'dört',
    '5': 'beş', '6': 'altı', '7': 'yedi', '8': 'sekiz', '9': 'dokuz',
  };
  const last = spoken[spoken.length - 1];
  if (digits[last]) {
    if (last === '0' && spoken.length > 1) return 'Sıra ' + clean + ' oyuncusunda';
    spoken = digits[last];
  }
  const letters = Array.from(spoken);
  let vowel = '';
  for (let i = letters.length - 1; i >= 0; i--) {
    if ('aeıioöuü'.includes(letters[i])) { vowel = letters[i]; break; }
  }
  if (!vowel) return 'Sıra ' + clean + ' oyuncusunda';
  const consonant = 'fstkçşhp'.includes(letters[letters.length - 1]) ? 't' : 'd';
  return 'Sıra ' + clean + '\'' + consonant + ('aıou'.includes(vowel) ? 'a' : 'e');
}

export function passaPlayerName(s: GameState, id: string): string {
  return s.players.find(p => p.playerId === id)?.name ?? 'Oyuncu';
}
