import { Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PlayerController } from '../../lib/player';
import { load, save, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import type { PassaRun } from './types';
import { WHEEL_LETTERS } from './passaparolaClues';
import { useLingoAudioLifecycle } from './LingoReveal';
import { PlayerLingo } from './PlayerLingo';
import { LingoSpectator } from './Elimination';
import { usePassaVoice } from './usePassaVoice';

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
  const active = !!run && !run.done && w.stage === 'playing';
  const seq = run?.seq ?? 0;

  const change = (value: string) => {
    setText(value);
    save(key, value, 'session');
    setError('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!active || waiting || !text.trim()) return;
    if (send('passa_answer', { text: text.trim(), seq })) {
      change('');
      rememberUtterance(text.trim());
    } else setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
  };

  const pass = () => {
    if (!active || waiting) return;
    if (send('passa_pass', { seq })) {
      change('');
      rememberUtterance('pas');
    } else setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
  };

  const questionSeq = useRef(seq);
  const questionChangedAt = useRef(Date.now());
  const utteranceStartedAt = useRef(0);
  const previousSpoken = useRef('');
  const lastFeedback = useRef('');

  const rememberUtterance = (value: string) => {
    previousSpoken.current = value;
  };

  useEffect(() => {
    if (questionSeq.current !== seq) {
      questionSeq.current = seq;
      questionChangedAt.current = Date.now();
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

  const voice = usePassaVoice({
    voiceKey: 'aile-oyun:voice:' + s.code + ':' + id + ':' + s.gameNumber,
    active,
    onTranscript: (spoken, alternatives, isFinal) => {
      if (!active) return false;
      if (!utteranceStartedAt.current) utteranceStartedAt.current = Date.now();
      if (!isFinal) {
        change(spoken);
        return false;
      }
      const started = utteranceStartedAt.current || Date.now();
      utteranceStartedAt.current = 0;
      const tail = started < questionChangedAt.current
        || (Date.now() - questionChangedAt.current < 900 && sameSpoken(spoken, previousSpoken.current));
      if (tail) return false;
      previousSpoken.current = spoken;
      change(spoken);
      if (!c.sendGame('passa_voice', { transcripts: alternatives, final: true, seq: questionSeq.current, requestId: uid() })) {
        setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
      }
      return false;
    },
  });

  if (!run) return <div className="player-center glass inset-message"><h2>Harf Çemberi hazırlanıyor…</h2></div>;

  const voiceControl = <div className={'pp-voice ' + (voice.enabled ? 'on ' : '') + (voice.listening ? 'listening' : '')}>
    <button type="button" className="pp-mic" onClick={voice.toggle}
      disabled={!voice.supported} aria-pressed={voice.enabled}
      aria-label={voice.enabled ? 'Sesli Mod Açık — mikrofonu kapat' : '🎙️ Sesli Cevap'}>
      <span className="pp-mic-icon" aria-hidden="true">🎙️</span>
      <span className="pp-mic-copy">
        <strong>{voice.enabled ? 'Sesli Mod Açık' : 'Sesli Cevap'}</strong>
        <small>{voice.enabled
          ? (voice.listening ? 'Dinliyorum... Cevabı söyle veya “Pas” de' : active ? 'Mikrofon hazırlanıyor…' : 'Süren doldu')
          : 'Dokun, Türkçe söyle; cevap hemen değerlendirilir'}</small>
      </span>
      {voice.enabled && <span className="pp-mic-stop">Kapat</span>}
    </button>
    {voice.problem && <p className="pp-voice-note" role="status">{voice.problem}</p>}
  </div>;

  return <section className="wg-player wg-passa animate-in">
    <div className="wg-player-top">
      <div><span className="wg-kicker">HARF ÇEMBERİ</span><strong>{run.pass}. tur · {run.correct} doğru</strong></div>
      <PassaPhoneClock run={run} offset={c.offset} />
    </div>

    <div className="pp-phone-wheel" aria-hidden="false">
      {WHEEL_LETTERS.map((letter, i) => {
        const st = run.letters[i];
        const current = i === run.letterIndex && !run.done;
        return <span key={letter} className={'pp-phone-chip ' + st + (current ? ' active' : '')}>{letter}</span>;
      })}
    </div>

    {run.feedback && <div className={'pp-phone-feedback ' + run.feedbackKind} aria-live="assertive">{run.feedback}</div>}

    {run.done ? <div className="wg-player-result glass">
      <div className="wg-result-emoji">🏁</div>
      <h2>{run.feedbackKind === 'done' || run.remainingMs === 0 ? 'Süre doldu!' : 'Çember tamamlandı!'}</h2>
      <p className="muted">{run.correct} doğru cevap. Diğer oyuncular bekleniyor.</p>
    </div> : <>
      <div className="pp-phone-card glass">
        <div className="pp-phone-letter active">{run.first}</div>
        <p>{run.clue}</p>
      </div>
      <div className="pp-phone-answer-area">
        <form onSubmit={submit}>
          <input className="input pp-input" value={text} onChange={e => change(e.target.value)}
            placeholder={run.first + ' ile başlayan cevabın…'} aria-label="Harf Çemberi cevabı"
            lang="tr" maxLength={80} autoComplete="off" autoCorrect="off" autoCapitalize="characters"
            spellCheck={false} enterKeyHint="send" />
          {voiceControl}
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

function sameSpoken(a: string, b: string) {
  const norm = (v: string) => v.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const x = norm(a), y = norm(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}

function PassaPhoneClock({ run, offset }: { run: PassaRun; offset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);
  const remaining = run.done ? run.remainingMs : Math.max(0, run.endsAt - (now + offset));
  const sec = Math.ceil(remaining / 1000);
  return <div className={'pp-total-clock compact ' + (sec <= 10 && !run.done ? 'urgent' : '')} role="timer" aria-label={sec + ' saniye kaldı'}>
    <span className="pp-total-label">Kalan süre</span>
    <strong>{sec}</strong><small>sn</small>
  </div>;
}
