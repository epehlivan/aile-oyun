import { formatScore } from '../../lib/utils';
import type { PlayerController } from '../../lib/player';
import { Avatar } from '../../components/ui';
import type { GameState } from '../types';
import { PlayerLingo } from './PlayerLingo';

export function EliminationBanner({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const e = s.words?.elimination;
  if (!e || !e.lastEliminatedId) return null;
  const p = s.players.find(x => x.playerId === e.lastEliminatedId);
  const champion = s.players.find(x => x.playerId === e.championId);
  return <div className={'lg-elim-banner ' + (compact ? 'compact' : '')} role="status" aria-live="polite">
    <div className="lg-elim-door" aria-hidden="true">🚪</div>
    <div className="lg-elim-copy">
      <span className="lg-elim-kicker">KELİME AVI · {s.words!.round}. ETAP SONU</span>
      <h2>Bu turda elenen: <span className="lg-elim-person">{p ? <><span aria-hidden="true">{p.avatar}</span> {p.name}</> : 'Bir yarışmacı'}</span> — Harika yarıştın! 👏</h2>
      <p>{e.tieBreak ? 'Puan eşitliği; bulunan kelime sayısı, süre ve denemelere göre sonuçlandı. ' : ''}Şimdi izleyici olarak yarışmaya devam edebilirsin.</p>
      {champion && <div className="lg-elim-champion">🏆 Kelime Avı şampiyonu: {champion.avatar} {champion.name}!</div>}
    </div>
  </div>;
}

export function EliminationRoster({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const e = s.words?.elimination;
  if (!e) return null;
  const active = s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  const out = [...e.eliminationOrder].reverse()
    .map(id => s.players.find(p => p.playerId === id))
    .filter((p): p is NonNullable<typeof p> => !!p);
  return <div className={'lg-roster ' + (compact ? 'compact' : '')}>
    <div className="lg-roster-group active">
      <h3>{e.championId ? '🏆 Şampiyon' : '✅ Yarışmaya devam edenler'} <span>{active.length}</span></h3>
      <div className="lg-roster-list">
        {active.map(p => <div className="lg-roster-player" key={p.playerId} data-player={p.playerId}>
          <Avatar player={p} size="sm" /><strong>{p.name}</strong><b>{formatScore(p.score)}</b>
        </div>)}
      </div>
    </div>
    <div className="lg-roster-group out">
      <h3>👀 İzleyiciler <span>{out.length}</span></h3>
      <div className="lg-roster-list">
        {out.length ? out.map(p => <div className="lg-roster-player" key={p.playerId} data-player={p.playerId}>
          <Avatar player={p} size="sm" /><strong>{p.name}</strong><small>Elendi</small>
        </div>) : <p className="muted small-text">Henüz elenen yok.</p>}
      </div>
    </div>
  </div>;
}

export function LingoSpectator({ c, s }: { c: PlayerController; s: GameState }) {
  return <PlayerLingo c={c} s={s} spectator />;
}
