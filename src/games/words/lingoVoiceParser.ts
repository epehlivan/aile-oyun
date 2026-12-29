import { TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { LINGO_DICTIONARY } from './lingoDictionary';

const fillers = new Set([
  'kelime', 'kelimem', 'kelimesi', 'kelimeyi', 'tahminim', 'tahmin', 'tahminimiz', 'cevabım', 'cevap',
  'cevabımız', 'benim', 'bence', 'sanırım', 'galiba', 'acaba', 'eee', 'eeee', 'ee', 'ııı', 'ıı',
  'hmm', 'hm', 'şey', 'yani', 'işte', 'hadi', 'haydi', 'tamam', 'lütfen', 'diyorum', 'olsun',
  'bir', 'bu', 'şu', 'o', 've', 'de', 'da', 'mi', 'mı', 'mu', 'mü', 'ya', 'peki', 'evet',
]);

const dictionary: string[] = LINGO_DICTIONARY.split(' ');
const dictionarySet = new Set(dictionary);
const byFirst = new Map<string, string[]>();
for (const word of dictionary) {
  const first = Array.from(word)[0];
  const list = byFirst.get(first);
  if (list) list.push(word);
  else byFirst.set(first, [word]);
}

const suffixes = [
  'LER', 'LAR', 'LERİ', 'LARI', 'LERİN', 'LARIN',
  'İ', 'I', 'U', 'Ü', 'E', 'A', 'Yİ', 'YI', 'YU', 'YÜ', 'YE', 'YA',
  'DE', 'DA', 'TE', 'TA', 'DEN', 'DAN', 'TEN', 'TAN',
  'İN', 'IN', 'UN', 'ÜN', 'NİN', 'NIN', 'NUN', 'NÜN',
  'İM', 'IM', 'UM', 'ÜM', 'Sİ', 'SI', 'SU', 'SÜ',
  'DİR', 'DIR', 'DUR', 'DÜR', 'TİR', 'TIR', 'TUR', 'TÜR',
  'DEKİ', 'DAKİ', 'LE', 'LA', 'YLE', 'YLA', 'CE', 'CA',
].sort((a, b) => b.length - a.length);

export function isDictionaryWord(word: string): boolean {
  return dictionarySet.has(word);
}

/** Fold Turkish letters to plain Latin counterparts (missing diacritics, ı/i confusion). */
function fold(word: string): string {
  return word
    .replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/İ/g, 'I').replace(/Ö/g, 'O')
    .replace(/Ş/g, 'S').replace(/Ü/g, 'U').replace(/Â/g, 'A').replace(/Î/g, 'I').replace(/Û/g, 'U');
}

function lettersOnly(token: string): string {
  return Array.from(turkishUpper(token)).filter(ch => TURKISH_ALPHABET.includes(ch)).join('');
}

function distance(a: string, b: string, limit: number): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (Math.abs(x.length - y.length) > limit) return limit + 1;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > limit) return limit + 1;
    prev = cur;
  }
  return prev[y.length];
}

export interface SpokenLingoWord {
  kind: 'empty' | 'clear' | 'word' | 'unknown';
  /** Resolved five-letter guess (upper case), when kind === 'word'. */
  word: string;
  /** True when the guess was corrected from a near-miss. */
  snapped: boolean;
  /** Cleaned text that was heard, for feedback. */
  heard: string;
}

function tokenize(transcript: string): string[] {
  const normalized = transcript.normalize('NFC').toLocaleLowerCase('tr-TR')
    .replace(/['\u2019`\u00b4]/g, '')
    .replace(/[^a-zçğıöşüâîû0-9]+/g, ' ')
    .trim();
  return normalized ? normalized.split(/\s+/) : [];
}

/** Candidate strings: single tokens and neighbouring tokens joined ("ka lem"). */
function candidates(tokens: string[]): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    const v = lettersOnly(value);
    if (v && !out.includes(v)) out.push(v);
  };
  for (const t of tokens) add(t);
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j < Math.min(tokens.length, i + 4); j++) add(tokens.slice(i, j + 1).join(''));
  }
  return out;
}

