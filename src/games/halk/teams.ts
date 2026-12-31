import { shuffle } from '../../lib/utils';
import type { Player, Settings } from '../types';
import { defaultHalkSettings, type HalkSettings } from './types';

export function halkSettings(s: Settings): HalkSettings {
  const cfg = { ...defaultHalkSettings, ...(s.halk ?? {}) };
  return {
    rounds: ([3, 5, 7] as const).includes(cfg.rounds) ? cfg.rounds : 5,
    teamCount: Math.min(4, Math.max(2, Math.round(cfg.teamCount) || 2)) as 2 | 3 | 4,
    teams: cfg.teams,
    multiplier: cfg.multiplier !== false,
  };
}

export function halkTeamCount(settings: Settings): number {
  return halkSettings(settings).teamCount;
}

/** Manual choices first, the rest balanced to the smallest team. */
export function halkLobbyTeams(players: Player[], settings: Settings): string[][] {
  const count = halkTeamCount(settings);
  const manual = halkSettings(settings).teams ?? {};
  const teams: string[][] = Array.from({ length: count }, () => []);
  const sorted = [...players].sort((a, b) => a.joinedAt - b.joinedAt);
  const rest: string[] = [];
  for (const p of sorted) {
    const t = manual[p.playerId];
    if (Number.isInteger(t) && t >= 0 && t < count) teams[t].push(p.playerId);
    else rest.push(p.playerId);
  }
  for (const id of rest) {
    let best = 0;
    for (let i = 1; i < count; i++) if (teams[i].length < teams[best].length) best = i;
    teams[best].push(id);
  }
  return teams;
}

export function halkShuffledTeams(players: Player[], settings: Settings): Record<string, number> {
  const count = halkTeamCount(settings);
  const ids = shuffle([...players].sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.playerId));
  const offset = Math.floor(Math.random() * count);
  const result: Record<string, number> = {};
  ids.forEach((id, i) => { result[id] = (i + offset) % count; });
  return result;
}

export function halkTeamOf(teams: string[][] | undefined, id: string): number | null {
  if (!teams) return null;
  const i = teams.findIndex(t => t.includes(id));
  return i < 0 ? null : i;
}

export function halkStartProblem(players: Player[], settings: Settings): string | null {
  const online = players.filter(p => p.online);
  if (online.length < 2) return 'Halk Ne Diyor? için en az 2 oyuncu gerekli.';
  const teams = halkLobbyTeams(online, settings);
  const empty = teams.map((t, i) => ({ t, i })).filter(x => !x.t.length);
  if (!empty.length) return null;
  return 'Her takımda en az 1 oyuncu olmalı. Takım sayısını azaltın ya da oyuncuları takımlara dağıtın.';
}

/** Which two teams meet in a round. */
export function duelForRound(teamCount: number, round: number): number[] {
  if (teamCount <= 2) return [0, 1];
  const pairs: number[][] = [];
  for (let a = 0; a < teamCount; a++) for (let b = a + 1; b < teamCount; b++) pairs.push([a, b]);
  return pairs[(round - 1) % pairs.length];
}

export function roundMultiplier(round: number, total: number, enabled: boolean): number {
  if (!enabled) return 1;
  if (round === total) return 3;
  if (round === total - 1) return 2;
  return 1;
}
