import { normalizeTurkishAnswer } from '../party/common';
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
