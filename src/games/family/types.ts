export type CityCategory = 'isim' | 'sehir' | 'hayvan' | 'bitki' | 'esya' | 'ulke' | 'meslek' | 'yemek';
export type MemoryLevel = 'kolay' | 'orta' | 'zor';

export interface FamilySettings {
  cityRounds: number;
  cityTime: number;
  cityCategories: CityCategory[];
  memoryLevel: MemoryLevel;
  memoryRounds: number;
}

export const defaultFamilySettings: FamilySettings = {
  cityRounds: 5,
  cityTime: 90,
  cityCategories: ['isim', 'sehir', 'hayvan', 'bitki', 'esya', 'ulke'],
  memoryLevel: 'orta',
  memoryRounds: 5,
};

export function isFamilyGame(gameId: string): boolean {
  return gameId === 'isimsehir' || gameId === 'hafiza';
}

export interface CityCell {
  text: string;
  key: string;
  auto: boolean;
  valid: boolean;
  reason: '' | 'empty' | 'letter' | 'unknown';
  points: 0 | 5 | 10;
}

export interface CityPublic {
  kind: 'city';
  stage: 'letter' | 'writing' | 'collecting' | 'result';
  round: number;
  total: number;
  letter: string;
  rollId: string;
  used: string[];
  categories: CityCategory[];
  progress: Record<string, number>;
  done: Record<string, boolean>;
  board: Record<string, CityCell[]> | null;
  totals: Record<string, number>;
  closeAt: number;
}

export interface MemoryItem {
  id: string;
  emoji: string;
  name: string;
}

export interface MemoryTile {
  item: string;
  color: number;
}

export interface MemoryScene {
  theme: number;
  cols: number;
  rows: number;
  tiles: (MemoryTile | null)[];
}

export interface MemoryOption {
  label: string;
  emoji?: string;
  color?: number;
}

export type MemoryQuestionKind = 'present' | 'absent' | 'count' | 'color' | 'place' | 'missing' | 'changed';

export interface MemoryQuestion {
  kind: MemoryQuestionKind;
  text: string;
  subject?: string;
  options: MemoryOption[];
  altered?: MemoryScene;
}

export interface MemoryResult {
  choice: number | null;
  correct: boolean;
  points: number;
  bonus: number;
}

export interface MemoryPublic {
  kind: 'memory';
  stage: 'ready' | 'look' | 'question' | 'reveal' | 'scoreboard';
  round: number;
  total: number;
  level: MemoryLevel;
  scene: MemoryScene | null;
  qIndex: number;
  qTotal: number;
  question: MemoryQuestion | null;
  answered: Record<string, number>;
  reveal: { correct: number; focus: number[]; note: string; results: Record<string, MemoryResult> } | null;
  roundPoints: Record<string, number>;
  closeAt: number;
}

export type FamilyPublic = CityPublic | MemoryPublic;

export interface CitySecret {
  kind: 'city';
  drafts: Record<string, { values: string[]; seq: number }>;
  base: Record<string, number>;
  skipped: string[];
}

export interface MemorySecret {
  kind: 'memory';
  scene: MemoryScene;
  questions: (MemoryQuestion & { correct: number; focus: number[]; note: string })[];
  answers: Record<string, { choice: number; elapsed: number }>;
  recent: string[];
}

export type FamilySecret = CitySecret | MemorySecret;
