import { useRef, useState } from 'react';
import type { PlayerController } from '../../lib/player';
import { formatScore } from '../../lib/utils';
import { Avatar, Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { WordBar, WordTimer } from './HostWords';
import { LingoReveal } from './LingoReveal';
import { markLabels } from './labels';

export function EliminationBanner({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const e = s.words?.elimination;
  if (!e || !e.lastEliminatedId) return null;
  const p = s.players.find(x => x.playerId === e.lastEliminatedId);
  const champion = s.players.find(x => x.playerId === e.championId);
  return <div className={'lg-elim-banner ' + (compact ? 'compact' : '')} role="status" aria-live="polite">
    <div className="lg-elim-door" aria-hidden="true">🚪</div>
    <div className="lg-elim-copy">
      <span className="lg-elim-kicker">LINGO TÜRKİYE · {s.words!.round}. ETAP SONU</span>
      <h2>Bu turda elenen: <span className="lg-elim-person">{p ? <><span aria-hidden="true">{p.avatar}</span> {p.name}</> : 'Bir yarışmacı'}</span> — Harika yarıştın! 👏</h2>
      <p>{e.tieBreak ? 'Puan eşitliği; bulunan kelime sayısı, süre ve denemelere göre sonuçlandı. ' : ''}Şimdi izleyici olarak yarışmaya devam edebilirsin.</p>
      {champion && <div className="lg-elim-champion">🏆 Lingo şampiyonu: {champion.avatar} {champion.name}!</div>}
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
  const w = s.words!;
  const e = w.elimination!;
  const id = c.session.player.playerId;
  const eliminated = e.eliminatedIds.includes(id);
  const last = useRef(0);
  const [sent, setSent] = useState('');
  const active = s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId));
  const champion = s.players.find(p => p.playerId === e.championId);

  const react = (emoji: string) => {
    const now = Date.now();
    if (now - last.current < 700) return;
    last.current = now;
    c.react(emoji);
    setSent(emoji);
  };

  return <section className="wg-player wg-lingo lg-spectator animate-in">
    <div className="lg-spectator-head glass">
      <span className="wg-kicker">👀 İZLEYİCİ MODU</span>
      <h1>{eliminated ? 'Harika yarıştın! 👏' : 'Yarışmayı birlikte izleyelim!'}</h1>
      <p>{eliminated
        ? 'Bu oyunda elendin. Kalan yarışmacıları izleyebilir, onlara emoji gönderebilirsin.'
        : 'Bu eleme yarışı başladı. Şimdilik izleyebilir, sonraki oyunda yarışmacı olarak katılabilirsin.'}</p>
    </div>

    <div className="lg-spectator-reactions glass">
      <strong>Yarışmacılara tepki gönder</strong>
      <div>
        {['👏', '🔥', '😂', '❤️'].map(emoji =>
          <button type="button" key={emoji} onClick={() => react(emoji)} aria-label={'Tepki gönder ' + emoji}>{emoji}</button>)}
      </div>
      <small aria-live="polite">{sent ? sent + ' büyük ekrana gönderildi!' : 'Emojilerin büyük ekranda görünür.'}</small>
    </div>

    <div className="glass lg-spectator-live">
      <div className="lg-spectator-title">
        <div><span className="wg-kicker">CANLI YARIŞ</span><strong>{w.round}. etap / {w.total}</strong></div>
        {w.stage === 'playing' && <WordTimer s={s} offset={c.offset} compact />}
      </div>
      {w.stage === 'playing' ? <>
        <WordBar s={s} offset={c.offset} />
        <div className="lg-spectator-word" aria-label={'İlk harf ' + w.first}>
          {Array.from({ length: 5 }, (_, i) => <span key={i} className={'lg-tile ' + (i === 0 ? 'given' : 'unknown')}>{i === 0 ? w.first : ''}</span>)}
        </div>
      </> : <>
        <p className="muted lg-center">Gizli kelime</p>
        <LingoReveal s={s} small />
        {e.lastEliminatedId && <p className="lg-center lg-spectator-news">
          🚪 {s.players.find(p => p.playerId === e.lastEliminatedId)?.name ?? 'Bir yarışmacı'} bu etapta elendi.
        </p>}
        {champion && <p className="lg-center lg-spectator-news">🏆 Şampiyon: {champion.avatar} {champion.name}!</p>}
      </>}

      <div className="lg-spectator-players">
        {active.map(p => {
          const r = w.lingo[p.playerId];
          return <article className="lg-spectator-player" key={p.playerId}>
            <div className="lg-player-head">
              <Avatar player={p} size="sm" />
              <div><strong>{p.name}</strong><small>
                {r?.status === 'solved' ? '🎉 ' + r.guesses.length + '. denemede bildi!'
                  : r?.status === 'exhausted' ? 'Deneme hakkı bitti'
                  : w.stage === 'result' ? 'Bu etapta bilemedi'
                  : (r?.guesses.length ?? 0) + ' / 5 tahmin'}
              </small></div>
              <b>{formatScore(p.score)}</b>
            </div>
            {!!r?.guesses.length && <div className="lg-spectator-guesses">
              {r.guesses.map((g, row) => <div className="lg-mini-row" key={row}>
                {g.marks.map((m, col) => <span key={col} className={'lg-mini-tile ' + m} aria-label={markLabels[m]} />)}
              </div>)}
            </div>}
          </article>;
        })}
      </div>
    </div>
    <div className="glass wg-board"><h3>🏆 Puan durumu</h3><Leaderboard state={s} me={id} /></div>
  </section>;
}
