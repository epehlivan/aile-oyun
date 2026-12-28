export interface PartySettings {
  drawRounds: 1 | 2 | 3;
  drawTime: 60 | 75 | 90;
  emojiCategory: string;
  emojiCount: 5 | 10 | 15;
  emojiTime: 25 | 35 | 45;
  spyCategory: string;
  spyCount: 1 | 2;
  clueRounds: 1 | 2;
  /** Çiz ve Tahmin Et: 'auto' = 4+ oyuncuda Takım, aksi halde Bireysel. */
  drawMode?: DrawModeChoice;
  drawTeamCount?: 2 | 3 | 4;
  /** Ev sahibinin elle yaptığı takım atamaları (oyuncu -> takım sırası). */
  drawTeams?: Record<string, number>;
}

export type DrawModeChoice = 'auto' | 'team' | 'solo';

export interface TeamTurn {
  team: number;
  drawerId: string;
}

export interface DrawTeamResult {
  team: number;
  drawerId: string | null;
  guesserId: string | null;
  points: number;
  elapsed: number;
  skipped: boolean;
}

export const defaultPartySettings: PartySettings = {
  drawRounds: 1,
  drawTime: 75,
  emojiCategory: 'mixed',
  emojiCount: 5,
  emojiTime: 35,
  spyCategory: 'mixed',
  spyCount: 1,
  clueRounds: 1,
};

export interface Stroke {
  id: string;
  color: string;
  size: number;
  points: number[];
}

export interface StrokeSegment {
  id: string;
  color: string;
  size: number;
  start: number;
  points: number[];
}

export interface FeedItem {
  id: string;
  playerId: string;
  text: string;
  correct: boolean;
  at: number;
}

export interface Solved {
  points: number;
  base: number;
  bonus: number;
  elapsed: number;
}

export interface PrivateCard {
  word?: string;
  category?: string;
  spy?: boolean;
  choices?: string[];
  finalOptions?: string[];
}

export type PartyStage =
  | 'choose' | 'drawing'
  | 'prepare' | 'puzzle'
  | 'roles' | 'clues' | 'voting' | 'spyReveal' | 'lastChance'
  | 'result';

export interface Clue {
  playerId: string;
  text: string;
  round: number;
}

export interface SpyResult {
  spies: string[];
  accused: string[];
  caught: string[];
  word: string;
  votes: Record<string, string>;
  finalGuesses: Record<string, string>;
  outcome: string;
}

export interface PartyPublic {
  kind: 'draw' | 'emoji' | 'spy';
  stage: PartyStage;
  round: number;
  totalRounds: number;
  turn: number;
  totalTurns: number;
  drawerId: string | null;
  category: string;
  emojis: string;
  mask: string[];
  hint: string | null;
  answer: string | null;
  strokes: Stroke[];
  drawVersion: number;
  feed: FeedItem[];
  solved: Record<string, Solved>;
  gains: Record<string, number>;
  feedback: Record<string, { id: string; text: string; kind: 'wrong' | 'close' | 'correct' }>;
  cards: Record<string, PrivateCard>;
  ready: string[];
  order: string[];
  clueIndex: number;
  clues: Clue[];
  spyCount: number;
  voted: string[];
  spyResult: SpyResult | null;
  finalDone: string[];
  /** Takım modu (yalnızca Çiz ve Tahmin Et). */
  teamMode?: boolean;
  teams?: string[][];
  teamScores?: number[];
  activeTeam?: number | null;
  teamResult?: DrawTeamResult | null;
}

export interface PartySecret {
  word: string;
  aliases: string[];
  choices: { word: string; category: string; aliases: string[] }[];
  hint: string;
  hintOrder: number[];
  hintLevel: number;
  order: string[];
  spies: string[];
  votes: Record<string, string>;
  finalOptions: string[];
  finalGuesses: Record<string, string>;
  categoryId: string;
  schedule?: TeamTurn[];
  drawerOfflineSince?: number;
}
