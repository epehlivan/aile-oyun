import { shuffle } from '../../lib/utils';
import type { GameState, Player, Settings } from '../types';
import { partySettings } from './common';

export interface TeamDef {
  name: string;
  emoji: string;
  color: string;
  soft: string;
}

export const TEAM_DEFS: TeamDef[] = [
  { name: 'Kırmızı Takım', emoji: '🔴', color: '#ef4444', soft: '#ef444433' },
  { name: 'Mavi Takım', emoji: '🔵', color: '#3b82f6', soft: '#3b82f633' },
  { name: 'Yeşil Takım', emoji: '🟢', color: '#22c55e', soft: '#22c55e33' },
  { name: 'Sarı Takım', emoji: '🟡', color: '#eab308', soft: '#eab30833' },
];

export function teamDef(index: number | null | undefined): TeamDef {
  return TEAM_DEFS[index ?? 0] ?? TEAM_DEFS[0];
}

export function teamCountOf(settings: Settings): number {
  const n = partySettings(settings).drawTeamCount ?? 2;
  return Math.min(4, Math.max(2, n));
}

/** Lobby players that count for team assignment (offline lobby players kept briefly are included). */
export function lobbyPlayers(players: Player[]): Player[] {
  return [...players].sort((a, b) => a.joinedAt - b.joinedAt);
}

export function drawModeOf(settings: Settings, playerCount: number): 'team' | 'solo' {
  const choice = partySettings(settings).drawMode ?? 'auto';
  if (choice === 'team' || choice === 'solo') return choice;
  return playerCount >= 4 ? 'team' : 'solo';
}

/** Assign every lobby player to a team: manual choices first, the rest balanced round-robin. */
export function lobbyTeams(players: Player[], settings: Settings): string[][] {
  const count = teamCountOf(settings);
  const manual = partySettings(settings).drawTeams ?? {};
  const teams: string[][] = Array.from({ length: count }, () => []);
  const rest: string[] = [];
  for (const p of lobbyPlayers(players)) {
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

export function teamOf(teams: string[][] | undefined, id: string): number | null {
  if (!teams) return null;
  const i = teams.findIndex(t => t.includes(id));
  return i < 0 ? null : i;
}

export function teamStartProblem(players: Player[], settings: Settings): string | null {
  const teams = lobbyTeams(players, settings);
  const small = teams.map((t, i) => ({ t, i })).filter(x => x.t.length < 2);
  if (!small.length) return null;
  const names = small.map(x => teamDef(x.i).name).join(', ');
  return 'Takım modunda her takımda en az 2 oyuncu olmalı. ' + names + ' için oyuncu eksik. ' +
    'Oyuncu ekleyin, takımları düzenleyin ya da Bireysel modu seçin.';
}

export function shuffledTeams(players: Player[], settings: Settings): Record<string, number> {
  const count = teamCountOf(settings);
  const ids = shuffle(lobbyPlayers(players).map(p => p.playerId));
  const offset = Math.floor(Math.random() * count);
  const result: Record<string, number> = {};
  ids.forEach((id, i) => { result[id] = (i + offset) % count; });
  return result;
}

/** Turns rotate between teams; within a team the drawer rotates so everybody draws. */
export function buildTeamSchedule(teams: string[][], rounds: number): { team: number; drawerId: string }[] {
  const schedule: { team: number; drawerId: string }[] = [];
  const ptr = teams.map(() => 0);
  const perRound = Math.max(1, ...teams.map(t => t.length));
  for (let r = 0; r < rounds; r++) {
    for (let slot = 0; slot < perRound; slot++) {
      teams.forEach((members, team) => {
        if (!members.length) return;
        schedule.push({ team, drawerId: members[ptr[team] % members.length] });
        ptr[team]++;
      });
    }
  }
  return schedule;
}

/** Up to 100 points, scaled by remaining time; at least 20 if solved. */
export function teamTurnPoints(elapsed: number, duration: number): number {
  if (!duration) return 100;
  const remaining = Math.max(0, Math.min(duration, duration - elapsed));
  return Math.max(20, Math.round(100 * remaining / duration));
}

export function isTeamDraw(s: GameState): boolean {
  return s.gameId === 'draw' && !!s.party?.teamMode && Array.isArray(s.party.teams);
}

export function rankedTeams(s: GameState): { team: number; score: number; rank: number }[] {
  const scores = s.party?.teamScores ?? [];
  const list = scores.map((score, team) => ({ team, score, rank: 1 }));
  list.sort((a, b) => b.score - a.score || a.team - b.team);
  list.forEach((x, i) => { x.rank = i > 0 && list[i - 1].score === x.score ? list[i - 1].rank : i + 1; });
  return list;
}
