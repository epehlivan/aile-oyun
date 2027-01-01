import type { Question } from '../games/quiz/questions';
import type { DrawWord, EmojiPuzzle, SpyWord } from '../games/party/content';
import type { LingoWord } from '../games/words/lingoWords';
import { lingoLengthPools } from '../games/words/lingoPools';
import type { PassaClue } from '../games/words/passaparolaClues';
import type { CityDictionaryEntry } from '../games/family/cityScoring';
import type { HalkQuestion } from '../games/halk/types';

export interface GameData {
  quiz: Question[];
  draw: DrawWord[];
  emoji: EmojiPuzzle[];
  agent: SpyWord[];
  lingo: LingoWord[];
  passaparola: PassaClue[];
  isimsehir: CityDictionaryEntry[];
  halk: HalkQuestion[];
}
export type DataGameId = keyof GameData;

const cache = new Map<string, unknown[]>();
const inflight = new Map<string, Promise<unknown[]>>();
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
const binders = new Map<string, (items: never[]) => void>();
let version = 0;

function changed() {
  version++;
  listeners.forEach(listener => listener());
}

export function isDataGame(gameId: string): gameId is DataGameId {
  return ['quiz', 'draw', 'emoji', 'agent', 'lingo', 'passaparola', 'isimsehir', 'halk'].includes(gameId);
}

export function bindGameData<K extends DataGameId>(gameId: K, target: GameData[K]): void {
  binders.set(gameId, (items: never[]) => {
    const array = target as unknown[];
    array.splice(0, array.length, ...items);
  });
}

export function getCachedGameData<K extends DataGameId>(gameId: K): GameData[K] | undefined {
  return cache.get(gameId) as GameData[K] | undefined;
}

export function isGameDataLoaded(gameId: string): boolean {
  return !isDataGame(gameId) || cache.has(gameId);
}

export function getGameDataError(gameId: string): string | undefined {
  return errors.get(gameId);
}

export function subscribeGameData(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getGameDataVersion(): number {
  return version;
}

/** Four, six and seven letter Kelime Avı pools, fetched together with the five-letter pool. */
async function loadLingoLengthPools(): Promise<void> {
  await Promise.all(([4, 6, 7] as const).map(async length => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/lingo${length}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Oyun içeriği yüklenemedi (HTTP ' + response.status + ').');
    const data: unknown = await response.json();
    if (!Array.isArray(data) || data.length === 0) throw new Error('Oyun içeriği geçersiz.');
    const target = lingoLengthPools[length];
    target.splice(0, target.length, ...(data as LingoWord[]));
  }));
}

export function loadGameData<K extends DataGameId>(gameId: K): Promise<GameData[K]> {
  const cached = cache.get(gameId);
  if (cached) return Promise.resolve(cached as GameData[K]);
  const pending = inflight.get(gameId);
  if (pending) return pending as Promise<GameData[K]>;

  errors.delete(gameId);
  const promise = (async () => {
    try {
      if (!isDataGame(gameId)) throw new Error('Bilinmeyen oyun: ' + gameId);
      const response = await fetch(`${import.meta.env.BASE_URL}data/${gameId}.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error('Oyun içeriği yüklenemedi (HTTP ' + response.status + ').');
      const data: unknown = await response.json();
      if (!Array.isArray(data) || data.length === 0) throw new Error('Oyun içeriği geçersiz.');
      binders.get(gameId)?.(data as never[]);
      if (gameId === 'lingo') await loadLingoLengthPools();
      cache.set(gameId, data);
      return data;
    } catch (error) {
      errors.set(gameId, 'Oyun içeriği yüklenemedi. Bağlantını kontrol edip tekrar dene.');
      throw error;
    } finally {
      inflight.delete(gameId);
      changed();
    }
  })();
  inflight.set(gameId, promise);
  return promise as Promise<GameData[K]>;
}
