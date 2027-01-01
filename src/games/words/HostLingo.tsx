import { ArrowRight, SkipForward } from 'lucide-react';
import type { HostController } from '../../lib/host';
import { formatScore } from '../../lib/utils';
import { Avatar, Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { EliminationBanner } from './Elimination';
import { ownLingoPoints } from './LingoBoard';
import { WordBar, WordTimer } from './HostWords';
import { LingoAlphabet, LingoBoard, turnMessage, useLingoBoardAnimation } from './LingoBoard';
import { LingoSpellingButton, useLingoAudioLifecycle } from './LingoReveal';
import { HostStealBanner, HostStealStatus, HostStealWrong, StealCelebration } from './LingoSteal';

export function HostLingo({ c, s }: { c: HostController; s: GameState }) {
  useLingoAudioLifecycle(s);
  const animation = useLingoBoardAnimation(s, 'host');
  const w = s.words!;
  const turn = w.turn;
  const e = w.elimination;
  const player = s.players.find(p => p.playerId === turn?.playerId);
  const progress = turn ? w.lingo[turn.playerId] : undefined;
  const finished = !!e && (!!e.championId || w.round >= w.total);
  const remaining = e ? s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId)).length : 0;

  if (w.stage === 'result') {
    const ids = turn?.order ?? s.participants;
    const summaryPlayers = ids.map(id => s.players.find(p => p.playerId === id)).filter((p): p is NonNullable<typeof p> => !!p);
    return <section className="wg-host wg-lingo lt-summary animate-in">
      {e && <EliminationBanner s={s} />}
      <div className="lt-summary-main glass">
        <div className="lt-summary-head">
          <span className="wg-kicker">{w.round}. ETAP / {w.total}</span>
          <h1>Etap Özeti</h1>
        </div>
        <div className="lt-summary-players">
          {summaryPlayers.map(p => {
            const r = w.lingo[p.playerId];
            return <article key={p.playerId} className={'lt-summary-player ' + (r?.status === 'solved' ? 'solved ' : '') + (e?.lastEliminatedId === p.playerId ? 'out' : '')}>
              <div className="lt-summary-person">
                <Avatar player={p} size="sm" />
                <div><strong>{p.name}</strong><small>{r?.status === 'solved' ? '🎉 ' + r.guesses.length + '. denemede bildi' : e?.lastEliminatedId === p.playerId ? 'Elendi · İzleyici' : 'Bu etapta bilemedi'}{r?.stealPoints ? ' · 🔔 Çalma +' + formatScore(r.stealPoints) : ''}</small></div>
              </div>
              <div className="lt-summary-word" aria-label={'Kelime: ' + (r?.answer ?? w.answer ?? '')}>
                {Array.from(r?.answer ?? w.answer ?? '').map((ch, i) => <span key={i} className={r?.status === 'solved' ? 'green' : ''}>{ch}</span>)}
              </div>
              <b>+{formatScore(r?.points ?? 0)}</b>
            </article>;
          })}
        </div>
      </div>
      <div className="wg-summary-bottom">
        <div className="glass wg-board"><h2>🏆 Puan durumu</h2><Leaderboard state={s} limit={8} /></div>
        <div className="wg-summary-next">
          <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
            {finished || (!e && w.round >= w.total) ? 'Final Podyumu' : e && remaining === 2 ? 'Final Etabına Geç' : 'Sonraki Etap'} <ArrowRight size={21} />
          </button>
          <p className="muted small-text">Birazdan otomatik olarak devam edecek.</p>
        </div>
      </div>
    </section>;
  }

  const order = turn?.order ?? [];
  const nextId = turn ? order.slice(turn.index + 1).find(id => s.players.some(p => p.playerId === id) && !e?.eliminatedIds.includes(id)) : undefined;
  const nextPlayer = s.players.find(p => p.playerId === nextId);
  const sorted = [...s.players].sort((a, b) => {
    const ao = e?.eliminatedIds.includes(a.playerId) ? 1 : 0;
    const bo = e?.eliminatedIds.includes(b.playerId) ? 1 : 0;
    return ao - bo || b.score - a.score || a.joinedAt - b.joinedAt;
  });

  return <section className={'wg-host wg-lingo lt-host' + (w.stage === 'steal' ? ' ls-host-stealing' : '')}>
    <StealCelebration s={s} />
    {w.stage === 'steal' && w.steal ? <HostStealBanner s={s} /> : <div className="lt-spotlight">
      <div className="lt-spotlight-person">
        <span className="wg-kicker">KELİME AVI · {e ? (remaining === 2 ? 'FİNAL ETABI' : 'ELEME MODU') : w.soloPractice ? 'TEK KİŞİLİK PRATİK' : 'KLASİK MOD'} · {w.round}. ETAP / {w.total}</span>
        <h1 data-testid="lingo-spotlight">🎤 Sıra: <span className="lt-spotlight-avatar">{player?.avatar}</span> <span>{player?.name ?? 'Oyuncu'}</span></h1>
      </div>
      <div className="lt-spotlight-time">
        <div><strong>{w.first}</strong><span>harfiyle başlayan<br />{(w.wordLength ?? 5) + ' harfli kelime'}</span></div>
        {w.stage === 'playing' && <WordTimer s={s} />}
      </div>
      {w.stage === 'playing' && <div className="lt-spotlight-bar"><WordBar s={s} /></div>}
    </div>}

    <div className="lt-layout">
      <div className="lt-stage">
        <LingoBoard s={s} animation={animation} size="tv" />
        <div className={'lt-turn-status ' + (w.stage === 'turn' ? (turn?.reason === 'solved' || w.steal?.winnerId ? 'success' : 'reveal') : '')} role="status" aria-live="polite">
          {w.stage === 'steal' && w.steal ? <HostStealStatus s={s} /> : w.stage === 'turn' ? <>
            {!w.steal?.winnerId && <HostStealWrong s={s} />}
            <strong>{turnMessage(s)}</strong>
            {turn?.reason !== 'solved' && !w.steal?.winnerId && w.answer && <div className="lt-answer">{Array.from(w.answer).map((ch, i) => <span key={i}>{ch}</span>)}</div>}
            <button className="btn btn-primary btn-sm" onClick={() => c.next()}>
              {nextPlayer ? 'Sıradaki Oyuncu' : 'Etap Özeti'} <ArrowRight size={17} />
            </button>
          </> : <span>
            {player && !player.online ? 'Oyuncunun yeniden bağlanması bekleniyor…' :
              turn?.draft && turn.draft.length > 1 ? '✍️ ' + (player?.name ?? '') + ' tahminini yazıyor…' :
              '🎙️ ' + (player?.name ?? 'Oyuncu') + ', kelimeyi söyle!'}
            <b>{Math.max(0, 5 - (progress?.guesses.length ?? 0))} hak</b>
          </span>}
        </div>
      </div>

      <aside className="lt-side glass">
        <div className="lt-side-head"><h2>🏆 Yarışmacılar</h2><span>{turn ? turn.index + 1 : 0} / {order.length}</span></div>
        <div className="lt-scores">
          {sorted.map(p => {
            const r = w.lingo[p.playerId];
            const out = !!e?.eliminatedIds.includes(p.playerId);
            const current = p.playerId === turn?.playerId;
            const steal = w.stage === 'steal' ? w.steal : undefined;
            const status = out ? '👀 İzleyici'
              : steal ? (current ? 'Sırası tamamlandı'
                : steal.playerId === p.playerId ? '🎙️ Cevaplıyor'
                : steal.attempts.some(a => a.playerId === p.playerId) ? 'Çalma hakkını kullandı'
                : steal.eligible.includes(p.playerId) ? '🔔 Çalabilir'
                : 'İzliyor')
              : current ? (w.stage === 'turn' ? (r?.status === 'solved' ? '🎉 Bildi +' + formatScore(ownLingoPoints(r)) : 'Sırası tamamlandı') : '🎤 Sırada')
              : r?.status === 'solved' ? '🎉 Bildi +' + formatScore(ownLingoPoints(r))
              : r?.status === 'exhausted' ? 'Tamamladı'
              : order.includes(p.playerId) ? (p.online ? 'Sırasını bekliyor' : 'Bağlantı yok') : 'Sonraki etapta katılacak';
            return <div key={p.playerId} className={'lt-score ' + (current ? 'current ' : '') + (out ? 'out' : '')}>
              <Avatar player={p} size="sm" />
              <div><strong>{p.name}</strong><small>{status}</small></div>
              <b>{formatScore(p.score)}</b>
            </div>;
          })}
        </div>
        {e && <p className="lt-rule">Etap sonunda en düşük puanlı yarışmacı elenir.</p>}
        <div className="lt-host-controls">
          {(w.stage === 'playing' || w.stage === 'steal') && <button className="btn btn-ghost btn-sm full" onClick={() => c.partyAction('skip')}>
            {w.stage === 'steal' ? 'Çalmayı bitir, kelimeyi aç' : 'Bu oyuncuyu geç'} <SkipForward size={16} />
          </button>}
          <LingoSpellingButton />
        </div>
      </aside>

      <LingoAlphabet s={s} animation={animation} />
    </div>
  </section>;
}