/** Try to snap a heard candidate to a dictionary word starting with the given first letter. */
function snap(candidate: string, first: string): string | null {
  const chars = Array.from(candidate);
  if (chars.length < 3 || chars.length > 9) return null;
  const pool = byFirst.get(first) ?? [];
  if (!pool.length) return null;

  // Extra suffix ("kalemler", "kalemi", "galemi"): a known Turkish suffix after a real or near-real word.
  if (chars.length > 5) {
    const matching = suffixes.filter(sfx => candidate.endsWith(sfx));
    for (const suffix of matching) {
      // A shorter suffix that is only the tail of a longer matching suffix ("a" in "masada") is not real.
      if (matching.some(other => other !== suffix && other.length > suffix.length && other.endsWith(suffix))) continue;
      let stem = candidate.slice(0, candidate.length - suffix.length);
      // Buffer letters: "kalemi" = "kalem" + "i", "arabası" = "araba" + "s" + "ı".
      const stems = [stem];
      if (/[YSŞN]$/.test(stem)) stems.push(stem.slice(0, -1));
      for (let st of stems) {
        if (Array.from(st).length !== 5) continue;
        // Consonant softening is undone: "kitabı" -> "kitab" -> "kitap".
        if (!dictionarySet.has(st) && /^[AEIİOUÜ]/.test(suffix)) {
          const hard = st.replace(/B$/, 'P').replace(/C$/, 'Ç').replace(/D$/, 'T').replace(/Ğ$/, 'K');
          if (dictionarySet.has(hard)) st = hard;
        }
        if (st.startsWith(first) && dictionarySet.has(st)) return st;
        const foldedStem = fold(st);
        const foldedMatches = pool.filter(w => fold(w) === foldedStem);
        if (foldedMatches.length === 1) return foldedMatches[0];
        // Only a misheard first letter is corrected here ("galemi" -> KALEM).
        const nearStem = pool.filter(w => {
          const f = fold(w);
          return f.slice(1) === foldedStem.slice(1) && f[0] !== foldedStem[0];
        });
        if (nearStem.length === 1) return nearStem[0];
      }
    }
  }

  // Missing diacritics or ı/i confusion.
  const folded = fold(candidate);
  const foldedMatches = pool.filter(w => fold(w) === folded);
  if (foldedMatches.length === 1) return foldedMatches[0];
  if (foldedMatches.length > 1) return null;

  // One-letter mishearing, only for five-letter candidates (a different length is usually another word).
  if (chars.length !== 5) return null;
  const near = pool.filter(w => distance(folded, fold(w), 1) <= 1);
  if (near.length === 1) return near[0];
  if (near.length > 1) {
    // Prefer the candidate that keeps the heard first letter; otherwise it is ambiguous.
    const sameStart = near.filter(w => fold(w)[0] === folded[0]);
    if (sameStart.length === 1) return sameStart[0];
    return null;
  }
  return null;
}

/**
 * Turn a spoken utterance into a five-letter Kelime Avı guess.
 * Spelling is not used: the player simply says the word.
 */
export function resolveSpokenLingoWord(transcript: string, first: string): SpokenLingoWord {
  const tokens = tokenize(transcript);
  const heard = tokens.join(' ');
  if (!tokens.length) return { kind: 'empty', word: '', snapped: false, heard: '' };
  if (tokens.length === 1 && ['temizle', 'sil', 'temizleyin'].includes(tokens[0])) {
    return { kind: 'clear', word: '', snapped: false, heard };
  }
  const correction = Math.max(tokens.lastIndexOf('hayır'), tokens.lastIndexOf('düzeltme'));
  let input = correction >= 0 ? tokens.slice(correction + 1) : tokens;
  const content = input.filter(t => !fillers.has(t));
  if (content.length) input = content;
  if (!input.length) return { kind: 'empty', word: '', snapped: false, heard };

  const list = candidates(input);

  // 1. A five-letter candidate that starts with the given letter.
  const exact = list.filter(c => Array.from(c).length === 5 && c.startsWith(first));
  const known = exact.find(c => dictionarySet.has(c));
  if (known) return { kind: 'word', word: known, snapped: false, heard };
  if (exact.length) {
    // Not in the dictionary: accept it as said, unless a diacritic fix gives a real word.
    for (const c of exact) {
      const fixed = snap(c, first);
      if (fixed && fold(fixed) === fold(c)) return { kind: 'word', word: fixed, snapped: fixed !== c, heard };
    }
    return { kind: 'word', word: exact[exact.length - 1], snapped: false, heard };
  }

  // 2. Near misses: suffixes, missing diacritics, one-letter mishearings, split words.
  const ordered = [...list].sort((a, b) => Math.abs(Array.from(a).length - 5) - Math.abs(Array.from(b).length - 5));
  for (const c of ordered) {
    const fixed = snap(c, first);
    if (fixed) return { kind: 'word', word: fixed, snapped: fixed !== c, heard };
  }

  // 3. A clear five-letter word with the wrong first letter: report it (the game rejects it with a hint).
  const five = list.find(c => Array.from(c).length === 5 && dictionarySet.has(c));
  if (five) return { kind: 'word', word: five, snapped: false, heard };

  return { kind: 'unknown', word: '', snapped: false, heard };
}
