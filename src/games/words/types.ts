export type TileMark = 'green' | 'yellow' | 'gray';
export type LetterStatus = 'pending' | 'correct' | 'passed' | 'missed';

export interface WordSettings {
  lingoMode: 'auto' | 'elimination' | 'classic';
  lingoCount: 3 | 5 | 7;
  lingoTime: 60 | 90 | 120;
  lingoLevel: 'aile' | 'cocuk' | 'zor';
  passaSet: 'mixed' | 'genel' | 'cocuk' | 'gunluk';
  passaTime: 90 | 120 | 180;
}

export const defaultWordSettings: WordSettings = {
  lingoMode: 'auto',
  lingoCount: 5,
  lingoTime: 90,
  lingoLevel: 'aile',
  passaSet: 'mixed',
  passaTime: 120,
};

export interface LingoGuess {
  marks: TileMark[];
  word?: string;
}

export interface LingoTurn {
  order: string[];
  index: number;
  playerId: string;
  draft: string;
  draftSeq: number;
  reason: 'solved' | 'timeout' | 'exhausted' | 'skipped' | 'removed' | null;
}

export const LINGO_STEAL_POINTS = 500;
export const LINGO_STEAL_MS = 10000;

export interface LingoStealAttempt {
  playerId: string;
  word: string;
  result: 'correct' | 'wrong' | 'timeout' | 'passed' | 'removed';
}

export interface LingoSteal {
  reason: 'timeout' | 'exhausted';
  phase: 'open' | 'answering' | 'done';
  seq: number;
  eligible: string[];
  playerId: string | null;
  attempts: LingoStealAttempt[];
  winnerId: string | null;
  feedback: { playerId: string; text: string } | null;
}

export interface LingoProgress {
  stealPoints?: number;
  answer?: string;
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

/** One player's own Harf Çemberi wheel, clock and current clue. */
export interface PassaRun {
  letters: LetterStatus[];
  letterIndex: number;
  pass: 1 | 2;
  clue: string;
  first: string;
  done: boolean;
  startedAt: number;
  endsAt: number;
  remainingMs: number;
  correct: number;
  seq: number;
  feedback: string;
  feedbackKind: '' | 'correct' | 'wrong' | 'pass' | 'done';
  feedbackId: string;
  shownAnswer: string | null;
  paused?: boolean;
  totalMs?: number;
}

export interface PassaTurn {
  order: string[];
  playerId: string;
  number: number;
  handover: boolean;
  readyAt: number;
  previous?: { playerId: string; name: string; feedback: string; feedbackKind: PassaRun['feedbackKind'] };
  latest?: { playerId: string; name: string; feedback: string; feedbackKind: PassaRun['feedbackKind'] };
}

export interface LingoElimination {
  contestants: string[];
  eliminatedIds: string[];
  eliminationOrder: string[];
  lastEliminatedId: string | null;
  championId: string | null;
  tieBreak: boolean;
}

export interface WordPublic {
  steal?: LingoSteal;
  turn?: LingoTurn;
  elimination?: LingoElimination;
  eliminatedIds?: string[];
  eliminationOrder?: string[];
  soloPractice?: boolean;
  kind: 'lingo' | 'passaparola';
  stage: 'playing' | 'steal' | 'turn' | 'result';
  round: number;
  total: number;
  answer: string | null;
  first: string;
  /** Letters in the current Kelime Avı word (4–7); the same for every player of a stage. */
  wordLength?: number;
  lingo: Record<string, LingoProgress>;
  pass: 1 | 2;
  letterIndex: number;
  letters: LetterStatus[];
  clue: string;
  responses: Record<string, PassaResponse>;
  passaRuns?: Record<string, PassaRun>;
  passaTurn?: PassaTurn;
  closeAt: number;
  processed: string[];
}

export interface WordSecret {
  cursor?: number;
  deck: string[];
  answer: string;
  accepted: string[];
  passaRuns?: Record<string, { deck: string[]; answer: string; accepted: string[] }>;
  /** Starting letters already used in this game, per word length. */
  lingoLetters?: Record<number, string[]>;
}

export function isWordGame(id: string): boolean {
  return id === 'lingo' || id === 'passaparola';
}
