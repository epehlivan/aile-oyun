import { bindGameData } from '../../lib/dataLoader';
import type { Difficulty } from '../quiz/questions';

export interface DrawWord {
  id: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  aliases: string[];
}

export interface EmojiPuzzle {
  id: string;
  emojis: string;
  answer: string;
  acceptedAnswers: string[];
  category: string;
  hint: string;
  difficulty: Difficulty;
}

export interface SpyWord {
  id: string;
  word: string;
  category: string;
}

export const drawWords: DrawWord[] = [];
export const emojiPuzzles: EmojiPuzzle[] = [];
export const spyWords: SpyWord[] = [];
bindGameData('draw', drawWords);
bindGameData('emoji', emojiPuzzles);
bindGameData('agent', spyWords);
