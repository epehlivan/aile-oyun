import { ArrowRight, Check, Flag, RotateCcw, Trophy, Vote } from 'lucide-react';
import type { HostController } from '../../lib/host';
import type { GameState } from '../types';
import { Avatar, Leaderboard } from '../../components/ui';
import { formatScore } from '../../lib/utils';
import { partySettings } from './common';
import {
  Countdown, DrawingCanvas, EmojiDisplay, GuessFeed, PartyTimer,
  PlayerName, SolvedList, WordMask, findPlayer,
} from './Shared';
import { teamDef } from './teams';
import { TeamPointsMeter, TeamScoreboard } from './TeamViews';
import type { CSSProperties } from 'react';

export function HostParty({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party;
  if (!p) return null;

  if (s.phase === 'scoreboard') {
    return <section className="scoreboard-screen animate-in">
      <div className="screen-heading">
        <span className="kicker">BULMACA {p.round} / {p.totalRounds} TAMAMLANDI</span>
        <h1>🏆 Puan durumu</h1>
        <p>Yarış kızışıyor! Bakalım zirvede kim var?</p>
      </div>
      <div className="scoreboard-wrap glass"><Leaderboard state={s} /></div>
      <div className="screen-actions">
        <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
          {s.index + 1 >= s.total ? 'Podyuma geç' : 'Sonraki Bulmaca'} <ArrowRight size={22} />
        </button>
      </div>
    </section>;
  }

  if (p.stage === 'result') return <HostResult c={c} s={s} />;
  if (p.kind === 'draw') return <HostDraw c={c} s={s} />;
  if (p.kind === 'emoji') return <HostEmoji c={c} s={s} />;
  return <HostSpy c={c} s={s} />;
}

function HostDraw({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  const drawer = findPlayer(s, p.drawerId);
  const team = p.teamMode && p.activeTeam != null ? p.activeTeam : null;
  if (p.stage === 'choose') {
    return <section className="party-spotlight-screen animate-in" key={s.roundId}>
      <span className="kicker">🎨 ÇİZ VE TAHMİN ET · TUR {p.round} / {p.totalRounds}</span>
      {team !== null && <div className="team-banner" style={{ '--team': teamDef(team).color, '--team-soft': teamDef(team).soft } as CSSProperties}>
        <span>Sıra</span><strong>{teamDef(team).emoji} {teamDef(team).name}</strong><span>takımında!</span>
      </div>}
      <div className="spotlight-card glass pink">
        {drawer && <div className="spotlight-avatar"><Avatar player={drawer} size="xl" /></div>}
        <h1>🎨 {drawer?.avatar} {drawer?.name} kelime seçiyor...</h1>
        <p>Fırçalar hazırlansın, birazdan çizim başlıyor!</p>
      </div>
      <PartyTimer s={s} />
    </section>;
  }

  if (p.teamMode) return <HostTeamDraw c={c} s={s} />;
  const guessers = s.participants.filter(id => id !== p.drawerId);
  return <section className="draw-host animate-in" key={s.roundId}>
    <div className="draw-host-top">
      <div className="drawer-chip glass">
        {drawer && <Avatar player={drawer} size="sm" />}
        <div><small>Tur {p.round} / {p.totalRounds} · Çizim {p.turn} / {p.totalTurns}</small><strong>{drawer?.name} çiziyor</strong></div>
      </div>
      <div className="draw-word">
        <WordMask mask={p.mask} />
        <small>{p.category} · {p.mask.filter(ch => /[\p{L}\p{N}]/u.test(ch)).length} harf</small>
      </div>
      <span className="pill strong">{Object.keys(p.solved).length} / {guessers.length} bildi</span>
    </div>
    <PartyTimer s={s} compact />
    <div className="draw-layout">
      <div className="tv-board"><DrawingCanvas strokes={p.strokes} /></div>
      <aside className="draw-side">
        <div className="glass side-panel">
          <h3>💬 Tahminler</h3>
          <GuessFeed s={s} />
        </div>
        <div className="glass side-panel">
          <h3>👥 Oyuncular</h3>
          <SolvedList s={s} />
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('skip')}>
          {guessers.length === 0 ? 'Çizimi bitir' : 'Turu bitir'} <ArrowRight size={16} />
        </button>
      </aside>
    </div>
  </section>;
}


function HostTeamDraw({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  const drawer = findPlayer(s, p.drawerId);
  const team = p.activeTeam ?? 0;
  const d = teamDef(team);
  const style = { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
  const guessers = (p.teams?.[team] ?? []).filter(id => id !== p.drawerId);
  return <section className="draw-host team-draw-host animate-in" key={s.roundId} style={style}>
    <div className="team-banner big">
      <span>Sıra</span><strong>{d.emoji} {d.name}</strong><span>takımında!</span>
      <small>Tur {p.round} / {p.totalRounds} · Çizim {p.turn} / {p.totalTurns}</small>
    </div>
    <div className="draw-host-top">
      <div className="drawer-chip glass">
        {drawer && <Avatar player={drawer} size="sm" />}
        <div><small>🎨 Çizen</small><strong>{drawer?.name ?? 'Oyuncu'}</strong></div>
      </div>
      <div className="draw-word">
        <WordMask mask={p.mask} />
        <small>{p.category} · {p.mask.filter(ch => /[\p{L}\p{N}]/u.test(ch)).length} harf</small>
      </div>
      <span className="pill strong team-guessers-pill">🎯 {guessers.map(id => findPlayer(s, id)?.name).filter(Boolean).join(', ')} tahmin ediyor</span>
    </div>
    <div className="team-timer-row">
      <PartyTimer s={s} compact />
      <TeamPointsMeter s={s} />
    </div>
    <div className="draw-layout team-draw-layout">
      <div className="tv-board team-board"><DrawingCanvas strokes={p.strokes} /></div>
      <aside className="draw-side">
        <div className="glass side-panel">
          <h3>🏆 Takım puanları</h3>
          <TeamScoreboard s={s} />
        </div>
        <div className="glass side-panel">
          <h3>💬 Takım tahminleri</h3>
          <GuessFeed s={s} compact />
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('skip')}>
          Turu bitir <ArrowRight size={16} />
        </button>
      </aside>
    </div>
  </section>;
}

function HostEmoji({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  if (p.stage === 'prepare') {
    return <section className="prepare-screen animate-in" key={s.roundId}>
      <span className="kicker">🧩 HAZIR MISINIZ?</span>
      <h1>Bulmaca {p.round} <span>/ {p.totalRounds}</span></h1>
      <div className="question-pills"><span className="pill">{p.category}</span></div>
      <Countdown s={s} />
      <p className="muted">Emojilerin anlattığı kelimeyi bul!</p>
    </section>;
  }
  return <section className="emoji-host animate-in" key={s.roundId}>
    <div className="question-top">
      <div className="question-pills">
        <span className="pill strong">Bulmaca {p.round} / {p.totalRounds}</span>
        <span className="pill">{p.category}</span>
      </div>
      <span className="pill">🎯 {Object.keys(p.solved).length}/{s.participants.length} bildi</span>
    </div>
    <div className="emoji-stage glass">
      <EmojiDisplay emojis={p.emojis} />
      <WordMask mask={p.mask} />
      <div className={'emoji-hint ' + (p.hint ? 'visible' : '')}>
        {p.hint ? <>💡 <strong>İpucu:</strong> {p.hint}</> : '⏳ Sürenin yarısında bir ipucu açılacak.'}
      </div>
    </div>
    <PartyTimer s={s} />
    <div className="emoji-bottom">
      <div className="glass side-panel"><h3>👥 Oyuncular</h3><SolvedList s={s} /></div>
      <div className="glass side-panel"><h3>💬 Tahminler</h3><GuessFeed s={s} compact /></div>
    </div>
    <div className="party-end-action">
      <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('skip')}>Cevabı göster <ArrowRight size={16} /></button>
    </div>
  </section>;
}

function HostSpy({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  const cfg = partySettings(s.settings);

  if (p.stage === 'roles') {
    return <section className="party-spotlight-screen animate-in" key={s.roundId + p.stage}>
      <span className="kicker">🕵️ AJAN KİM? · {p.round}. TUR</span>
      <div className="spy-hero-icon">🤫</div>
      <h1 className="party-title">Kartlarınıza gizlice bakın!</h1>
      <p className="party-subtitle">Telefonunuzu kimseye göstermeyin. Aranızda <strong>{p.spyCount} ajan</strong> var.</p>
      <span className="pill">{p.category}</span>
      <div className="spy-player-grid">
        {s.participants.map(id => {
          const pl = findPlayer(s, id);
          if (!pl) return null;
          const ready = p.ready.includes(id);
          return <div key={id} className={'spy-player glass ' + (ready ? 'done' : '')}>
            <Avatar player={pl} size="lg" />
            <strong>{pl.name}</strong>
            <small>{ready ? '✓ Hazır' : 'Kartına bakıyor…'}</small>
          </div>;
        })}
      </div>
      <div className="screen-actions">
        <button className="btn btn-primary btn-lg" onClick={() => c.partyAction('clues')}>İpuçlarına Geç <ArrowRight size={22} /></button>
      </div>
    </section>;
  }

  if (p.stage === 'clues') {
    const id = p.order[p.clueIndex % p.order.length];
    const pl = findPlayer(s, id);
    const round = Math.floor(p.clueIndex / p.order.length) + 1;
    return <section className="spy-clues-host animate-in">
      <div className="question-top">
        <div className="question-pills">
          <span className="pill strong">İpucu turu {round} / {cfg.clueRounds}</span>
          <span className="pill">{p.category}</span>
        </div>
        <span className="pill">🕵️ {p.spyCount} ajan aramızda</span>
      </div>
      <div className="spy-clue-layout">
        <div className="spotlight-card glass orange" key={p.clueIndex}>
          <span className="kicker">SÖZ SIRASI</span>
          {pl && <div className="spotlight-avatar"><Avatar player={pl} size="xl" /></div>}
          <h1>{pl?.name ?? 'Oyuncu'}</h1>
          <p>Gizli kelimeyi ele vermeden <strong>tek kelimelik</strong> bir ipucu söyle!</p>
          <div className="spotlight-actions">
            <button className="btn btn-primary btn-lg" onClick={() => c.partyAction('nextClue')}>
              {p.clueIndex + 1 >= p.order.length * cfg.clueRounds ? 'Oylamaya Geç' : 'Sıradaki Oyuncu'} <ArrowRight size={22} />
            </button>
          </div>
        </div>
        <aside className="glass side-panel clue-history">
          <h3>🗣️ Verilen ipuçları</h3>
          <ClueList s={s} />
          <button className="btn btn-ghost full" onClick={() => c.partyAction('vote')}><Vote size={18} /> Oylamayı başlat</button>
        </aside>
      </div>
      <div className="clue-order">
        {p.order.map((pid, i) => {
          const player = findPlayer(s, pid);
          if (!player) return null;
          return <div key={pid} className={'order-player ' + (i === p.clueIndex % p.order.length ? 'current' : '')}>
            <Avatar player={player} size="sm" /><span>{player.name}</span>
          </div>;
        })}
      </div>
    </section>;
  }

  if (p.stage === 'voting') {
    return <section className="party-spotlight-screen animate-in">
      <span className="kicker">🗳️ OYLAMA ZAMANI</span>
      <h1 className="party-title">Ajan sence kim?</h1>
      <p className="party-subtitle">Telefonunuzdan şüphelendiğiniz oyuncuya oy verin.</p>
      <div className="vote-counter"><strong>{p.voted.length}</strong><span>/ {s.participants.length} oy verdi</span></div>
      <PartyTimer s={s} />
      <div className="spy-player-grid">
        {s.participants.map(id => {
          const pl = findPlayer(s, id);
          if (!pl) return null;
          const voted = p.voted.includes(id);
          return <div key={id} className={'spy-player glass ' + (voted ? 'done' : '')}>
            <Avatar player={pl} size="lg" /><strong>{pl.name}</strong>
            <small>{voted ? <><Check size={13} /> Oy verdi</> : 'Düşünüyor…'}</small>
          </div>;
        })}
      </div>
      <div className="screen-actions"><button className="btn btn-ghost" onClick={() => c.partyAction('skip')}>Oylamayı bitir</button></div>
    </section>;
  }

  const r = p.spyResult;
  if (!r) return null;
  return <section className="party-spotlight-screen animate-in">
    <span className="kicker">🎭 GERÇEKLER ORTAYA ÇIKIYOR</span>
    <h1 className="party-title">{r.spies.length > 1 ? 'Ajanlar…' : 'Ajan…'}</h1>
    <div className="spy-reveal-row">
      {r.spies.map(id => {
        const pl = findPlayer(s, id);
        return <div className="spy-revealed" key={id}>
          <span className="spy-mask">🕵️</span>
          {pl && <Avatar player={pl} size="xl" />}
          <strong>{pl?.name ?? 'Oyuncu'}</strong>
          <small>{r.caught.includes(id) ? 'Yakalandı!' : 'Yakalanmadan kaçtı!'}</small>
        </div>;
      })}
    </div>
    <VoteBreakdown s={s} />
    {p.stage === 'lastChance' && <div className="last-chance glass">
      <h2>⏳ Ajanın son şansı!</h2>
      <p>{r.caught.map(id => findPlayer(s, id)?.name).filter(Boolean).join(', ')} gizli kelimeyi tahmin ederse 600 puan kazanacak.</p>
      <PartyTimer s={s} compact />
      <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('skip')}>Son şansı bitir</button>
    </div>}
  </section>;
}

export function ClueList({ s }: { s: GameState }) {
  const p = s.party!;
  if (!p.clues.length) return <div className="feed-empty">Henüz ipucu verilmedi.</div>;
  return <div className="clue-list">
    {p.clues.map((cl, i) => {
      const pl = findPlayer(s, cl.playerId);
      return <div className="clue-item" key={i}>
        {pl && <Avatar player={pl} size="sm" />}
        <strong>{pl?.name ?? 'Oyuncu'}</strong>
        <span>{cl.text || '🎙️ Sesli ipucu'}</span>
      </div>;
    })}
  </div>;
}

export function VoteBreakdown({ s }: { s: GameState }) {
  const p = s.party!;
  const r = p.spyResult;
  if (!r) return null;
  return <div className="vote-breakdown">
    {s.participants.map(id => {
      const pl = findPlayer(s, id);
      if (!pl) return null;
      const voters = Object.entries(r.votes).filter(([, target]) => target === id).map(([voter]) => voter);
      return <div className={'vote-card glass ' + (r.spies.includes(id) ? 'is-spy' : '')} key={id}>
        <Avatar player={pl} size="sm" />
        <div><strong>{pl.name}</strong>
          <small>{voters.length ? voters.map(v => findPlayer(s, v)?.name ?? 'Oyuncu').join(', ') : 'Oy almadı'}</small>
        </div>
        <b>{voters.length}</b>
      </div>;
    })}
  </div>;
}

function HostResult({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  if (p.kind === 'draw' && p.teamMode) return <HostTeamResult c={c} s={s} />;
  const last = p.kind !== 'spy' && s.index + 1 >= p.totalTurns;
  return <section className="party-result-host animate-in">
    <div className="screen-heading">
      <span className="kicker">{p.kind === 'spy' ? '🕵️ TUR SONUCU' : '🎉 TUR ÖZETİ'}</span>
      <h1>{p.kind === 'spy' ? p.spyResult?.outcome : p.kind === 'draw' ? 'Çizilen kelime…' : 'Doğru cevap…'}</h1>
    </div>
    <div className={'party-result-layout ' + (p.kind === 'draw' ? 'with-drawing' : '')}>
      {p.kind === 'draw' && <div className="tv-board result-board"><DrawingCanvas strokes={p.strokes} /></div>}
      <div className="party-result-main">
        <div className="answer-reveal glass">
          {p.kind === 'emoji' && <EmojiDisplay emojis={p.emojis} compact />}
          <small>{p.kind === 'spy' ? 'Gizli kelime' : p.category}</small>
          <strong>{p.answer}</strong>
          {p.kind === 'emoji' && <p>💡 {p.hint}</p>}
        </div>
        {p.kind === 'spy' && p.spyResult && <SpyFinalSummary s={s} />}
        <div className="round-gains">
          {s.players.filter(x => s.participants.includes(x.playerId)).map(x => <div className={'round-gain glass ' + ((p.gains[x.playerId] ?? 0) > 0 ? 'won' : '')} key={x.playerId}>
            <Avatar player={x} size="sm" />
            <div><strong>{x.name}</strong><small>{p.kind === 'draw' && x.playerId === p.drawerId ? '🎨 Çizen oyuncu' : 'Toplam ' + formatScore(x.score) + ' puan'}</small></div>
            <b>+{formatScore(p.gains[x.playerId] ?? 0)}</b>
          </div>)}
        </div>
      </div>
    </div>
    {p.kind === 'spy' && <>
      <VoteBreakdown s={s} />
      <div className="scoreboard-wrap glass spy-scoreboard"><Leaderboard state={s} /></div>
    </>}
    <div className="screen-actions">
      {p.kind === 'spy' ? <>
        <button className="btn btn-primary btn-lg" onClick={() => c.next()}><RotateCcw size={21} /> Yeni Tur</button>
        <button className="btn btn-ghost btn-lg" onClick={() => c.partyAction('finish')}><Trophy size={21} /> Podyuma Geç</button>
      </> : <>
        <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
          {p.kind === 'emoji' ? 'Puan tablosu' : last ? 'Podyuma geç' : 'Sıradaki Çizer'} <ArrowRight size={22} />
        </button>
        {p.kind === 'draw' && !last && <span className="muted small-text"><Flag size={14} /> Tur otomatik olarak devam edecek.</span>}
      </>}
    </div>
  </section>;
}

export function SpyFinalSummary({ s }: { s: GameState }) {
  const r = s.party?.spyResult;
  if (!r || !r.caught.length) return null;
  return <div className="spy-final-summary">
    {r.caught.map(id => <div key={id}>
      🕵️ <strong><PlayerName s={s} id={id} /></strong> son şansında:{' '}
      {r.finalGuesses[id] ? <><b>{r.finalGuesses[id]}</b> {r.finalGuesses[id] === r.word ? '✓' : '✗'}</> : 'tahmin yapmadı'}
    </div>)}
  </div>;
}


function HostTeamResult({ c, s }: { c: HostController; s: GameState }) {
  const p = s.party!;
  const r = p.teamResult;
  const team = r?.team ?? p.activeTeam ?? 0;
  const d = teamDef(team);
  const style = { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
  const last = s.index + 1 >= p.totalTurns;
  const guesser = findPlayer(s, r?.guesserId);
  const drawer = findPlayer(s, r?.drawerId ?? p.drawerId);
  const solved = !!r?.guesserId;
  return <section className="party-result-host team-result-host animate-in" style={style}>
    <div className="screen-heading">
      <span className="kicker">🎉 TUR ÖZETİ · ÇİZİM {p.turn} / {p.totalTurns}</span>
      <h1>{r?.skipped ? 'Çizen oyuncunun bağlantısı koptu' : solved ? d.emoji + ' ' + d.name + ' bildi!' : 'Süre doldu!'}</h1>
    </div>
    <div className="party-result-layout with-drawing">
      <div className="tv-board result-board"><DrawingCanvas strokes={p.strokes} /></div>
      <div className="party-result-main">
        <div className="answer-reveal glass">
          <small>{p.answer ? p.category : 'Kelime seçilmeden tur geçildi'}</small>
          <strong>{p.answer ?? '—'}</strong>
        </div>
        <div className={'team-result-card ' + (solved ? 'won' : '')}>
          <div className="team-result-team">{d.emoji} {d.name}</div>
          {solved ? <p>🎨 <strong>{drawer?.name}</strong> çizdi · 💡 <strong>{guesser?.name ?? 'Oyuncu'}</strong> {((r?.elapsed ?? 0) / 1000).toFixed(1)} saniyede bildi!</p>
            : <p>{r?.skipped ? 'Sıradaki çizime geçiyoruz.' : 'Bu turda kelime bilinemedi.'}</p>}
          <div className="team-result-points">+{formatScore(r?.points ?? 0)} <small>puan</small></div>
        </div>
        <TeamScoreboard s={s} />
      </div>
    </div>
    <div className="screen-actions">
      <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
        {last ? 'Podyuma geç' : 'Sıradaki Takım'} <ArrowRight size={22} />
      </button>
      {!last && <span className="muted small-text"><Flag size={14} /> Tur otomatik olarak devam edecek.</span>}
    </div>
  </section>;
}


