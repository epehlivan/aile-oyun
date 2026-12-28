export type TileMark = 'green' | 'yellow' | 'gray';
export type LetterStatus = 'pending' | 'correct' | 'passed' | 'missed';

export interface WordSettings {
  lingoCount: 3 | 5 | 7;
  lingoTime: 60 | 90 | 120;
  lingoLevel: 'aile' | 'cocuk' | 'zor';
  passaSet: 'mixed' | 'genel' | 'cocuk' | 'gunluk';
  passaTime: 15 | 20 | 25;
}

export const defaultWordSettings: WordSettings = {
  lingoCount: 5,
  lingoTime: 90,
  lingoLevel: 'aile',
  passaSet: 'mixed',
  passaTime: 20,
};

export interface LingoGuess {
  marks: TileMark[];
}

export interface LingoProgress {
  guesses: LingoGuess[];
  status: 'playing' | 'solved' | 'exhausted';
  points: number;
  base: number;
  bonus: number;
  elapsed: number;
}

export interface PassaResponse {
  status: 'thinking' | 'correct' | 'passed';
  points: number;
  wrong: number;
  feedback: string;
  feedbackId: string;
}

export interface WordPublic {
  kind: 'lingo' | 'passaparola';
  stage: 'playing' | 'result';
  round: number;
  total: number;
  answer: string | null;
  first: string;
  lingo: Record<string, LingoProgress>;
  pass: 1 | 2;
  letterIndex: number;
  letters: LetterStatus[];
  clue: string;
  responses: Record<string, PassaResponse>;
  closeAt: number;
  processed: string[];
}

export interface WordSecret {
  deck: string[];
  answer: string;
  accepted: string[];
}

export function isWordGame(id: string): boolean {
  return id === 'lingo' || id === 'passaparola';
}
