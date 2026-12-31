import { Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PlayerController } from '../../lib/player';
import { load, save, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import type { PassaRun } from './types';
import { PassaWheel } from './HostWords';
import { useLingoAudioLifecycle } from './LingoReveal';
import { PlayerLingo } from './PlayerLingo';
import { LingoSpectator } from './Elimination';
import { PassaPushToTalk } from './PassaPushToTalk';
import { passaPlayerName, passaTurnLabel } from './passaTurns';

export function PlayerWords({ c, s }: { c: PlayerController; s: GameState }) {
  useLingoAudioLifecycle(s);
  const w = s.words;
  if (!w) return null;
  const id = c.session.player.playerId;
  if (w.elimination && (w.elimination.eliminatedIds.includes(id) || !w.elimination.contestants.includes(id))) {
    return <LingoSpectator c={c} s={s} />;
  }
  if (w.kind === 'lingo') {
    return <PlayerLingo c={c} s={s} />;
  }
  if (!s.participants.includes(id) && w.stage === 'playing') {
    return <div className="player-center glass inset-message">
      <div className="big-status-emoji">🎟️</div>
      <h2>Aramıza hoş geldin!</h2>
      <p>Bir sonraki turda sen de oynayabileceksin.</p>
    </div>;
  }
  return <PlayerPassa key={s.roundId} c={c} s={s} />;
}

function usePending(c: PlayerController, s: GameState) {
  const [pending, setPending] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const processed = s.words?.processed ?? [];
  const waiting = pending !== null && !processed.includes(pending);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const send = (event: string, data: Record<string, unknown> = {}) => {
    if (waiting) return false;
    const requestId = uid();
    if (!c.sendGame(event, { ...data, requestId })) return false;
    setPending(requestId);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setPending(null);
      c.request();
    }, 3000);
    return true;
  };
  return { waiting, send };
}

