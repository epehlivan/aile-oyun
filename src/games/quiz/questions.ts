import { bindGameData } from '../../lib/dataLoader';
export type CategoryId = 'nature' | 'science' | 'general' | 'kids' | 'daily' | 'geography' | 'history';
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Question {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  text: string;
  options: [string, string, string, string];
  correct: number;
  fact: string;
}

export const questions: Question[] = [];
bindGameData('quiz', questions);
