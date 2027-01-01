import { shuffle } from './utils';
import { resetLetterHistory } from '../games/words/lingoLetters';

export const POOL_GAMES = ['quiz', 'draw', 'emoji', 'agent', 'lingo', 'passaparola', 'halk'] as const;
const PREFIX = 'aile-oyun:used:';
const EVENT = 'aile-oyun:used-changed';
const memory = new Map<string, string[]>();

export function textKey(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function storageKey(gameId: string): string {
  return PREFIX + gameId;
}

export function getUsedIds(gameId: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey(gameId));
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.filter((x): x is string => typeof x === 'string'));
      return new Set();
    }
    return new Set(memory.get(gameId) ?? []);
  } catch {
    return new Set(memory.get(gameId) ?? []);
  }
}

function notify(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

function write(gameId: string, ids: string[]): void {
  try {
    if (ids.length) localStorage.setItem(storageKey(gameId), JSON.stringify(ids));
    else localStorage.removeItem(storageKey(gameId));
    memory.delete(gameId);
  } catch {
    if (ids.length) memory.set(gameId, ids);
    else memory.delete(gameId);
  }
}

export function markUsed(gameId: string, ids: string[]): void {
  const used = getUsedIds(gameId);
  let changed = false;
  for (const id of ids) {
    if (id && !used.has(id)) {
      used.add(id);
      changed = true;
    }
  }
  if (!changed) return;
  write(gameId, [...used]);
  notify();
}

export function resetUsed(gameId: string): void {
  write(gameId, []);
  if (gameId === 'lingo') {
    for (const extra of ['lingo4', 'lingo6', 'lingo7']) write(extra, []);
    resetLetterHistory();
  }
  notify();
}

export function resetAllUsed(): void {
  for (const gameId of POOL_GAMES) write(gameId, []);
  for (const extra of ['lingo4', 'lingo6', 'lingo7']) write(extra, []);
  resetLetterHistory();
  notify();
}

export interface PoolStats { total: number; used: number; remaining: number }

export function getPoolStats(gameId: string, allIds: string[]): PoolStats {
  const usedIds = getUsedIds(gameId);
  const unique = [...new Set(allIds)];
  const used = unique.filter(id => usedIds.has(id)).length;
  return { total: unique.length, used, remaining: unique.length - used };
}

export function pickUnusedItems<T>(
  gameId: string,
  items: T[],
  getKey: (item: T) => string,
  count: number,
  options: { priority?: (item: T) => number; exclude?: Iterable<string> } = {},
): { picked: T[]; exhausted: boolean } {
  const limit = Math.max(0, Math.floor(count));
  const used = getUsedIds(gameId);
  const excluded = new Set(options.exclude ?? []);
  const unique = new Map<string, T>();
  for (const item of items) {
    const key = getKey(item);
    if (!unique.has(key)) unique.set(key, item);
  }
  const candidates = shuffle([...unique.values()]);
  const priority = options.priority ?? (() => 0);
  candidates.sort((a, b) => priority(a) - priority(b));

  const fresh = candidates.filter(item => !used.has(getKey(item)) && !excluded.has(getKey(item)));
  const picked = fresh.slice(0, limit);
  if (picked.length < limit) {
    const chosen = new Set(picked.map(getKey));
    // Prefer items that have not appeared in the current game, then older used items.
    const order = new Map([...used].map((id, i) => [id, i]));
    const fallback = candidates
      .filter(item => !chosen.has(getKey(item)))
      .sort((a, b) => {
        const ak = getKey(a), bk = getKey(b);
        return Number(excluded.has(ak)) - Number(excluded.has(bk))
          || Number(used.has(ak)) - Number(used.has(bk))
          || (order.get(ak) ?? 0) - (order.get(bk) ?? 0);
      });
    picked.push(...fallback.slice(0, limit - picked.length));
  }
  return { picked, exhausted: fresh.length < limit };
}

export function subscribeUsed(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(PREFIX)) listener();
  };
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}
