import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight, Check, Clock3, Flag, Home as HomeIcon, LogOut, Play,
  RotateCcw, Settings2, Smartphone, Users, WifiOff, X, Zap,
} from 'lucide-react';
import { HostController } from '../lib/host';
import { formatScore, joinUrl } from '../lib/utils';
import { sound } from '../lib/sound';
import { getGame } from '../games/registry';
import { categories, categoryInfo, difficultyLabel, levels, sortedPlayers } from '../games/quiz/engine';
import type { GameState, HostState, Settings } from '../games/types';
import { GameDataStatus, LobbyPoolStatus, useGameDataReady } from '../components/PoolStatus';
import { isPartyGame, partySettings } from '../games/party/common';
import { HostParty } from '../games/party/HostParty';
import { PartyLobbySettings } from '../games/party/Settings';
import { isWordGame } from '../games/words/types';
import { HostWords } from '../games/words/HostWords';
import { WordLobbySettings } from '../games/words/Settings';
import { wordSettings } from '../games/words/engine';
import { isFamilyGame } from '../games/family/types';
import { HostFamily } from '../games/family/HostFamily';
import { FamilyLobbySettings, familyLobbyPill } from '../games/family/Settings';
import { HowToPlayButton, HowToPlayCard } from '../components/HowToPlay';
import { isTeamDraw } from '../games/party/teams';
import { isHalkGame } from '../games/halk/types';
import { HostHalk } from '../games/halk/HostHalk';
import { HalkLobbySettings, halkLobbyPill } from '../games/halk/Settings';
import { HalkPodium, HalkFinalRest, halkFinalTitle } from '../games/halk/Podium';
import { TeamFinalRest, TeamPodium, teamFinalTitle } from '../games/party/TeamViews';
import {
  Avatar, Awards, Confetti, ConnectionBadge, CopyButton, FullscreenButton,
  Leaderboard, Logo, Modal, OPTIONS, Podium, QR, Reactions, SoundButton,
  Timer, useRemaining,
} from '../components/ui';

type Dialog = 'exit' | 'invite' | 'end' | null;

export function Host({ code, onExit, onConflict }: { code: string; onExit: () => void; onConflict: (gameId: string) => void }) {
  const [controller, setController] = useState<HostController | null>(null);

  useEffect(() => {
    const c = new HostController(code);
    c.connect();
    setController(c);
    return () => c.dispose();
  }, [code]);

  if (!controller) return null;
  return <HostContent controller={controller} onExit={onExit} onConflict={onConflict} />;
}

