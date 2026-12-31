import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Check, Clock3, LogOut, Trophy, X } from 'lucide-react';
import { PlayerController, type PlayerSession } from '../lib/player';
import { REACTIONS, formatScore } from '../lib/utils';
import { sound } from '../lib/sound';
import { getGame } from '../games/registry';
import { isPartyGame } from '../games/party/common';
import { PlayerParty } from '../games/party/PlayerParty';
import { PartyPlayerSettings } from '../games/party/Settings';
import { isWordGame } from '../games/words/types';
import { PlayerWords } from '../games/words/PlayerWords';
import { WordPlayerSettings } from '../games/words/Settings';
import { categoryInfo, difficultyLabel, levels, rankOf } from '../games/quiz/engine';
import { isFamilyGame } from '../games/family/types';
import { PlayerFamily } from '../games/family/PlayerFamily';
import { FamilyPlayerSettings } from '../games/family/Settings';
import { HowToPlayButton, HowToPlayCard } from '../components/HowToPlay';
import { isHalkGame } from '../games/halk/types';
import { PlayerHalk } from '../games/halk/PlayerHalk';
import { HalkPlayerSettings } from '../games/halk/Settings';
import { HalkPodium, halkTeamOfPublic } from '../games/halk/Podium';
import { isTeamDraw, teamOf, teamDef, rankedTeams } from '../games/party/teams';
import { TeamPodium } from '../games/party/TeamViews';
import { eliminationPlayers } from '../games/words/ranking';
import type { GameState } from '../games/types';
import {
  Avatar, Awards, Confetti, ConnectionBadge, Leaderboard, Logo, Modal,
  OPTIONS, Podium, SoundButton, Timer, useRemaining,
} from '../components/ui';

export function PlayerView({ session, onLeave, onRetry }: {
  session: PlayerSession;
  onLeave: () => void;
  onRetry: (error: string) => void;
}) {
  const [controller, setController] = useState<PlayerController | null>(null);
  useEffect(() => {
    const c = new PlayerController(session);
    c.connect();
    setController(c);
    return () => c.dispose();
  }, [session]);
  if (!controller) return null;
  return <PlayerContent c={controller} onLeave={onLeave} onRetry={onRetry} />;
}

