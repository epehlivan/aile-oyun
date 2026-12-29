import { checkGuess, normalizeTurkishAnswer } from '../party/common';
import { matchesPassa, type PassaClue } from './passaparolaClues';

export type SpokenMatch =
  | { kind: 'correct'; answer: string }
  | { kind: 'pass' }
  | { kind: 'none' };

const passPhrases = new Set([
  'pas', 'pas gec', 'pas geciyorum', 'pas gectim', 'pas diyorum',
  'ben pas', 'ben pas diyorum', 'ben pas geciyorum', 'pas pas',
]);

const negations = new Set(['degil', 'degildir', 'yok', 'hayir']);

export function matchSpokenPassa(transcript: string, clue: Pick<PassaClue, 'answer' | 'acceptedAnswers'>): SpokenMatch {
  const text = normalizeTurkishAnswer(transcript);
  if (!text) return { kind: 'none' };
  if (passPhrases.has(text)) return { kind: 'pass' };
  if (matchesPassa(text, clue)) {
    const exact = [clue.answer, ...clue.acceptedAnswers].find(a =>
      normalizeTurkishAnswer(a).replace(/ /g, '') === text.replace(/ /g, ''));
    return { kind: 'correct', answer: exact ?? clue.answer };
  }

  let stripped = text;
  const prefixes = [
    'benim cevabim', 'cevabim', 'cevap', 'bence', 'sanirim', 'galiba',
    'bu', 'eee', 'ee', 'ii', 'hmm', 'hm', 'sey', 'evet',
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of prefixes) {
      if (stripped.startsWith(p + ' ')) {
        stripped = stripped.slice(p.length + 1).trim();
        changed = true;
        break;
      }
    }
  }
  if (passPhrases.has(stripped)) return { kind: 'pass' };
  if (stripped !== text && matchesPassa(stripped, clue)) return { kind: 'correct', answer: clue.answer };

  const tokens = stripped.split(' ');
  if (tokens.some(t => negations.has(t))) return { kind: 'none' };

  const answers = [clue.answer, ...clue.acceptedAnswers];
  for (const answer of answers) {
    const target = normalizeTurkishAnswer(answer).replace(/ /g, '');
    if (!target) continue;
    // Match whole spoken tokens, including multi-word answers split differently by recognition.
    for (let i = 0; i < tokens.length; i++) {
      let joined = '';
      for (let j = i; j < tokens.length; j++) {
        joined += tokens[j];
        if (joined === target) return { kind: 'correct', answer };
        if (joined.length >= target.length) break;
      }
    }
  }
  return { kind: 'none' };
}

const guessPrefixes = [
  'benim tahminim', 'benim cevabim', 'tahminim', 'cevabim', 'tahmin', 'cevap',
  'bence bu', 'bence', 'sanirim', 'galiba', 'acaba', 'bu', 'eee', 'eeee', 'ee', 'ii', 'hmm', 'hm', 'sey',
];

/**
 * Check spoken guesses for Çiz ve Tahmin Et and Kelime & Emoji Tahmin on the host.
 * Uses the same accepted answers and Turkish normalization as typed guesses
 * (checkGuess === 'correct'); "close" guesses are not accepted.
 * Handles multi-word answers, film titles and idioms, including answers split
 * differently by recognition, and common lead-in words ("bence ...").
 */
export function matchSpokenGuess(transcript: string, answer: string, aliases: string[] = []): boolean {
  const text = normalizeTurkishAnswer(transcript).slice(0, 160);
  if (!text || !answer) return false;
  const targets = [answer, ...aliases].map(normalizeTurkishAnswer).filter(Boolean);
  if (!targets.length) return false;

  const candidates = [text];
  let stripped = text;
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of guessPrefixes) {
      if (stripped.startsWith(p + ' ')) {
        stripped = stripped.slice(p.length + 1).trim();
        candidates.push(stripped);
        changed = true;
        break;
      }
    }
  }
  for (const suffix of [' mi', ' mu', ' midir', ' mudur']) {
    if (stripped.endsWith(suffix)) candidates.push(stripped.slice(0, -suffix.length).trim());
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (checkGuess(candidate, answer, aliases) === 'correct') return true;
    const tokens = candidate.split(' ');
    if (tokens.some(t => negations.has(t))) continue;
    // The answer spoken inside a short sentence, matched on whole tokens.
    for (const target of targets) {
      const compact = target.replace(/ /g, '');
      for (let i = 0; i < tokens.length; i++) {
        let joined = '';
        for (let j = i; j < tokens.length; j++) {
          joined += tokens[j];
          if (joined === compact) return true;
          if (joined.length >= compact.length) break;
        }
      }
    }
  }
  return false;
}
