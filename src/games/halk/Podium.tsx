import type { GameState } from '../types';
import { teamDef } from '../party/teams';
import { formatScore } from '../../lib/utils';
import { rankedHalkTeams, teamStyle } from './Shared';
import { halkTeamOf } from './teams';

export const halkTeamOfPublic = halkTeamOf;

export function HalkPodium({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const h = s.halk!;
  const ranked = rankedHalkTeams(h);
  const top = ranked.slice(0, 3);
  const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
  return <div className={'podium team-podium halk-podium ' + (compact ? 'compact' : '')} data-testid="halk-podium">
    {order.map(i => {
      const { team, score, rank } = top[i];
      const d = teamDef(team);
      return <div className={'podium-item place-' + (i + 1) + ' team-podium-item'} style={teamStyle(team)} key={team}>
        {i === 0 && <div className="crown">👑</div>}
        <div className="team-podium-emoji">{d.emoji}</div>
        <strong className="podium-name">{d.name}</strong>
        <span className="podium-score">{formatScore(score)} <small>puan</small></span>
        <div className="team-podium-members">
          {(h.teams[team] ?? []).map(id => {
            const pl = s.players.find(p => p.playerId === id);
            return pl ? <span key={id}>{pl.avatar} {pl.name}</span> : null;
          })}
        </div>
        <div className="podium-block"><span>{rank}</span></div>
      </div>;
    })}
  </div>;
}

export function halkFinalTitle(s: GameState): string {
  const h = s.halk;
  if (!h) return 'Oyun tamamlandı!';
  const ranked = rankedHalkTeams(h);
  if (!ranked.length) return 'Oyun tamamlandı!';
  const winners = ranked.filter(x => x.score === ranked[0].score);
  if (winners.length > 1) return 'Harika bir beraberlik! 🎉';
  return teamDef(winners[0].team).name + ' kazandı!';
}

export function HalkFinalRest({ s }: { s: GameState }) {
  const h = s.halk!;
  const ranked = rankedHalkTeams(h);
  if (ranked.length <= 3) return null;
  return <div className="team-final-rest">
    {ranked.slice(3).map(({ team, score, rank }) => <div key={team} style={teamStyle(team)}>
      <span>{rank}.</span><strong>{teamDef(team).emoji} {teamDef(team).name}</strong><b>{formatScore(score)} puan</b>
    </div>)}
  </div>;
}
