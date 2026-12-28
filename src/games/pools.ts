import { questions } from './quiz/questions';
import { drawWords, emojiPuzzles, spyWords } from './party/content';
import { lingoWords } from './words/lingoWords';
import { passaClues } from './words/passaparolaClues';

export const gamePools: Record<string, { ids: string[]; unit: string }> = {
  quiz: { ids: questions.map(q => q.id), unit: 'soru' },
  draw: { ids: drawWords.map(w => w.id), unit: 'kelime' },
  emoji: { ids: emojiPuzzles.map(p => p.id), unit: 'bulmaca' },
  agent: { ids: spyWords.map(w => w.id), unit: 'kelime' },
  lingo: { ids: lingoWords.map(w => w.word), unit: 'kelime' },
  passaparola: { ids: passaClues.map(c => c.id), unit: 'ipucu' },
};
