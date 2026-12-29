import { TURKISH_ALPHABET, turkishUpper } from './lingoWords';

const letters: Record<string, string> = {
  a: 'A', b: 'B', be: 'B', c: 'C', ce: 'C', ç: 'Ç', çe: 'Ç',
  d: 'D', de: 'D', e: 'E', f: 'F', fe: 'F', g: 'G', ge: 'G',
  ğ: 'Ğ', ğe: 'Ğ', h: 'H', he: 'H', ı: 'I', i: 'İ', j: 'J', je: 'J',
  k: 'K', ke: 'K', ka: 'K', l: 'L', le: 'L', m: 'M', me: 'M',
  n: 'N', ne: 'N', o: 'O', ö: 'Ö', p: 'P', pe: 'P', r: 'R', re: 'R',
  s: 'S', se: 'S', ş: 'Ş', şe: 'Ş', t: 'T', te: 'T', u: 'U', ü: 'Ü',
  v: 'V', ve: 'V', y: 'Y', ye: 'Y', z: 'Z', ze: 'Z',
};

const fillers = new Set([
  'kelime', 'kelimem', 'kelimesi', 'tahminim', 'tahmin', 'tahminimiz', 'cevabım', 'cevap',
  'cevabımız', 'benim', 'bence', 'sanırım', 'galiba', 'eee', 'eeee', 'ee', 'ııı',
  'hmm', 'hm', 'şey', 'evet', 'yani', 'harf', 'harfi', 'heceliyorum', 'heceleyeyim',
  'diyorum', 'olsun', 'tamam', 'lütfen',
]);

export interface ParsedLingoVoice {
  kind: 'empty' | 'word' | 'spelling' | 'combined' | 'clear' | 'unknown';
  text: string;
  spelling: string;
  unknown: string[];
}

function isWord(token: string): boolean {
  const chars = Array.from(turkishUpper(token));
  return chars.length === 5 && chars.every(c => TURKISH_ALPHABET.includes(c));
}

export function analyzeLingoVoice(transcript: string): ParsedLingoVoice {
  const normalized = transcript.normalize('NFC').toLocaleLowerCase('tr-TR')
    .replace(/[^a-zçğıöşü0-9]+/g, ' ').trim();
  const raw = normalized ? normalized.split(/\s+/) : [];
  const tokens: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t === 'yumuşak' && (raw[i + 1] === 'ge' || raw[i + 1] === 'g' || raw[i + 1] === 'ğe')) {
      tokens.push('ğe');
      i++;
      continue;
    }
    if (t === 'yumuşakge') { tokens.push('ğe'); continue; }
    if (t === 'noktalı' && raw[i + 1] === 'i') { tokens.push('i'); i++; continue; }
    if (t === 'noktasız' && raw[i + 1] === 'ı') { tokens.push('ı'); i++; continue; }
    if (fillers.has(t)) continue;
    tokens.push(t);
  }
  if (!tokens.length) return { kind: 'empty', text: '', spelling: '', unknown: [] };
  if (tokens.length === 1 && ['temizle', 'sil', 'temizleyin'].includes(tokens[0])) {
    return { kind: 'clear', text: '', spelling: '', unknown: [] };
  }

  // A contestant may correct themselves: "kalem, hayır, kitap ..."
  const correction = Math.max(tokens.lastIndexOf('hayır'), tokens.lastIndexOf('düzeltme'));
  const input = correction >= 0 ? tokens.slice(correction + 1) : tokens;

  const wordIndexes = input.map((t, i) => isWord(t) ? i : -1).filter(i => i >= 0);
  if (wordIndexes.length) {
    const index = wordIndexes[0];
    const word = turkishUpper(input[index]);
    let spelling = '';
    const unknown: string[] = [];
    let latestWord = word;
    for (let i = 0; i < input.length; i++) {
      if (i === index) continue;
      const t = input[i];
      if (letters[t]) spelling += letters[t];
      else if (isWord(t)) {
        // A repeated whole word is harmless; a different later word replaces it.
        if (turkishUpper(t) !== latestWord) {
          latestWord = turkishUpper(t);
          spelling = '';
        }
      } else unknown.push(t);
    }
    const spelled = Array.from(spelling).slice(0, 5).join('');
    // Completed spelling is the most precise statement of the contestant's guess.
    const text = Array.from(spelled).length === 5 ? spelled : latestWord;
    return {
      kind: spelling ? 'combined' : 'word',
      text,
      spelling: spelled,
      unknown,
    };
  }

  let spelling = '';
  const unknown: string[] = [];
  for (const t of input) {
    if (letters[t]) spelling += letters[t];
    else unknown.push(t);
  }
  if (!spelling) return { kind: 'unknown', text: '', spelling: '', unknown };
  const text = Array.from(spelling).slice(0, 5).join('');
  return { kind: 'spelling', text, spelling: text, unknown };
}

