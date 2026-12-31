import { getCachedGameData, isDataGame } from '../lib/dataLoader';
import { getUsedIds, type PoolStats } from '../lib/usedPool';

export const POOL_TOTALS: Record<string, number> = {
  quiz: 2000,
  draw: 2000,
  emoji: 2000,
  agent: 2000,
  lingo: 2000,
  passaparola: 2000,
  halk: 504,
};

export const gamePools: Record<string, { unit: string }> = {
  quiz: { unit: 'soru' },
  draw: { unit: 'kelime' },
  emoji: { unit: 'bulmaca' },
  agent: { unit: 'kelime' },
  lingo: { unit: 'kelime' },
  passaparola: { unit: 'ipucu' },
  halk: { unit: 'soru' },
};

export const poolFreeNotes: Record<string, string> = {
  isimsehir: 'Her oyunda rastgele harfler',
  hafiza: 'Her turda yeni bir sahne',
};

const idCache = new Map<string, Set<string>>();

export function getGamePoolStats(gameId: string): PoolStats {
  const usedIds = getUsedIds(gameId);
  if (isDataGame(gameId) && gamePools[gameId]) {
    const data = getCachedGameData(gameId);
    if (data) {
      let ids = idCache.get(gameId);
      if (!ids) {
        ids = new Set(data.map(item => 'word' in item && gameId === 'lingo' ? item.word : (item as { id: string }).id));
        idCache.set(gameId, ids);
      }
      let used = 0;
      for (const id of usedIds) if (ids.has(id)) used++;
      return { total: ids.size, used, remaining: ids.size - used };
    }
  }
  const total = POOL_TOTALS[gameId] ?? 0;
  const used = Math.min(total, usedIds.size);
  return { total, used, remaining: total - used };
}