function HostContent({ controller: c, onExit, onConflict }: {
  controller: HostController; onExit: () => void; onConflict: (gameId: string) => void;
}) {
  useSyncExternalStore(c.subscribe, c.getVersion);
  const [dialog, setDialog] = useState<Dialog>(null);
  const s = c.state;
  const game = getGame(s.gameId);
  const online = s.players.filter(p => p.online).length;
  const inGame = ['prepare', 'question', 'reveal', 'scoreboard', 'party'].includes(s.phase);
  const words = isWordGame(s.gameId);
  const family = isFamilyGame(s.gameId);
  const halk = isHalkGame(s.gameId);
  const party = isPartyGame(s.gameId) || words || family || halk;

  useEffect(() => {
    if (c.conflict) onConflict(s.gameId);
  }, [c.conflict, onConflict, s.gameId]);

  const exit = () => {
    c.close();
    // Give the closing broadcast a moment to leave before disconnecting.
    window.setTimeout(onExit, 120);
  };

  return <div className={'page host-page phase-' + s.phase}>
    <header className="topbar host-topbar">
      <Logo />
      <div className="host-center">
        {s.phase !== 'lobby' && <button className="room-chip" onClick={() => setDialog('invite')}>
          <span>ODA</span><strong>{s.code}</strong><Users size={16} /><b>{online}</b>
        </button>}
        <ConnectionBadge status={c.status} />
      </div>
      <div className="top-actions">
        {inGame && <HowToPlayButton gameId={s.gameId} />}
        <SoundButton />
        <FullscreenButton />
        {inGame && <button className="btn btn-ghost btn-sm" onClick={() => setDialog('end')}><Flag size={17} /><span className="desktop-only">Bitir</span></button>}
        <button className="icon-btn" title="Ana menüye dön" aria-label="Ana menüye dön"
          onClick={() => s.phase === 'final' ? exit() : setDialog('exit')}><LogOut size={20} /></button>
      </div>
    </header>

    <main className="host-main">
      {s.phase !== 'lobby' && <GameDataStatus gameId={s.gameId} />}
      {s.phase === 'lobby' && <HostLobby c={c} s={s} />}
      {words && s.phase === 'party' && <HostWords c={c} s={s} />}
      {family && s.phase === 'party' && <HostFamily c={c} s={s} />}
      {halk && s.phase === 'party' && <HostHalk c={c} s={s as HostState} />}
      {isPartyGame(s.gameId) && (s.phase === 'party' || s.phase === 'scoreboard') && <HostParty c={c} s={s} />}
      {!party && s.phase === 'prepare' && <HostPrepare s={s} />}
      {!party && (s.phase === 'question' || s.phase === 'reveal') && <HostQuestion c={c} s={s} />}
      {!party && s.phase === 'scoreboard' && <section className="scoreboard-screen animate-in">
        <div className="screen-heading">
          <span className="kicker">SORU {s.index + 1} / {s.total} TAMAMLANDI</span>
          <h1>🏆 Puan durumu</h1>
          <p>Yarış kızışıyor! Bakalım zirvede kim var?</p>
        </div>
        <div className="scoreboard-wrap glass"><Leaderboard state={s} /></div>
        <div className="screen-actions">
          <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
            {s.index + 1 >= s.total ? 'Podyuma geç' : 'Sonraki Soru'} <ArrowRight size={22} />
          </button>
        </div>
      </section>}
      {s.phase === 'final' && <section className="final-screen animate-in">
        <Confetti />
        <div className="screen-heading">
          <span className="kicker">🎉 İŞTE KARŞINIZDA ŞAMPİYONLAR</span>
          <h1>{isHalkGame(s.gameId) && s.halk ? halkFinalTitle(s) : isTeamDraw(s) ? teamFinalTitle(s) : finalTitle(s)}</h1>
        </div>
        {isHalkGame(s.gameId) && s.halk ? <><HalkPodium s={s} /><HalkFinalRest s={s} /></> : isTeamDraw(s) ? <><TeamPodium s={s} /><TeamFinalRest s={s} /></> : <>
        <Podium state={s} />
        <Awards state={s} />
        </>}
        {!(isHalkGame(s.gameId) && s.halk) && s.players.length > 3 && <details className="all-results">
          <summary>Tüm oyuncuların sıralaması ({s.players.length})</summary>
          <Leaderboard state={s} />
        </details>}
        <div className="screen-actions">
          <button className="btn btn-primary btn-lg" onClick={() => c.replay()}><RotateCcw size={21} /> Aynı Odayla Tekrar Oyna</button>
          <button className="btn btn-ghost btn-lg" onClick={exit}><HomeIcon size={21} /> Ana Menüye Dön</button>
        </div>
      </section>}
    </main>

    <Reactions reactions={c.reactions} />

    {dialog === 'exit' && <Modal title="Ana menüye dönülsün mü?" onClose={() => setDialog(null)}>
      <p className="muted">Bu oda kapanacak ve tüm oyuncuların bağlantısı sona erecek.</p>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => setDialog(null)}>Vazgeç</button>
        <button className="btn btn-danger" onClick={exit}>Odayı kapat</button>
      </div>
    </Modal>}
    {dialog === 'end' && <Modal title="Yarışma şimdi bitsin mi?" onClose={() => setDialog(null)}>
      <p className="muted">Mevcut puanlarla final podyumuna geçeceksiniz.</p>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => setDialog(null)}>Devam et</button>
        <button className="btn btn-primary" onClick={() => { setDialog(null); c.endGame(); }}>Podyuma geç</button>
      </div>
    </Modal>}
    {dialog === 'invite' && <Modal title="Arkadaşlarını davet et" onClose={() => setDialog(null)}>
      <div className="invite-modal">
        <QR code={s.code} />
        <div className="invite-code">{s.code}</div>
        <p className="muted">{game.title} · Yeni katılanlar sonraki sorudan itibaren oynar.</p>
        <CopyButton text={joinUrl(s.code)} />
      </div>
    </Modal>}
  </div>;
}

