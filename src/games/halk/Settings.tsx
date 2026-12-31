import { useState, type CSSProperties } from 'react';
import { Play, Shuffle } from 'lucide-react';
import { useGameDataReady } from '../../components/PoolStatus';
import type { HostController } from '../../lib/host';
import { sound } from '../../lib/sound';
import type { GameState } from '../types';
import { teamDef, teamOf } from '../party/teams';
import { halkLobbyTeams, halkSettings, halkShuffledTeams, halkStartProblem, roundMultiplier } from './teams';
import type { HalkSettings } from './types';

function teamStyle(team: number): CSSProperties {
  const d = teamDef(team);
  return { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
}

export function HalkLobbySettings({ c, s }: { c: HostController; s: GameState }) {
  const cfg = halkSettings(s.settings);
  const onlinePlayers = s.players.filter(p => p.online);
  const teams = halkLobbyTeams(s.players, s.settings);
  const problem = onlinePlayers.length ? halkStartProblem(onlinePlayers, s.settings) : null;
  const dataReady = useGameDataReady(s.gameId);
  const [selected, setSelected] = useState<string | null>(null);
  const set = (v: Partial<HalkSettings>) => { sound.play('click'); c.updateSettings({ halk: { ...cfg, ...v } }); };
  const setCount = (teamCount: 2 | 3 | 4) => { set({ teamCount, teams: undefined }); setSelected(null); };
  const moveTo = (playerId: string, team: number) => {
    const current: Record<string, number> = {};
    teams.forEach((m, i) => m.forEach(id => { current[id] = i; }));
    current[playerId] = team;
    sound.play('click');
    c.setHalkTeams(current);
    setSelected(null);
  };
  const selectedTeam = selected ? teamOf(teams, selected) : null;
  const selectedPlayer = selected ? s.players.find(p => p.playerId === selected) : undefined;
  const mults = [1, 2, 3].map((_, i) => roundMultiplier(cfg.rounds - 2 + i, cfg.rounds, cfg.multiplier));

  return <>
    <div className="setting-group">
      <h3>Tur Sayısı</h3>
      <div className="party-choices" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {([3, 5, 7] as const).map(n => <button key={n} className={'setting-option centered ' + (cfg.rounds === n ? 'selected' : '')}
          aria-pressed={cfg.rounds === n} onClick={() => set({ rounds: n })}>{n} tur</button>)}
      </div>
    </div>
    <div className="setting-group">
      <h3>Son Tur Çarpanı</h3>
      <div className="party-choices" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button className={'setting-option centered ' + (cfg.multiplier ? 'selected' : '')} aria-pressed={cfg.multiplier} onClick={() => set({ multiplier: true })}><span>✖️</span>Açık</button>
        <button className={'setting-option centered ' + (!cfg.multiplier ? 'selected' : '')} aria-pressed={!cfg.multiplier} onClick={() => set({ multiplier: false })}><span>1️⃣</span>Kapalı</button>
      </div>
      <p className="setting-note">{cfg.multiplier
        ? 'Sondan bir önceki tur ×' + mults[1] + ', son tur ×' + mults[2] + ' puan değerinde.'
        : 'Her tur aynı puan değerinde.'}</p>
    </div>

    <div className="setting-group team-setup">
      <h3>Takım Sayısı</h3>
      <div className="party-choices" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {([2, 3, 4] as const).map(n => <button key={n} className={'setting-option centered ' + (cfg.teamCount === n ? 'selected' : '')}
          aria-pressed={cfg.teamCount === n} onClick={() => setCount(n)}>{n} takım</button>)}
      </div>
      <div className="team-setup-head">
        <h3 className="team-subtitle">Takımlar</h3>
        <button className="btn btn-ghost btn-sm" disabled={s.players.length < 2}
          onClick={() => { sound.play('click'); c.setHalkTeams(halkShuffledTeams(s.players, s.settings)); setSelected(null); }}>
          <Shuffle size={15} /> Takımları Karıştır
        </button>
      </div>
      <div className="team-columns" style={{ gridTemplateColumns: 'repeat(' + (cfg.teamCount > 2 ? 2 : cfg.teamCount) + ', minmax(0, 1fr))' }}>
        {teams.map((m, t) => <div key={t} className={'team-column ' + (!m.length ? 'short' : '')} style={teamStyle(t)}>
          <div className="team-column-title"><span className="team-badge small" style={teamStyle(t)}>{teamDef(t).emoji} {teamDef(t).name}</span><small>{m.length} kişi</small></div>
          {!m.length && <div className="team-empty">Henüz kimse yok</div>}
          {m.map(id => {
            const pl = s.players.find(p => p.playerId === id);
            if (!pl) return null;
            return <button key={id} className={'team-member ' + (selected === id ? 'selected' : '') + (!pl.online ? ' is-offline' : '')}
              aria-pressed={selected === id} onClick={() => setSelected(selected === id ? null : id)}>
              <span className="avatar avatar-sm">{pl.avatar}</span><span>{pl.name}</span>
            </button>;
          })}
          {!m.length && <small className="team-warning">En az 1 oyuncu gerekli</small>}
        </div>)}
      </div>
      {selected && selectedPlayer ? <div className="team-move glass">
        <span><strong>{selectedPlayer.name}</strong> hangi takıma geçsin?</span>
        <div className="team-move-options">
          {teams.map((_, t) => <button key={t} className="team-move-btn" style={teamStyle(t)} disabled={t === selectedTeam}
            onClick={() => moveTo(selected, t)}>{teamDef(t).emoji} {teamDef(t).name}</button>)}
        </div>
      </div> : <p className="setting-note">Bir oyuncuya dokunup başka takıma taşıyabilirsin. Her takımda en az 1 oyuncu olmalı.</p>}
      {problem && <p className="setting-note halk-problem" role="alert">{problem}</p>}
    </div>

    <button className="btn btn-primary btn-lg full start-btn"
      disabled={onlinePlayers.length < 2 || !!problem || c.status !== 'connected' || !dataReady}
      onClick={() => { sound.unlock(); c.start(); }}>
      <Play size={21} fill="currentColor" /> Oyunu Başlat
    </button>
    <p className="start-hint">{onlinePlayers.length < 2 ? 'Başlamak için en az 2 oyuncu gerekli.' : problem ?? 'Takımlar hazır olduğunda başlatabilirsin.'}</p>
  </>;
}

export function HalkPlayerSettings({ s }: { s: GameState }) {
  const cfg = halkSettings(s.settings);
  const teams = halkLobbyTeams(s.players, s.settings);
  return <>
    <div><span>Tur sayısı</span><strong>{cfg.rounds} tur</strong></div>
    <div><span>Takımlar</span><strong>{cfg.teamCount} takım</strong></div>
    <div><span>Son tur çarpanı</span><strong>{cfg.multiplier ? '×2 / ×3' : 'Kapalı'}</strong></div>
    {teams.map((m, t) => m.length ? <div key={t}><span>{teamDef(t).emoji} {teamDef(t).name}</span><strong>{m.map(id => s.players.find(p => p.playerId === id)?.name).filter(Boolean).join(', ')}</strong></div> : null)}
  </>;
}

export function halkLobbyPill(s: GameState): string {
  return halkSettings(s.settings).rounds + ' tur · takımlar yarışır';
}
