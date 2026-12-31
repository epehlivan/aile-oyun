import type { CategoryId, Difficulty, Question } from './quiz/questions';
import type { PartyPublic, PartySecret, PartySettings } from './party/types';
import type { WordPublic, WordSecret, WordSettings } from './words/types';
import type { FamilyPublic, FamilySecret, FamilySettings } from './family/types';
import type { HalkPublic, HalkSecret, HalkSettings } from './halk/types';

export type Phase = 'lobby' | 'prepare' | 'question' | 'reveal' | 'scoreboard' | 'party' | 'final' | 'closed';
export type Level = 'family' | 'kids' | 'hard';

export interface Settings {
  category: CategoryId | 'mixed';
  level: Level;
  count: 5 | 10 | 15;
  party?: PartySettings;
  words?: WordSettings;
  family?: FamilySettings;
  halk?: HalkSettings;
}

export interface PlayerInfo {
  playerId: string;
  name: string;
  avatar: string;
  joinedAt: number;
}

export interface Player extends PlayerInfo {
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  correctTime: number;
  fastest: number | null;
  online: boolean;
}

export interface Answer {
  choice: number;
  elapsed: number;
}

export interface RoundResult {
  choice: number | null;
  correct: boolean;
  base: number;
  bonus: number;
  points: number;
}

export interface PublicQuestion {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  text: string;
  options: string[];
}

export interface Reveal {
  correct: number;
  fact: string;
  distribution: number[];
  results: Record<string, RoundResult>;
}

export interface GameState {
  code: string;
  gameId: string;
  phase: Phase;
  settings: Settings;
  players: Player[];
  gameNumber: number;
  roundId: string;
  index: number;
  total: number;
  question: PublicQuestion | null;
  startedAt: number;
  endsAt: number;
  duration: number;
  answered: Record<string, number>;
  participants: string[];
  reveal: Reveal | null;
  previousRanks: Record<string, number>;
  seq: number;
  sentAt: number;
  party?: PartyPublic | null;
  words?: WordPublic | null;
  family?: FamilyPublic | null;
  halk?: HalkPublic | null;
}

export interface HostState extends GameState {
  deck: Question[];
  answers: Record<string, Answer>;
  seen: string[];
  partySecret?: PartySecret | null;
  wordsSecret?: WordSecret | null;
  familySecret?: FamilySecret | null;
  halkSecret?: HalkSecret | null;
}

export interface GameEngine {
  prepare(settings: Settings, seen: string[]): Question[];
  prepareMs: number;
  answerMs: number;
}

export const defaultSettings: Settings = { category: 'mixed', level: 'family', count: 10 };