export function finalTitle(s: GameState) {
  const elimination = s.phase === 'final' ? s.words?.elimination : undefined;
  if (elimination?.championId) {
    const champion = s.players.find(p => p.playerId === elimination.championId);
    if (champion) return champion.name + ' kazandı!';
  }
  const sorted = sortedPlayers(s.players);
  if (!sorted.length) return 'Oyun tamamlandı!';
  const winners = sorted.filter(p => p.score === sorted[0].score);
  if (winners.length > 1) return 'Harika bir beraberlik! 🎉';
  return winners[0].name + ' kazandı!';
}

function HostLobby({ c, s }: { c: HostController; s: GameState }) {
  const dataReady = useGameDataReady(s.gameId);
  const game = getGame(s.gameId);
  const online = s.players.filter(p => p.online).length;
  const set = (v: Partial<Settings>) => { sound.play('click'); c.updateSettings(v); };

  return <section className="lobby animate-in">
    <div className="lobby-heading">
      <div>
        <span className="kicker">{game.emoji} {game.title.toLocaleUpperCase('tr-TR')}</span>
        <h1>Ekip toplanıyor <span className="wave">👋</span></h1>
      </div>
      <span className="pill"><Clock3 size={16} /> {isHalkGame(s.gameId) ? halkLobbyPill(s) : isFamilyGame(s.gameId) ? familyLobbyPill(s) : s.gameId === 'draw' ? 'Çizim süresi ' + partySettings(s.settings).drawTime + ' saniye'
          : s.gameId === 'emoji' ? 'Her bulmaca ' + partySettings(s.settings).emojiTime + ' saniye'
          : s.gameId === 'agent' ? 'Aranızdaki ajanı bulun'
          : s.gameId === 'lingo' ? 'Her kelime ' + wordSettings(s.settings).lingoTime + ' saniye'
          : s.gameId === 'passaparola' ? 'Toplam ' + (wordSettings(s.settings).passaTime === 90 || wordSettings(s.settings).passaTime === 180 ? wordSettings(s.settings).passaTime : 120) + ' saniye' : 'Her soru 20 saniye'}</span>
    </div>

    <div className="lobby-grid">
      <div className="lobby-left">
        <div className="invite-card glass">
          <div className="invite-info">
            <span className="kicker">OYUNA KATILMAK İÇİN</span>
            <h2>Oda kodu</h2>
            <div className="room-code" aria-label={'Oda kodu: ' + s.code}>
              {[...s.code].map((ch, i) => <span key={i}>{ch}</span>)}
            </div>
            <p><Smartphone size={18} /> QR kodu telefonunun kamerasıyla okut<br className="desktop-only" /> veya <strong>epehlivan.github.io/aile-oyun</strong> adresine gir.</p>
            <CopyButton text={joinUrl(s.code)} className="btn btn-ghost btn-sm" />
          </div>
          <div className="invite-qr">
            <QR code={s.code} />
            <span>Okut ve katıl!</span>
          </div>
        </div>

        <div className="players-panel glass">
          <div className="panel-heading">
            <h2><Users size={23} /> Oyuncular <span className="count-badge">{s.players.length}</span></h2>
            <span className="muted small-text">En fazla 16 oyuncu</span>
          </div>
          {s.players.length === 0
            ? <div className="empty-players">
                <div className="empty-avatars"><span>🦁</span><span>🦊</span><span>🐼</span></div>
                <h3>İlk oyuncuyu bekliyoruz</h3>
                <p>Telefonundan QR kodu okutarak hemen katılabilirsin.<br />Tek başına denemek de mümkün!</p>
              </div>
            : <div className="player-grid">
                {s.players.map(p => <div className={'player-tile ' + (!p.online ? 'is-offline' : '')} key={p.playerId}>
                  <Avatar player={p} />
                  <strong title={p.name}>{p.name}</strong>
                  <small>{p.online ? 'Hazır!' : 'Bağlantı yok'}</small>
                  <button className="remove-player" onClick={() => c.removePlayer(p.playerId)} aria-label={p.name + ' oyuncusunu çıkar'} title="Odadan çıkar"><X size={14} /></button>
                </div>)}
                {s.players.length < 16 && <div className="player-tile waiting-tile"><span>+</span><small>Yeni oyuncu</small></div>}
              </div>}
        </div>
      </div>

      <aside className="settings-panel glass">
        <div className="panel-heading"><h2><Settings2 size={22} /> Oyun ayarları</h2></div>
        <LobbyPoolStatus key={s.gameId} gameId={s.gameId} />
        <GameDataStatus gameId={s.gameId} />
        {isHalkGame(s.gameId) ? <HalkLobbySettings c={c} s={s} /> : isFamilyGame(s.gameId) ? <FamilyLobbySettings c={c} s={s} /> : isWordGame(s.gameId) ? <WordLobbySettings c={c} s={s} /> : isPartyGame(s.gameId) ? <PartyLobbySettings c={c} s={s} /> : <>
        <div className="setting-group">
          <h3>Kategori</h3>
          <div className="category-options">
            {categories.map(cat => <button key={cat.id}
              className={'setting-option ' + (s.settings.category === cat.id ? 'selected' : '')}
              aria-pressed={s.settings.category === cat.id}
              onClick={() => set({ category: cat.id })}>
              <span>{cat.emoji}</span>{cat.label}
            </button>)}
          </div>
        </div>
        <div className="setting-group">
          <h3>Zorluk / Yaş</h3>
          <div className="level-options">
            {levels.map(l => <button key={l.id}
              className={'level-option ' + (s.settings.level === l.id ? 'selected' : '')}
              aria-pressed={s.settings.level === l.id}
              onClick={() => set({ level: l.id })}>
              <span>{l.emoji}</span><strong>{l.label}</strong><small>{l.description}</small>
            </button>)}
          </div>
        </div>
        <div className="setting-group">
          <h3>Soru sayısı</h3>
          <div className="count-options">
            {([5, 10, 15] as const).map(n => <button key={n}
              className={'count-option ' + (s.settings.count === n ? 'selected' : '')}
              aria-pressed={s.settings.count === n}
              onClick={() => set({ count: n })}>
              <strong>{n}</strong><span>soru</span>
            </button>)}
          </div>
        </div>
        <button className="btn btn-primary btn-lg full start-btn"
          disabled={online === 0 || c.status !== 'connected' || !dataReady}
          onClick={() => { sound.unlock(); c.start(); }}>
          <Play size={22} fill="currentColor" /> Yarışmayı Başlat
        </button>
        <p className="start-hint">{online === 0 ? 'Başlamak için en az bir oyuncu katılmalı.' : online + ' oyuncu hazır. Eğlence başlasın! 🚀'}</p>
        </>}
      </aside>
      <HowToPlayCard gameId={s.gameId} />
    </div>
  </section>;
}

