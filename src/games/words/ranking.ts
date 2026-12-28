import type { GameState, Player } from '../types';

export function eliminationPlayers(s: GameState): Player[] | null {
  const e = s.gameId === 'lingo' ? s.words?.elimination : undefined;
  if (!e) return null;
  const order = e.eliminationOrder;
  const group = (p: Player) => {
    if (e.championId === p.playerId) return 0;
    if (!e.contestants.includes(p.playerId)) return 2;
    return e.eliminatedIds.includes(p.playerId) ? 1 : 0;
  };
  return [...s.players].sort((a, b) => {
    const ga = group(a), gb = group(b);
    if (ga !== gb) return ga - gb;
    if (e.championId && a.playerId !== b.playerId) {
      if (a.playerId === e.championId) return -1;
      if (b.playerId === e.championId) return 1;
    }
    if (ga === 1) {
      const diff = order.indexOf(b.playerId) - order.indexOf(a.playerId);
      if (diff) return diff;
    }
    return b.score - a.score || a.joinedAt - b.joinedAt;
  });
}

export function isLingoEliminated(s: GameState, id: string): boolean {
  return s.gameId === 'lingo' && !!s.words?.elimination?.eliminatedIds.includes(id);
}
