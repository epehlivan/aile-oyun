export interface HalkSettings {
  /** Tur sayısı. */
  rounds: 3 | 5 | 7;
  teamCount: 2 | 3 | 4;
  /** Ev sahibinin elle yaptığı takım atamaları (oyuncu -> takım sırası). */
  teams?: Record<string, number>;
  /** Açıkken sondan bir önceki tur ×2, son tur ×3 puan değerindedir. */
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

export type HalkStage = 'faceoff' | 'answer' | 'play' | 'steal' | 'roundEnd';

/** Tahtadaki bir cevap. Açılmadan önce metin ve puan yalnızca ev sahibinde durur. */
export interface HalkTile {
  revealed: boolean;
  text: string | null;
  points: number | null;
}

export interface HalkFaceoffResult {
  playerId: string;
  team: number;
  text: string;
  /** Bulunan cevabın sırası (0 = en popüler), bulamadıysa null. */
  index: number | null;
}

export interface HalkEvent {
  id: string;
  kind: 'buzz' | 'correct' | 'wrong' | 'strike' | 'stealOk' | 'stealFail' | 'control' | 'info';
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
  /** Bu turda karşı karşıya gelen iki takım. */
  duel: number[];
  /** Her düello takımının buzzer oyuncusu. */
  faceoff: Record<string, string>;
  buzzedBy: string | null;
  buzzedTeam: number | null;
  /** Buzzerda verilen cevaplar, sırayla. */
  faceoffResults: HalkFaceoffResult[];
  controlTeam: number | null;
  /** Şu an cevap vermesi gereken oyuncu. */
  turnId: string | null;
  strikes: number;
  pot: number;
  roundWinner: number | null;
  roundPoints: number;
  stolen: boolean;
  event: HalkEvent | null;
  /** Oyuncu -> son geri bildirim (yanlış cevap vb.). */
  feedback: Record<string, { id: string; text: string; ok: boolean }>;
  canUndo: boolean;
}

export interface HalkSecret {
  question: HalkQuestion;
  used: string[];
  facePtr: number[];
  playPtr: number[];
  undo: { pub: HalkPublic; secret: Omit<HalkSecret, 'undo'> } | null;
}