function PlayerContent({ c, onLeave, onRetry }: {
  c: PlayerController; onLeave: () => void; onRetry: (error: string) => void;
}) {
  useSyncExternalStore(c.subscribe, c.getVersion);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const lastReaction = useRef(0);
  const lastSound = useRef('');
  const s = c.state;
  const id = c.session.player.playerId;
  const me = s?.players.find(p => p.playerId === id);

  useEffect(() => {
    if (!s) return;
    const key = s.roundId + ':' + s.phase;
    if (lastSound.current === key) return;
    lastSound.current = key;
    // Keep phone sounds subtle; the big screen is the main audio source.
    if (s.phase === 'reveal') {
      const result = s.reveal?.results[id];
      if (result) {
        try { navigator.vibrate?.(result.correct ? [40, 40, 40] : 100); } catch { /* optional */ }
      }
    }
    setShowBoard(false);
  }, [s?.roundId, s?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  if (c.error) {
    return <div className="page center-page">
      <Logo />
      <div className="center-card glass">
        <div className="big-status-emoji">{s?.phase === 'closed' ? '👋' : '🤔'}</div>
        <h1>{s?.phase === 'closed' ? 'Görüşmek üzere!' : 'Bir aksilik oldu'}</h1>
        <p>{c.error}</p>
        <button className="btn btn-primary full" onClick={() => onRetry(s?.phase === 'closed' ? '' : c.error || '')}>Tekrar katıl <ArrowRight size={18} /></button>
        <button className="btn btn-ghost full" onClick={onLeave}>Ana ekrana dön</button>
      </div>
    </div>;
  }

  if (!s || !me) {
    return <div className="page center-page">
      <Logo />
      <div className="center-card glass">
        <div className="waiting-avatar"><Avatar player={c.session.player} size="xl" /></div>
        <h1>Odaya bağlanıyoruz…</h1>
        <p><strong>{c.session.code}</strong> kodlu odayı arıyoruz.</p>
        <div className="loading-dots"><i /><i /><i /></div>
        <button className="btn btn-ghost" onClick={() => { c.leave(); onLeave(); }}>Vazgeç</button>
      </div>
    </div>;
  }

  const game = getGame(s.gameId);
  const finalOrder = s.phase === 'final' ? eliminationPlayers(s) : null;
  const rank = finalOrder ? finalOrder.findIndex(p => p.playerId === id) + 1 : rankOf(s.players, id);
  const q = s.question;
  const selected = s.answered[id] ?? (c.pendingAnswer?.roundId === s.roundId ? c.pendingAnswer.choice : undefined);
  const participating = s.participants.includes(id);
  const result = s.reveal?.results[id];

  const react = (emoji: string) => {
    const now = Date.now();
    if (now - lastReaction.current < 700) return;
    lastReaction.current = now;
    c.react(emoji);
  };

  return <div className={'page player-page player-' + s.phase}>
    <header className="player-header">
      <div className="player-identity">
        <Avatar player={me} size="sm" />
        <div><strong>{me.name}</strong><small>Oda {s.code}</small></div>
      </div>
      <div className="player-header-right">
        {s.phase !== 'lobby' && <span className="player-score"><Trophy size={15} />{formatScore(me.score)}</span>}
        {['prepare', 'question', 'reveal', 'scoreboard', 'party'].includes(s.phase) && <HowToPlayButton gameId={s.gameId} compact />}
        {isWordGame(s.gameId) && s.gameId === 'lingo' && s.phase !== 'lobby' && <span className="player-sound"><SoundButton /></span>}
        <button className="icon-btn small" aria-label="Odadan ayrıl" onClick={() => setConfirmLeave(true)}><LogOut size={18} /></button>
      </div>
    </header>

    {(c.status !== 'connected' || !c.hostOnline) && <div className="player-warning">
      <ConnectionBadge status={c.status} hostOnline={c.hostOnline} />
    </div>}

    <main className="player-main">
      {s.phase === 'lobby' && <section className="player-lobby animate-in">
        <div className="waiting-avatar large"><Avatar player={me} size="xl" /><span className="ready-check"><Check size={20} strokeWidth={3} /></span></div>
        <span className="kicker">{game.emoji} {game.title.toLocaleUpperCase('tr-TR')}</span>
        <h1>Hazırsın!</h1>
        <p className="player-lead">Ev sahibi oyunu başlatınca başlayacak…</p>
        <div className="player-lobby-info glass">
          {isHalkGame(s.gameId) ? <HalkPlayerSettings s={s} /> : isFamilyGame(s.gameId) ? <FamilyPlayerSettings s={s} /> : isWordGame(s.gameId) ? <WordPlayerSettings s={s} /> : isPartyGame(s.gameId) ? <PartyPlayerSettings s={s} playerId={id} /> : <>
          <div><span>Kategori</span><strong>{categoryInfo(s.settings.category).emoji} {categoryInfo(s.settings.category).label}</strong></div>
          <div><span>Zorluk</span><strong>{levels.find(l => l.id === s.settings.level)?.label}</strong></div>
          <div><span>Soru sayısı</span><strong>{s.settings.count} soru</strong></div>
          </>}
        </div>
        <HowToPlayCard gameId={s.gameId} compact />
        <div className="player-friends">
          <div className="avatar-stack">
            {s.players.slice(0, 8).map(p => <Avatar key={p.playerId} player={p} size="sm" />)}
          </div>
          <span>{s.players.length} oyuncu odada</span>
        </div>
      </section>}

      {isWordGame(s.gameId) && s.phase === 'party' && <PlayerWords c={c} s={s} />}
      {isFamilyGame(s.gameId) && s.phase === 'party' && <PlayerFamily c={c} s={s} />}
      {isHalkGame(s.gameId) && s.phase === 'party' && <PlayerHalk c={c} s={s} />}
      {isPartyGame(s.gameId) && (s.phase === 'party' || s.phase === 'scoreboard') && <PlayerParty c={c} s={s} />}
      {((!isPartyGame(s.gameId) && (!isWordGame(s.gameId) || s.phase === 'final')) || (isPartyGame(s.gameId) && s.phase === 'final')) && <>
      {s.phase === 'prepare' && q && <section className="player-center animate-in" key={s.roundId}>
        <span className="kicker">HAZIR OL!</span>
        <h1>Soru {s.index + 1} <span className="muted">/ {s.total}</span></h1>
        <div className="question-pills center">
          <span className="pill">{categoryInfo(q.category).emoji} {categoryInfo(q.category).label}</span>
          <span className={'pill difficulty-' + q.difficulty}>{difficultyLabel(q.difficulty)}</span>
        </div>
        <PlayerCountdown c={c} />
        <p className="player-lead">Gözünü büyük ekrandan ayırma! 👀</p>
      </section>}

      {s.phase === 'question' && q && <section className="player-question animate-in" key={s.roundId}>
        <div className="player-question-top">
          <strong>Soru {s.index + 1} / {s.total}</strong>
          <span>{Object.keys(s.answered).length} / {s.participants.length} cevap</span>
        </div>
        <Timer state={s} offset={c.offset} compact />
        <h2 className="player-question-text">{q.text}</h2>
        {!participating ? <div className="player-center glass inset-message">
          <div className="big-status-emoji">🎟️</div>
          <h2>Aramıza hoş geldin!</h2>
          <p>Bir sonraki soruda sen de cevaplayabileceksin.</p>
        </div> : selected !== undefined ? <div className={'locked-answer answer-' + OPTIONS[selected].color}>
          <div className="locked-top"><span className="option-shape">{OPTIONS[selected].shape}</span><span className="lock-label"><Check size={17} /> {s.answered[id] !== undefined ? 'Cevabın kilitlendi!' : 'Cevabın gönderiliyor…'}</span></div>
          <strong>{q.options[selected]}</strong>
          <div className="locked-bottom">
            <div className="loading-dots"><i /><i /><i /></div>
            <span>{s.answered[id] !== undefined ? 'Diğer oyuncuları bekliyoruz. Umarız doğru seçmişsindir! 🤞' : 'Bir saniye…'}</span>
          </div>
        </div> : <div className="player-options">
          {q.options.map((option, i) => <button key={i}
            className={'player-option answer-' + OPTIONS[i].color}
            onClick={() => { sound.play('lock'); c.answer(i); }}>
            <span className="option-shape">{OPTIONS[i].shape}</span>
            <span>{option}</span>
          </button>)}
        </div>}
      </section>}

      {s.phase === 'reveal' && s.reveal && q && <section className={'player-result animate-in ' + (!result ? '' : result.correct ? 'success' : 'failure')}>
        <div className="result-emoji">{!result ? '👀' : result.correct ? '🎉' : result.choice === null ? '⏰' : '💪'}</div>
        <h1>{!result ? 'Sıradaki soruya hazırlan!' : result.correct ? 'Harika, doğru!' : result.choice === null ? 'Süre doldu!' : 'Bu sefer olmadı!'}</h1>
        {result && <div className="result-points">+{formatScore(result.points)} <small>puan</small></div>}
        {result && result.bonus > 0 && <div className="bonus-pill">🔥 {me.streak} seri · +{result.bonus} bonus</div>}
        <div className="correct-answer glass">
          <small>Doğru cevap</small>
          <strong><span>{OPTIONS[s.reveal.correct].shape}</span> {q.options[s.reveal.correct]}</strong>
          <p>{s.reveal.fact}</p>
        </div>
        <div className="personal-stats">
          <div className="glass"><small>Sıralaman</small><strong>{rank}. <span>/ {s.players.length}</span></strong></div>
          <div className="glass"><small>Toplam puan</small><strong>{formatScore(me.score)}</strong></div>
        </div>
      </section>}

      {s.phase === 'scoreboard' && <section className="player-scoreboard animate-in">
        <div className="personal-rank glass">
          <span className="kicker">ŞU ANKİ SIRALAMAN</span>
          <div className="personal-rank-main"><Avatar player={me} size="lg" /><strong>{rank}<small>.</small></strong><span>{formatScore(me.score)} puan</span></div>
          {me.streak >= 2 && <span className="bonus-pill">🔥 {me.streak} sorudur üst üste doğru!</span>}
        </div>
        <h2>Puan durumu</h2>
        <div className="player-board-scroll"><Leaderboard state={s} me={id} /></div>
        <p className="waiting-next"><Clock3 size={16} /> Ev sahibinin sonraki soruyu başlatması bekleniyor.</p>
      </section>}

      {s.phase === 'final' && <section className="player-final animate-in">
        <Confetti />
        <span className="kicker">🎉 YARIŞMA TAMAMLANDI</span>
        {isHalkGame(s.gameId) && s.halk && <HalkPlayerFinal s={s} id={id} />}
        {!(isHalkGame(s.gameId) && s.halk) && <>
        {!isTeamDraw(s) && <h1>{rank === 1 ? 'Şampiyon sensin!' : rank <= 3 ? 'Podyumdasın!' : 'Harika oynadın!'}</h1>}
        {!isTeamDraw(s) && <p className="player-lead">{rank}. sıradasın · <strong>{formatScore(me.score)} puan</strong></p>}
        {isTeamDraw(s) && <TeamPlayerFinal s={s} id={id} />}
        {!isTeamDraw(s) && (showBoard ? <div className="player-board-scroll"><Leaderboard state={s} me={id} /></div> : <>
          <Podium state={s} compact />
          <Awards state={s} />
        </>)}
        {!isTeamDraw(s) && <button className="btn btn-ghost full" onClick={() => setShowBoard(v => !v)}>
          {showBoard ? <><X size={17} /> Podyumu göster</> : <><Trophy size={17} /> Tüm sıralamayı göster</>}
        </button>}
        </>}
        <p className="waiting-next">Yeni oyun başlarsa aynı odada devam edeceksin. 💜</p>
      </section>}
      </>}
    </main>

    {!(s.phase === 'question' && selected === undefined && participating) &&
      !(isPartyGame(s.gameId) && s.phase === 'party' && s.party?.stage !== 'result') &&
      !(isWordGame(s.gameId) && s.phase === 'party') &&
      !(isFamilyGame(s.gameId) && s.phase === 'party' && !['result', 'reveal', 'scoreboard'].includes(s.family?.stage ?? '')) &&
      !(isHalkGame(s.gameId) && s.phase === 'party' && s.halk?.stage !== 'roundEnd') && <footer className="reaction-bar">
      <span>Tepki gönder</span>
      <div>{REACTIONS.map(e => <button key={e} onClick={() => react(e)} aria-label={'Tepki gönder ' + e}>{e}</button>)}</div>
    </footer>}

    {confirmLeave && <Modal title="Odadan ayrılmak istiyor musun?" onClose={() => setConfirmLeave(false)}>
      <p className="muted">Ayrılırsan oyun sırasında kazandığın puanlarla devam edemeyebilirsin.</p>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => setConfirmLeave(false)}>Oyunda kal</button>
        <button className="btn btn-danger" onClick={() => {
          c.leave();
          window.setTimeout(onLeave, 100);
        }}>Ayrıl</button>
      </div>
    </Modal>}
  </div>;
}

function PlayerCountdown({ c }: { c: PlayerController }) {
  const remaining = useRemaining(c.state!, c.offset);
  const sec = Math.max(1, Math.ceil(remaining / 1000));
  return <div className="countdown mobile" key={sec}>{sec}</div>;
}

function HalkPlayerFinal({ s, id }: { s: GameState; id: string }) {
  const h = s.halk!;
  const myTeam = halkTeamOfPublic(h.teams, id);
  const ranked = [...h.teamScores.map((score, team) => ({ team, score }))].sort((a, b) => b.score - a.score);
  const won = myTeam !== null && !!ranked[0] && h.teamScores[myTeam] === ranked[0].score;
  return <div className="team-player-final">
    <h1>{won ? 'Şampiyon takımdasın! 🏆' : 'Harika oynadınız!'}</h1>
    <HalkPodium s={s} compact />
  </div>;
}

function TeamPlayerFinal({ s, id }: { s: GameState; id: string }) {
  const myTeam = teamOf(s.party?.teams, id);
  const ranked = rankedTeams(s);
  const mine = ranked.find(t => t.team === myTeam);
  const won = !!mine && !!ranked[0] && mine.score === ranked[0].score;
  return <div className="team-player-final">
    <h1>{won ? 'Şampiyon takımdasın! 🏆' : 'Harika oynadınız!'}</h1>
    {myTeam !== null && mine && <p className="player-lead">{teamDef(myTeam).emoji} {teamDef(myTeam).name} · {mine.rank}. sıra · <strong>{formatScore(mine.score)} puan</strong></p>}
    <TeamPodium s={s} compact />
  </div>;
}
