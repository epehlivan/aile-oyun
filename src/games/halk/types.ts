export interface HalkSettings {
  rounds: 3 | 5 | 7;
  teamCount: 2 | 3 | 4;
  teams?: Record<string, number>;
  multiplier: boolean;
}

export const defaultHalkSettings: HalkSettings = { rounds: 5, teamCount: 2, multiplier: true };

export function isHalkGame(gameId: string): boolean {
  return gameId === 'halk';
}

export interface HalkAnswer {
  text: string;
  points: number;
  accepted: string[];
}

export interface HalkQuestion {
  id: string;
  q: string;
  answers: HalkAnswer[];
}

export type HalkStage = 'play' | 'roundEnd';

export interface HalkTile {
  revealed: boolean;
  text: string | null;
  points: number | null;
  /** Bu cevabı bulan takım. Tur sonunda kendiliğinden açılanlarda null. */
  team?: number | null;
}

export interface HalkTurn {
  playerId: string;
  team: number;
  status: 'pending' | 'correct' | 'wrong' | 'skip';
  text: string;
  points: number;
}

export interface HalkEvent {
  id: string;
  kind: 'correct' | 'wrong' | 'info';
  text: string;
  team: number | null;
}

export interface HalkPublic {
  stage: HalkStage;
  round: number;
  total: number;
  multiplier: number;
  question: string;
  tiles: HalkTile[];
  teams: string[][];
  teamScores: number[];
  roundScores: number[];
  turns: HalkTurn[];
  turnIndex: number;
  turnKey: string;
  turnId: string | null;
  event: HalkEvent | null;
  feedback: Record<string, { id: string; text: string; ok: boolean }>;
  canUndo: boolean;
}

export interface HalkSecret {
  question: HalkQuestion;
  used: string[];
  /** Takım -> sıradaki oyuncu. Soru değişse de kaldığı yerden devam eder. */
  nextPlayers: Record<string, string>;
  undo: HalkPublic | null;
  undoNext: Record<string, string> | null;
}