/** Convert a spoken Turkish word, spelling, or both into at most five letters. */
export function parseLingoVoiceInput(transcript: string): string {
  return analyzeLingoVoice(transcript).text;
}

export interface LingoVoiceParts {
  kind: 'empty' | 'clear' | 'speech' | 'unknown';
  /** The five-letter word that was said, if any. */
  word: string | null;
  /** Letter names heard before the word (spelling that came too early). */
  before: string;
  /** Letter names heard after the word. */
  after: string;
  /** All letter names, when no whole word was heard. */
  spelling: string;
  unknown: string[];
}

/**
 * Split an utterance into the spoken five-letter word and the letters spelled around it.
 * Used by the "say the word, then spell it" flow.
 */
export function splitLingoVoice(transcript: string): LingoVoiceParts {
  const none = { word: null, before: '', after: '', spelling: '', unknown: [] as string[] };
  const normalized = transcript.normalize('NFC').toLocaleLowerCase('tr-TR')
    .replace(/[^a-zçğıöşü0-9]+/g, ' ').trim();
  const raw = normalized ? normalized.split(/\s+/) : [];
  const tokens: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t === 'yumuşak' && (raw[i + 1] === 'ge' || raw[i + 1] === 'g' || raw[i + 1] === 'ğe')) {
      tokens.push('ğe');
      i++;
      continue;
    }
    if (t === 'yumuşakge') { tokens.push('ğe'); continue; }
    if (t === 'noktalı' && raw[i + 1] === 'i') { tokens.push('i'); i++; continue; }
    if (t === 'noktasız' && raw[i + 1] === 'ı') { tokens.push('ı'); i++; continue; }
    if (fillers.has(t)) continue;
    tokens.push(t);
  }
  if (!tokens.length) return { kind: 'empty', ...none };
  if (tokens.length === 1 && ['temizle', 'sil', 'temizleyin'].includes(tokens[0])) {
    return { kind: 'clear', ...none };
  }
  const correction = Math.max(tokens.lastIndexOf('hayır'), tokens.lastIndexOf('düzeltme'));
  const input = correction >= 0 ? tokens.slice(correction + 1) : tokens;

  const wordIndexes = input.map((t, i) => isWord(t) ? i : -1).filter(i => i >= 0);
  const unknown: string[] = [];
  if (wordIndexes.length) {
    // The latest different word wins ("kalem... kitap"), earlier spelling belongs to it.
    let index = wordIndexes[0];
    for (const i of wordIndexes) {
      if (turkishUpper(input[i]) !== turkishUpper(input[index])) index = i;
    }
    const word = turkishUpper(input[index]);
    let before = '';
    let after = '';
    input.forEach((t, i) => {
      if (i === index) return;
      if (isWord(t)) return; // repeated word
      if (letters[t]) {
        if (i < index) before += letters[t];
        else after += letters[t];
      } else unknown.push(t);
    });
    return { kind: 'speech', word, before, after, spelling: before + after, unknown };
  }

  let spelling = '';
  for (const t of input) {
    if (letters[t]) spelling += letters[t];
    else unknown.push(t);
  }
  if (!spelling) return { kind: 'unknown', ...none, unknown };
  return { kind: 'speech', ...none, spelling, unknown };
}