function HostPrepare({ s }: { s: GameState }) {
  const remaining = useRemaining(s);
  const sec = Math.max(1, Math.ceil(remaining / 1000));
  const q = s.question!;
  const cat = categoryInfo(q.category);
  return <section className="prepare-screen animate-in" key={s.roundId}>
    <span className="kicker">HAZIR MISINIZ?</span>
    <h1>Soru {s.index + 1} <span>/ {s.total}</span></h1>
    <div className="question-pills">
      <span className="pill">{cat.emoji} {cat.label}</span>
      <span className={'pill difficulty-' + q.difficulty}>{difficultyLabel(q.difficulty)}</span>
    </div>
    <div className="countdown" key={sec}>{sec}</div>
    <p className="muted">Hızlı ve doğru cevaplar daha çok puan kazandırır!</p>
  </section>;
}

function HostQuestion({ c, s }: { c: HostController; s: GameState }) {
  const q = s.question!;
  const cat = categoryInfo(q.category);
  const revealed = s.phase === 'reveal' && s.reveal;
  const participants = s.players.filter(p => s.participants.includes(p.playerId));
  const answeredCount = Object.keys(s.answered).filter(id => s.participants.includes(id)).length;
  const totalAnswers = s.reveal ? s.reveal.distribution.reduce((a, b) => a + b, 0) : 0;

  return <section className="host-question animate-in" key={s.roundId}>
    <div className="question-top">
      <div className="question-pills">
        <span className="pill strong">Soru {s.index + 1} / {s.total}</span>
        <span className="pill">{cat.emoji} {cat.label}</span>
        <span className={'pill difficulty-' + q.difficulty}>{difficultyLabel(q.difficulty)}</span>
      </div>
      <div className="progress-dots" aria-hidden="true">
        {Array.from({ length: s.total }, (_, i) => <i key={i} className={i < s.index ? 'done' : i === s.index ? 'current' : ''} />)}
      </div>
    </div>

    <div className="question-card glass">
      {revealed && <span className="reveal-label"><Check size={18} /> Doğru cevap açıklandı!</span>}
      <h1>{q.text}</h1>
    </div>

    {!revealed ? <Timer state={s} /> : <div className="fact-bar"><span>💡</span><p>{s.reveal!.fact}</p></div>}

    <div className={'host-options ' + (revealed ? 'revealed' : '')}>
      {q.options.map((option, i) => {
        const correct = !!s.reveal && s.reveal.correct === i;
        const count = s.reveal?.distribution[i] ?? 0;
        return <div key={i} className={'host-option answer-' + OPTIONS[i].color + (revealed ? (correct ? ' correct' : ' dimmed') : '')}>
          <span className="option-shape">{OPTIONS[i].shape}</span>
          <span className="option-text">{option}</span>
          {revealed && <div className="distribution">
            <div className="distribution-label">
              {correct && <span className="correct-check"><Check size={18} strokeWidth={3} /></span>}
              <strong>{count}</strong><small>oy</small>
            </div>
            <div className="distribution-track"><div style={{ width: (totalAnswers ? count / totalAnswers * 100 : 0) + '%' }} /></div>
          </div>}
        </div>;
      })}
    </div>

    <div className="question-bottom glass">
      <div className="answer-status">
        <span className="answer-status-icon">{revealed ? '🎯' : <Zap size={21} fill="currentColor" />}</span>
        <div>
          <strong>{revealed
            ? Object.values(s.reveal!.results).filter(r => r.correct).length + ' oyuncu doğru bildi!'
            : answeredCount + ' / ' + participants.length + ' oyuncu cevapladı'}</strong>
          <small>{revealed ? 'Birazdan ' + (s.index + 1 >= s.total ? 'podyuma' : 'puan tablosuna') + ' geçiyoruz…' : 'Herkes cevaplayınca süre hemen tamamlanır.'}</small>
        </div>
      </div>
      <div className="answer-players">
        {participants.map(p => {
          const done = s.answered[p.playerId] !== undefined;
          const result = s.reveal?.results[p.playerId];
          return <div key={p.playerId} className={'mini-player ' + (done ? 'done ' : '') + (!p.online ? 'is-offline' : '')} title={p.name}>
            <Avatar player={p} size="sm" />
            <span>{p.name}</span>
            {revealed
              ? <b className={result?.correct ? 'positive' : 'negative'}>{result?.correct ? '+' + formatScore(result.points) : '0'}</b>
              : done ? <i className="mini-check"><Check size={12} strokeWidth={3} /></i>
              : !p.online ? <WifiOff size={13} /> : null}
          </div>;
        })}
      </div>
      {revealed
        ? <button className="btn btn-light" onClick={() => c.next()}>{s.index + 1 >= s.total ? 'Podyuma geç' : 'Puan tablosu'} <ArrowRight size={18} /></button>
        : <button className="btn btn-ghost btn-sm" onClick={() => c.reveal()}>Cevabı göster</button>}
    </div>
  </section>;
}
