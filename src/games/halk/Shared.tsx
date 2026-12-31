import type { CSSProperties } from 'react';
import type { GameState, Player } from '../types';
import { teamDef } from '../party/teams';
import type { HalkPublic } from './types';

export function teamStyle(team: number | null | undefined): CSSProperties {
  const d = teamDef(team ?? 0);
  return { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
}

export function findPlayer(s: GameState, id: string | null | undefined): Player | undefined {
  return id ? s.players.find(p => p.playerId === id) : undefined;
}

export function rankedHalkTeams(h: HalkPublic): { team: number; score: number; rank: number }[] {
  const list = h.teamScores.map((score, team) => ({ team, score, rank: 1 }));
  list.sort((a, b) => b.score - a.score || a.team - b.team);
  list.forEach((x, i) => { x.rank = i > 0 && list[i - 1].score === x.score ? list[i - 1].rank : i + 1; });
  return list;
}

export function HalkTeamBadge({ team, small = false }: { team: number; small?: boolean }) {
  const d = teamDef(team);
  return <span className={'team-badge ' + (small ? 'small' : '')} style={teamStyle(team)}>{d.emoji} {d.name}</span>;
}

export function HalkGuesses({ h, team, compact = false }: { h: HalkPublic; team: number; compact?: boolean }) {
  const turns = (h.turns ?? []).filter(t => t.team === team);
  const left = turns.filter(t => t.status === 'pending').length;
  return <span className={'halk-guesses ' + (compact ? 'compact' : '')} data-testid={'halk-guesses-' + team} data-left={left}
    aria-label={left + ' tahmin hakkı kaldı'} title={left + ' tahmin hakkı kaldı'}>
    {[0, 1, 2].map(i => {
      const t = turns[i];
      const status = t?.status ?? 'skip';
      return <i key={i} className={'halk-guess ' + status}>{status === 'correct' ? '✓' : status === 'wrong' ? '×' : status === 'skip' ? '–' : ''}</i>;
    })}
    {!compact && <small>{left} hak</small>}
  </span>;
}

export function HalkBoard({ h, onReveal, compact = false }: {
  h: HalkPublic;
  onReveal?: (index: number) => void;
  compact?: boolean;
}) {
  const canTap = !!onReveal && h.stage === 'play' && !!h.turnId;
  return <div className={'halk-board ' + (compact ? 'compact ' : '')} data-testid="halk-board">
    {h.tiles.map((tile, i) => {
      const hidden = !tile.revealed;
      const owner = tile.revealed && tile.team !== null && tile.team !== undefined ? tile.team : null;
      const content = <>
        <span className="halk-tile-num">{i + 1}</span>
        <span className="halk-tile-text">{hidden ? '?' : tile.text}</span>
        <span className="halk-tile-points">{hidden ? '' : tile.points}</span>
      </>;
      const cls = 'halk-tile ' + (hidden ? 'hidden ' : 'revealed ') + (owner !== null ? 'owned ' : tile.revealed ? 'missed ' : '');
      const style = owner !== null ? teamStyle(owner) : undefined;
      return canTap && hidden
        ? <button key={i} type="button" className={cls + 'tappable'} onClick={() => onReveal!(i)} title="Bu cevabı aç / kabul et" data-testid={'halk-tile-' + i}>{content}</button>
        : <div key={i} className={cls} style={style} data-testid={'halk-tile-' + i} title={owner !== null ? teamDef(owner).name : undefined}>{content}</div>;
    })}
  </div>;
}
