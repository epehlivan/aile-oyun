import { useState, type FormEvent } from 'react';
import { Check, Eye, EyeOff, LockKeyhole, Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import type { GameState } from '../types';
import { Avatar, Leaderboard } from '../../components/ui';
import { formatScore } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { REACTIONS } from '../../lib/utils';
import { teamDef, teamOf } from './teams';
import { TeamBadge, TeamScoreboard } from './TeamViews';
import type { CSSProperties } from 'react';
import { partySettings } from './common';
import { ClueList, SpyFinalSummary } from './HostParty';
import {
  Countdown, DrawingCanvas, DrawingPad, EmojiDisplay, GuessFeed,
  GuessForm, PartyTimer, WordMask, findPlayer,
} from './Shared';

export function PlayerParty({ c, s }: { c: PlayerController; s: GameState }) {
  const p = s.party;
  if (!p) return null;
  const id = c.session.player.playerId;

  if (s.phase === 'scoreboard') {
    return <section className="player-scoreboard animate-in">
      <h2>🏆 Puan durumu</h2>
      <div className="player-board-scroll"><Leaderboard state={s} me={id} /></div>
      <p className="waiting-next">Ev sahibinin devam etmesi bekleniyor.</p>
    </section>;
  }

  if (p.stage === 'result') {
    if (p.kind === 'draw' && p.teamMode) return <PlayerTeamResult s={s} id={id} />;
    const gain = p.gains[id] ?? 0;
    return <section className={'player-result animate-in ' + (gain > 0 ? 'success' : 'failure')}>
      <div className="result-emoji">{gain > 0 ? '🎉' : p.kind === 'spy' ? '🕵️' : '💪'}</div>
      <span className="kicker">{p.kind === 'spy' ? 'GİZLİ KELİME' : 'DOĞRU CEVAP'}</span>
      {p.kind === 'emoji' && <EmojiDisplay emojis={p.emojis} compact />}
      <h1 className="player-answer">{p.answer}</h1>
      <div className="result-points">+{formatScore(gain)} <small>puan</small></div>
      {p.kind === 'spy' && p.spyResult && <>
        <p className="player-lead">{p.spyResult.outcome}</p>
        <SpyFinalSummary s={s} />
      </>}
      <div className="personal-stats">
        <div className="glass"><small>Toplam puan</small><strong>{formatScore(findPlayer(s, id)?.score ?? 0)}</strong></div>
        <div className="glass"><small>Seri</small><strong>🔥 {findPlayer(s, id)?.streak ?? 0}</strong></div>
      </div>
      <p className="waiting-next">Ev sahibinin devam etmesi bekleniyor.</p>
    </section>;
  }

  if (p.kind === 'spy') return <PlayerSpy c={c} s={s} key={s.roundId} />;
  if (p.kind === 'draw') return <PlayerDraw c={c} s={s} key={s.roundId} />;
  return <PlayerEmoji c={c} s={s} key={s.roundId} />;
}

function LateJoin() {
  return <div className="player-center glass inset-message">
    <div className="big-status-emoji">🎟️</div>
    <h2>Aramıza hoş geldin!</h2>
    <p>Bir sonraki turda sen de oynayabileceksin.</p>
  </div>;
}

function SolvedCard({ s, id }: { s: GameState; id: string }) {
  const solved = s.party!.solved[id];
  const me = findPlayer(s, id);
  return <div className="solved-card">
    <div className="result-emoji">🎉</div>
    <h2>Doğru bildin!</h2>
    <div className="result-points">+{formatScore(solved.points)} <small>puan</small></div>
    {solved.bonus > 0 && <span className="bonus-pill">🔥 {me?.streak} seri · +{solved.bonus} bonus</span>}
    <p><LockKeyhole size={15} /> Cevabın kilitlendi. Diğer oyuncuları bekliyoruz!</p>
  </div>;
}

function PlayerDraw({ c, s }: { c: PlayerController; s: GameState }) {
  const p = s.party!;
  const id = c.session.player.playerId;
  const drawer = findPlayer(s, p.drawerId);
  const isDrawer = p.drawerId === id;
  const teamMode = !!p.teamMode && !!p.teams;
  const myTeam = teamMode ? teamOf(p.teams, id) : null;
  const activeTeam = teamMode ? (p.activeTeam ?? null) : null;
  const onActiveTeam = teamMode && myTeam !== null && myTeam === activeTeam;

  if (p.stage === 'choose') {
    if (isDrawer) {
      return <section className="player-party animate-in">
        {teamMode && myTeam !== null && <div className="player-team-banner"><TeamBadge team={myTeam} /></div>}
        <span className="kicker">🎨 ÇİZME SIRASI SENDE</span>
        <h1 className="mobile-party-title">Bir kelime seç!</h1>
        <PartyTimer s={s} offset={c.offset} compact />
        <div className="word-choices">
          {(p.cards[id]?.choices ?? []).map((w, i) => <button key={w}
            className={'word-choice answer-' + ['red', 'blue', 'green'][i]}
            onClick={() => { sound.play('lock'); c.sendGame('draw_choose', { choice: i }); }}>
            <span>{['🖌️', '✏️', '🖍️'][i]}</span><strong>{w}</strong>
          </button>)}
        </div>
        <p className="waiting-next">Süre dolarsa kelime otomatik seçilir.</p>
      </section>;
    }
    return <section className="player-center animate-in">
      {teamMode && activeTeam !== null && <div className="player-team-banner"><TeamBadge team={activeTeam} /><small>{onActiveTeam ? 'Takımın çiziyor!' : 'Diğer takım hazırlanıyor'}</small></div>}
      {drawer && <div className="waiting-avatar"><Avatar player={drawer} size="xl" /></div>}
      <span className="kicker">🎨 TUR {p.round} / {p.totalRounds}</span>
      <h1>{drawer?.name}</h1>
      <p className="player-lead">Çizeceği kelimeyi seçiyor. Hazır ol!</p>
      <Countdown s={s} offset={c.offset} mobile />
    </section>;
  }

  if (isDrawer) {
    return <section className="player-party draw-player">
      {teamMode && myTeam !== null && <div className="player-team-banner"><TeamBadge team={myTeam} /><small>Takımın için çiziyorsun!</small></div>}
      <div className="drawer-word">
        <div><small>Çizeceğin kelime</small><strong>{p.cards[id]?.word}</strong></div>
        <span>{teamMode ? 'Takımın tahmin ediyor' : Object.keys(p.solved).length + ' kişi bildi'}</span>
      </div>
      <PartyTimer s={s} offset={c.offset} compact />
      <DrawingPad c={c} s={s} />
      <div className="drawer-feed"><GuessFeed s={s} compact /></div>
    </section>;
  }

  if (teamMode && !onActiveTeam) {
    return <section className="player-party team-watch animate-in">
      {activeTeam !== null && <div className="player-team-banner"><TeamBadge team={activeTeam} /><small>Sıra bu takımda</small></div>}
      <div className="player-question-top">
        <strong>🎨 {drawer?.name} çiziyor</strong>
        <span>Tur {p.round} / {p.totalRounds}</span>
      </div>
      <PartyTimer s={s} offset={c.offset} compact />
      <div className="mobile-board"><DrawingCanvas strokes={p.strokes} /></div>
      <div className="mobile-mask glass"><WordMask mask={p.mask} compact /></div>
      <div className="watch-note glass">
        <strong>👀 İzliyorsun</strong>
        <span>{myTeam === null ? 'Bu turda izleyicisin.' : 'Şimdi diğer takımın sırası. Sadece sırası gelen takım tahmin edebilir.'}</span>
      </div>
      <TeamScoreboard s={s} compact />
      <div className="watch-reactions" aria-label="Tepki gönder">
        {REACTIONS.map(e => <button key={e} onClick={() => c.react(e)} aria-label={'Tepki gönder ' + e}>{e}</button>)}
      </div>
    </section>;
  }

  return <section className="player-party animate-in">
    {teamMode && myTeam !== null && <div className="player-team-banner"><TeamBadge team={myTeam} /><small>Sıra takımında! Tahmin et 💪</small></div>}
    <div className="player-question-top">
      <strong>🎨 {drawer?.name} çiziyor</strong>
      <span>Tur {p.round} / {p.totalRounds}</span>
    </div>
    <PartyTimer s={s} offset={c.offset} compact />
    <div className="mobile-board"><DrawingCanvas strokes={p.strokes} /></div>
    <div className="mobile-mask glass"><WordMask mask={p.mask} compact /></div>
    {!s.participants.includes(id) ? <LateJoin />
      : p.solved[id] ? <SolvedCard s={s} id={id} />
      : <>
          <div className="mobile-feed"><GuessFeed s={s} compact /></div>
          <GuessForm c={c} s={s} />
        </>}
  </section>;
}

function PlayerEmoji({ c, s }: { c: PlayerController; s: GameState }) {
  const p = s.party!;
  const id = c.session.player.playerId;
  if (p.stage === 'prepare') {
    return <section className="player-center animate-in">
      <span className="kicker">🧩 HAZIR OL!</span>
      <h1>Bulmaca {p.round} <span className="muted">/ {p.totalRounds}</span></h1>
      <div className="question-pills center"><span className="pill">{p.category}</span></div>
      <Countdown s={s} offset={c.offset} mobile />
    </section>;
  }
  return <section className="player-party animate-in">
    <div className="player-question-top">
      <strong>Bulmaca {p.round} / {p.totalRounds}</strong>
      <span>{Object.keys(p.solved).length}/{s.participants.length} bildi</span>
    </div>
    <PartyTimer s={s} offset={c.offset} compact />
    <div className="mobile-emoji glass">
      <span className="pill">{p.category}</span>
      <EmojiDisplay emojis={p.emojis} compact />
      <WordMask mask={p.mask} compact />
      {p.hint && <div className="mobile-hint">💡 {p.hint}</div>}
    </div>
    {!s.participants.includes(id) ? <LateJoin />
      : p.solved[id] ? <SolvedCard s={s} id={id} />
      : <div className="emoji-guess"><GuessForm c={c} s={s} /></div>}
  </section>;
}

function SecretCard({ c, s }: { c: PlayerController; s: GameState }) {
  const [open, setOpen] = useState(false);
  const card = s.party!.cards[c.session.player.playerId];
  if (!card) return null;
  return <button type="button" className={'secret-card ' + (open ? 'open ' : '') + (open && card.spy ? 'spy' : '')}
    onClick={() => setOpen(v => !v)} aria-pressed={open}>
    {open ? <>
      <span className="secret-category">{card.category}</span>
      <span className="secret-icon">{card.spy ? '🕵️' : '🔑'}</span>
      <strong>{card.spy ? 'SEN AJANSIN!' : card.word}</strong>
      <small>{card.spy
        ? 'Gizli kelimeyi bilmiyorsun — konuşmaları dinleyip çaktırmadan uyum sağla!'
        : 'Gizli kelimen bu! Ajanı ele vermeden ipucu ver.'}</small>
      <span className="secret-toggle"><EyeOff size={15} /> Gizlemek için dokun</span>
    </> : <>
      <span className="secret-icon">🤫</span>
      <strong>Gizli kartın</strong>
      <span className="secret-toggle"><Eye size={15} /> Görmek için dokun</span>
    </>}
  </button>;
}

function PlayerSpy({ c, s }: { c: PlayerController; s: GameState }) {
  const p = s.party!;
  const id = c.session.player.playerId;
  const [clue, setClue] = useState('');
  const [vote, setVote] = useState<string | null>(null);
  const cfg = partySettings(s.settings);

  if (!s.participants.includes(id)) return <LateJoin />;

  if (p.stage === 'roles') {
    const ready = p.ready.includes(id);
    return <section className="player-party spy-player-screen animate-in">
      <span className="kicker">🕵️ AJAN KİM? · {p.round}. TUR</span>
      <h1 className="mobile-party-title">Kimseye gösterme!</h1>
      <SecretCard c={c} s={s} />
      <button className={'btn btn-lg full ' + (ready ? 'btn-ghost' : 'btn-primary')} disabled={ready}
        onClick={() => c.sendGame('spy_ready')}>
        {ready ? <><Check size={20} /> Hazırsın, diğerleri bekleniyor</> : 'Hazırım 👍'}
      </button>
    </section>;
  }

  if (p.stage === 'clues') {
    const activeId = p.order[p.clueIndex % p.order.length];
    const active = findPlayer(s, activeId);
    const mine = activeId === id;
    const feedback = p.feedback[id];
    const submit = (e: FormEvent) => {
      e.preventDefault();
      if (!clue.trim()) return;
      c.sendGame('spy_clue', { text: clue.trim(), clueIndex: p.clueIndex });
      setClue('');
    };
    return <section className="player-party animate-in">
      <div className="player-question-top">
        <strong>İpucu turu {Math.floor(p.clueIndex / p.order.length) + 1} / {cfg.clueRounds}</strong>
        <span>{p.category}</span>
      </div>
      <div className="compact-secret"><SecretCard c={c} s={s} /></div>
      {mine ? <div className="my-clue glass">
        <h2>🗣️ Sıra sende!</h2>
        <p>Tek kelimelik bir ipucu söyle ya da buraya yaz.</p>
        <form className="guess-form" onSubmit={submit}>
          <input className="input" value={clue} onChange={e => setClue(e.target.value)} maxLength={30}
            placeholder="İpucunu yaz (isteğe bağlı)" aria-label="İpucun" autoComplete="off" />
          <button className="btn btn-primary" type="submit" disabled={!clue.trim()} aria-label="İpucunu gönder"><Send size={19} /></button>
        </form>
        {feedback && <div className="guess-feedback wrong">{feedback.text}</div>}
        <button className="btn btn-light full" onClick={() => c.sendGame('spy_clue', { text: '', clueIndex: p.clueIndex })}>İpucumu Verdim ✓</button>
      </div> : <div className="other-clue glass">
        {active && <Avatar player={active} size="lg" />}
        <div><small>Söz sırası</small><strong>{active?.name ?? 'Oyuncu'}</strong></div>
      </div>}
      <div className="mobile-clues"><ClueList s={s} /></div>
    </section>;
  }

  if (p.stage === 'voting') {
    const voted = p.voted.includes(id);
    return <section className="player-party animate-in">
      <span className="kicker">🗳️ OYLAMA ZAMANI</span>
      <h1 className="mobile-party-title">{voted ? 'Oyun gönderildi!' : 'Ajan sence kim?'}</h1>
      <PartyTimer s={s} offset={c.offset} compact />
      {voted ? <div className="player-center glass inset-message">
        <div className="big-status-emoji">🗳️</div>
        <h2>Şimdi sonuçları bekleyelim</h2>
        <p>{p.voted.length} / {s.participants.length} oyuncu oy verdi.</p>
      </div> : <>
        <div className="vote-options">
          {s.participants.filter(pid => pid !== id).map(pid => {
            const pl = findPlayer(s, pid);
            if (!pl) return null;
            return <button key={pid} className={'vote-option ' + (vote === pid ? 'selected' : '')}
              aria-pressed={vote === pid} onClick={() => setVote(pid)}>
              <Avatar player={pl} size="md" /><strong>{pl.name}</strong>
              {vote === pid && <Check size={20} />}
            </button>;
          })}
        </div>
        <button className="btn btn-primary btn-lg full" disabled={!vote}
          onClick={() => { if (vote) c.sendGame('spy_vote', { target: vote }); }}>Oyumu Gönder</button>
      </>}
    </section>;
  }

  const r = p.spyResult;
  if (!r) return null;
  const canGuess = p.stage === 'lastChance' && r.caught.includes(id) && !p.finalDone.includes(id);
  if (canGuess) {
    return <section className="player-party animate-in">
      <span className="kicker">🕵️ YAKALANDIN!</span>
      <h1 className="mobile-party-title">Son bir şansın var!</h1>
      <p className="player-lead">Gizli kelimeyi bilirsen 600 puan kazanırsın.</p>
      <PartyTimer s={s} offset={c.offset} compact />
      <div className="player-options">
        {(p.cards[id]?.finalOptions ?? []).map((option, i) => <button key={option}
          className={'player-option answer-' + ['red', 'blue', 'yellow', 'green'][i]}
          onClick={() => c.sendGame('spy_final', { choice: option })}>
          <span>{option}</span>
        </button>)}
      </div>
    </section>;
  }

  return <section className="player-center animate-in">
    <div className="big-status-emoji">🎭</div>
    <span className="kicker">{r.spies.length > 1 ? 'AJANLAR' : 'AJAN'}</span>
    <h1>{r.spies.map(sid => findPlayer(s, sid)?.name ?? 'Oyuncu').join(', ')}</h1>
    <p className="player-lead">{p.stage === 'lastChance'
      ? 'Yakalanan ajan gizli kelimeyi tahmin etmeye çalışıyor…'
      : 'Oylar açıklanıyor. Büyük ekrana bak!'}</p>
    {p.stage === 'lastChance' && <PartyTimer s={s} offset={c.offset} compact />}
  </section>;
}


function PlayerTeamResult({ s, id }: { s: GameState; id: string }) {
  const p = s.party!;
  const r = p.teamResult;
  const team = r?.team ?? p.activeTeam ?? 0;
  const myTeam = teamOf(p.teams, id);
  const mine = myTeam === team;
  const solved = !!r?.guesserId;
  const d = teamDef(team);
  const style = { '--team': d.color, '--team-soft': d.soft } as CSSProperties;
  return <section className={'player-result team-player-result animate-in ' + (solved && mine ? 'success' : 'failure')} style={style}>
    <div className="result-emoji">{solved ? (mine ? '🎉' : '👀') : '⏰'}</div>
    <span className="kicker">{p.answer ? 'ÇİZİLEN KELİME' : 'TUR GEÇİLDİ'}</span>
    <h1 className="player-answer">{p.answer ?? '—'}</h1>
    <div className="player-team-banner"><TeamBadge team={team} /></div>
    <p className="player-lead">
      {r?.skipped ? 'Çizen oyuncunun bağlantısı koptu, sıradaki çizime geçiliyor.'
        : solved ? <><strong>{findPlayer(s, r?.guesserId)?.name}</strong> bildi!</>
          : 'Bu turda kelime bilinemedi.'}
    </p>
    <div className="result-points">+{formatScore(r?.points ?? 0)} <small>takım puanı</small></div>
    {myTeam !== null && <p className="muted">Senin takımın: {teamDef(myTeam).emoji} {teamDef(myTeam).name}</p>}
    <TeamScoreboard s={s} compact />
    <p className="waiting-next">Ev sahibinin devam etmesi bekleniyor.</p>
  </section>;
}
