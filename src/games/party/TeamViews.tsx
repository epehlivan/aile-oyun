import { useState, type CSSProperties } from 'react';
import { Shuffle } from 'lucide-react';
import type { HostController } from '../../lib/host';
import type { GameState } from '../types';
import { Avatar, useRemaining } from '../../components/ui';
import { formatScore } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { partySettings } from './common';
import {
  TEAM_DEFS, drawModeOf, lobbyTeams, rankedTeams, shuffledTeams, teamCountOf, teamDef, teamOf, teamTurnPoints,
} from './teams';
import { findPlayer } from './Shared';

function teamStyle(team: number): CSSProperties {
  const d = teamDef(team);
  return { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
}

export function TeamBadge({ team, small = false }: { team: number; small?: boolean }) {
  const d = teamDef(team);
  return <span className={'team-badge ' + (small ? 'small' : '')} style={teamStyle(team)}>{d.emoji} {d.name}</span>;
}

/** Lobby: mode, team count, and editable team columns. */
export function TeamLobbySetup({ c, s }: { c: HostController; s: GameState }) {
  const cfg = partySettings(s.settings);
  const mode = drawModeOf(s.settings, s.players.length);
  const count = teamCountOf(s.settings);
  const teams = lobbyTeams(s.players, s.settings);
  const [selected, setSelected] = useState<string | null>(null);

  const setMode = (drawMode: 'team' | 'solo') => {
    sound.play('click');
    c.updateSettings({ party: { ...cfg, drawMode } });
  };
  const setCount = (drawTeamCount: 2 | 3 | 4) => {
    sound.play('click');
    // Changing the number of teams rebalances everyone automatically.
    c.updateSettings({ party: { ...cfg, drawTeamCount, drawTeams: undefined } });
    setSelected(null);
  };
  const moveTo = (playerId: string, team: number) => {
    const current: Record<string, number> = {};
    teams.forEach((members, i) => members.forEach(id => { current[id] = i; }));
    current[playerId] = team;
    sound.play('click');
    c.setDrawTeams(current);
    setSelected(null);
  };

  const selectedTeam = selected ? teamOf(teams, selected) : null;
  const selectedPlayer = selected ? findPlayer(s, selected) : undefined;

  return <div className="setting-group team-setup">
    <h3>Oyun Modu</h3>
    <div className="party-choices" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
      <button className={'setting-option centered ' + (mode === 'team' ? 'selected' : '')} aria-pressed={mode === 'team'}
        onClick={() => setMode('team')}><span>👥</span>Takım</button>
      <button className={'setting-option centered ' + (mode === 'solo' ? 'selected' : '')} aria-pressed={mode === 'solo'}
        onClick={() => setMode('solo')}><span>🙋</span>Bireysel</button>
    </div>
    <p className="setting-note">
      {mode === 'team'
        ? 'Takımlar yarışır: bir oyuncu çizer, takım arkadaşları tahmin eder. Ne kadar erken bilirlerse o kadar çok puan!'
        : 'Klasik oyun: sırayla bir oyuncu çizer, diğer herkes tahmin eder.'}
      {(cfg.drawMode ?? 'auto') === 'auto' && ' (4 ve daha fazla oyuncuda Takım modu kendiliğinden seçilir.)'}
    </p>

    {mode === 'team' && <>
      <h3 className="team-subtitle">Takım Sayısı</h3>
      <div className="party-choices" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {([2, 3, 4] as const).map(n => <button key={n} className={'setting-option centered ' + (count === n ? 'selected' : '')}
          aria-pressed={count === n} onClick={() => setCount(n)}>{n} takım</button>)}
      </div>
      <div className="team-setup-head">
        <h3 className="team-subtitle">Takımlar</h3>
        <button className="btn btn-ghost btn-sm" disabled={s.players.length < 2}
          onClick={() => { sound.play('click'); c.setDrawTeams(shuffledTeams(s.players, s.settings)); setSelected(null); }}>
          <Shuffle size={15} /> Takımları Karıştır
        </button>
      </div>
      <div className="team-columns" style={{ gridTemplateColumns: 'repeat(' + (count > 2 ? 2 : count) + ', minmax(0, 1fr))' }}>
        {teams.map((members, t) => <div key={t} className={'team-column ' + (members.length < 2 ? 'short' : '')} style={teamStyle(t)}>
          <div className="team-column-title"><TeamBadge team={t} small /><small>{members.length} kişi</small></div>
          {members.length === 0 && <div className="team-empty">Henüz kimse yok</div>}
          {members.map(id => {
            const pl = findPlayer(s, id);
            if (!pl) return null;
            return <button key={id} className={'team-member ' + (selected === id ? 'selected' : '') + (!pl.online ? ' is-offline' : '')}
              aria-pressed={selected === id} onClick={() => setSelected(selected === id ? null : id)}>
              <Avatar player={pl} size="sm" /><span>{pl.name}</span>
            </button>;
          })}
          {members.length < 2 && <small className="team-warning">En az 2 oyuncu gerekli</small>}
        </div>)}
      </div>
      {selected && selectedPlayer ? <div className="team-move glass">
        <span><strong>{selectedPlayer.name}</strong> hangi takıma geçsin?</span>
        <div className="team-move-options">
          {teams.map((_, t) => <button key={t} className="team-move-btn" style={teamStyle(t)} disabled={t === selectedTeam}
            onClick={() => moveTo(selected, t)}>{teamDef(t).emoji} {teamDef(t).name}</button>)}
        </div>
      </div> : <p className="setting-note">Bir oyuncuya dokunup başka takıma taşıyabilirsin.</p>}
    </>}
  </div>;
}

export function TeamScoreboard({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const p = s.party!;
  const teams = p.teams ?? [];
  const ranked = rankedTeams(s);
  return <div className={'team-scoreboard ' + (compact ? 'compact' : '')}>
    {ranked.map(({ team, score, rank }) => <div key={team}
      className={'team-score ' + (p.activeTeam === team && p.stage !== 'result' ? 'active' : '')} style={teamStyle(team)}>
      <div className="team-score-head">
        <span className="team-rank">{rank}.</span>
        <strong>{teamDef(team).emoji} {teamDef(team).name}</strong>
        <b>{formatScore(score)}</b>
      </div>
      {!compact && <div className="team-score-members">
        {(teams[team] ?? []).map(id => {
          const pl = findPlayer(s, id);
          if (!pl) return null;
          return <span key={id} className={'team-chip ' + (id === p.drawerId ? 'drawing' : '') + (!pl.online ? ' is-offline' : '')}>
            {pl.avatar} {pl.name}{id === p.drawerId ? ' 🎨' : ''}
          </span>;
        })}
      </div>}
    </div>)}
  </div>;
}

/** Live "if guessed now" points, decreasing with time. */
export function TeamPointsMeter({ s, offset = 0 }: { s: GameState; offset?: number }) {
  const remaining = useRemaining(s, offset);
  const points = s.duration ? teamTurnPoints(s.duration - remaining, s.duration) : 100;
  const ratio = s.duration ? Math.max(0, Math.min(1, remaining / s.duration)) : 0;
  return <div className="team-points-meter" aria-label={'Şu an bilinirse ' + points + ' puan'}>
    <div className="team-points-label"><span>⏱️ Şu an bilinirse</span><strong>{points} <small>puan</small></strong></div>
    <div className="team-points-track"><div style={{ width: (ratio * 100) + '%' }} /></div>
  </div>;
}

export function TeamPodium({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const p = s.party!;
  const ranked = rankedTeams(s);
  const top = ranked.slice(0, 3);
  const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
  return <div className={'podium team-podium ' + (compact ? 'compact' : '')}>
    {order.map(i => {
      const { team, score, rank } = top[i];
      const d = teamDef(team);
      return <div className={'podium-item place-' + (i + 1) + ' team-podium-item'} style={teamStyle(team)} key={team}>
        {i === 0 && <div className="crown">👑</div>}
        <div className="team-podium-emoji">{d.emoji}</div>
        <strong className="podium-name">{d.name}</strong>
        <span className="podium-score">{formatScore(score)} <small>puan</small></span>
        <div className="team-podium-members">
          {(p.teams?.[team] ?? []).map(id => {
            const pl = findPlayer(s, id);
            return pl ? <span key={id}>{pl.avatar} {pl.name}</span> : null;
          })}
        </div>
        <div className="podium-block"><span>{rank}</span></div>
      </div>;
    })}
  </div>;
}

export function teamFinalTitle(s: GameState): string {
  const ranked = rankedTeams(s);
  if (!ranked.length) return 'Oyun tamamlandı!';
  const winners = ranked.filter(x => x.score === ranked[0].score);
  if (winners.length > 1) return 'Harika bir beraberlik! 🎉';
  return teamDef(winners[0].team).name + ' kazandı!';
}

export function TeamFinalRest({ s }: { s: GameState }) {
  const ranked = rankedTeams(s);
  if (ranked.length <= 3) return null;
  return <div className="team-final-rest">
    {ranked.slice(3).map(({ team, score, rank }) => <div key={team} style={teamStyle(team)}>
      <span>{rank}.</span><strong>{teamDef(team).emoji} {teamDef(team).name}</strong><b>{formatScore(score)} puan</b>
    </div>)}
  </div>;
}

export { TEAM_DEFS };