function PlayerPassa({ c, s }: { c: PlayerController; s: GameState }) {
  const w = s.words!;
  const id = c.session.player.playerId;
  const run = w.passaRuns?.[id];
  const key = 'aile-oyun:passa:' + s.code + ':' + id + ':' + s.roundId;
  const [text, setText] = useState(() => load<string>(key, 'session') ?? '');
  const [error, setError] = useState('');
  const { waiting, send } = usePending(c, s);
  const turn = w.passaTurn;
  const myTurn = !turn || turn.playerId === id;
  const active = !!run && !run.done && w.stage === 'playing' && myTurn && !turn?.handover && !run.paused;
  const seq = run?.seq ?? 0;

  const change = (value: string) => {
    setText(value);
    save(key, value, 'session');
    setError('');
  };

  const cancelVoice = useRef<(() => void) | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!active || waiting || !text.trim()) return;
    cancelVoice.current?.();
    if (send('passa_answer', { text: text.trim(), seq })) {
      change('');
    } else setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
  };

  const pass = () => {
    if (!active || waiting) return;
    cancelVoice.current?.();
    if (send('passa_pass', { seq })) {
      change('');
    } else setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
  };

  const questionSeq = useRef(seq);
  const lastFeedback = useRef('');

  useEffect(() => {
    if (questionSeq.current !== seq) {
      questionSeq.current = seq;
      change('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);

  useEffect(() => {
    if (!run?.feedbackId || run.feedbackId === lastFeedback.current) return;
    lastFeedback.current = run.feedbackId;
    if (run.feedbackKind === 'wrong') sound.play('wrong');
    else if (run.feedbackKind === 'correct') sound.play('correct');
    else if (run.feedbackKind === 'pass') sound.play('click');
  }, [run?.feedbackId, run?.feedbackKind]);

  if (!run) return <div className="player-center glass inset-message"><h2>Harf Çemberi hazırlanıyor…</h2></div>;

  const voiceControl = <PassaPushToTalk
    active={active} blocked={waiting} seq={seq} cancelRef={cancelVoice}
    onTranscript={(transcripts, spokenSeq) => {
      if (!active || spokenSeq !== seq) return false;
      if (c.sendGame('passa_voice', { transcripts, final: true, seq: spokenSeq, requestId: uid(), ...(turn ? { turn: turn.number } : {}) })) {
        setError('');
        return true;
      }
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
      return false;
    }} />;

  return <section className="wg-player wg-passa animate-in">
    <div className="wg-player-top">
      <div><span className="wg-kicker">HARF ÇEMBERİ</span><strong>{run.pass}. tur · {run.correct} doğru</strong></div>
      <PassaPhoneClock run={run} offset={c.offset} />
    </div>

    {turn && <div className={'pp-turn-banner phone' + (turn.handover ? ' handover' : '') + (myTurn ? ' mine' : '')} role="status" aria-live="polite">
      <div>
        <strong>{passaTurnLabel(passaPlayerName(s, turn.playerId))}{turn.handover ? '!' : ''}</strong>
        <small>{myTurn
          ? (turn.handover ? 'Sıra sende! Hazırlan, süren birazdan başlıyor…' : 'Sıra sende · Doğru bilirsen devam edersin')
          : run.done ? 'Oyunun bitti, diğer oyuncuları izliyorsun'
          : 'Sıranı bekle · Süren duraklatıldı'}</small>
      </div>
    </div>}

    <div className="pp-phone-circle">
      <PassaWheel run={run} showClue={false} />
    </div>

    {run.feedback && (!turn || myTurn) && <div className={'pp-phone-feedback ' + run.feedbackKind} aria-live="assertive">{run.feedback}</div>}

    {run.done ? <div className="wg-player-result glass">
      <div className="wg-result-emoji">🏁</div>
      <h2>{run.feedbackKind === 'done' || run.remainingMs === 0 ? 'Süre doldu!' : 'Çember tamamlandı!'}</h2>
      <p className="muted">{run.correct} doğru cevap. Diğer oyuncular bekleniyor.</p>
    </div> : turn && !myTurn ? <div className="glass pp-phone-card pp-waiting">
      <h2>Senin çemberin bekliyor</h2>
      <div className="pp-waiting-stats">
        <span><b>{run.correct}</b>Doğru</span>
        <span><b>{run.letters.filter(l => l === 'passed').length}</b>Pas</span>
        <span><b>{run.letters.filter(l => l === 'missed').length}</b>Yanlış</span>
      </div>
      <p>Sıra sana gelince {run.first} harfiyle kaldığın yerden devam edeceksin.</p>
      <PlayerTurnLatest s={s} />
    </div> : turn?.handover ? <div className="glass pp-phone-card pp-waiting">
      <h2>Hazır mısın?</h2>
      <p>Sıra sana geldi. Süren başlayınca cevabını verebilirsin.</p>
      <PlayerTurnLatest s={s} />
    </div> : <>
      <div className="pp-phone-card glass pp-phone-clue-only">
        <p>{run.clue}</p>
      </div>
      <div className="pp-phone-answer-area">
        <form onSubmit={submit}>
          {voiceControl}
          <input className="input pp-input pp-ptt-input" value={text}
            onFocus={() => cancelVoice.current?.()}
            onChange={e => { cancelVoice.current?.(); change(e.target.value); }}
            placeholder={run.first + ' ile başlayan cevabın…'} aria-label="Harf Çemberi cevabı"
            lang="tr" maxLength={80} autoComplete="off" autoCorrect="off" autoCapitalize="characters"
            spellCheck={false} enterKeyHint="send" />
          <div className="pp-phone-buttons">
            <button type="submit" className="btn btn-primary" disabled={waiting || !text.trim()}><Send size={18} /> Gönder</button>
            <button type="button" className="btn pp-pass-btn" disabled={waiting} onClick={pass}>Pas ⏭️</button>
          </div>
        </form>
        {error && <div className="wg-feedback error" aria-live="polite">{error}</div>}
      </div>
    </>}

    <div className="glass wg-board pp-phone-board">
      <h3>🏆 Puan durumu</h3>
      <Leaderboard state={s} me={id} limit={4} />
    </div>
  </section>;
}

function PlayerTurnLatest({ s }: { s: GameState }) {
  const latest = s.words?.passaTurn?.latest;
  if (!latest) return null;
  // Watching players only see the result, never the answer itself.
  const result = latest.feedbackKind === 'correct' ? 'Doğru bildi!'
    : latest.feedbackKind === 'wrong' ? 'Yanlış cevap verdi.'
    : latest.feedbackKind === 'pass' ? 'Pas dedi.'
    : latest.feedbackKind === 'done' ? 'Sırasını tamamladı.' : '';
  if (!result) return null;
  return <div className={'pp-turns-note ' + latest.feedbackKind}><b>{latest.name}:</b> {result}</div>;
}

function PassaPhoneClock({ run, offset }: { run: PassaRun; offset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);
  const remaining = run.done || run.paused ? run.remainingMs : Math.max(0, run.endsAt - (now + offset));
  const sec = Math.ceil(remaining / 1000);
  return <div className={'pp-total-clock compact ' + (sec <= 10 && !run.done ? 'urgent' : '')} role="timer" aria-label={sec + ' saniye kaldı'}>
    <span className="pp-total-label">{run.paused && !run.done ? 'Duraklatıldı' : 'Kalan süre'}</span>
    <strong>{sec}</strong><small>sn</small>
  </div>;
}
