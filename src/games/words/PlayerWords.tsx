import { Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PlayerController } from '../../lib/player';
import { formatScore, load, save, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { WordBar, WordTimer } from './HostWords';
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
  const response = w.responses[id];
  const key = 'aile-oyun:passa:' + s.code + ':' + id + ':' + s.roundId;
  const [text, setText] = useState(() => load<string>(key, 'session') ?? '');
  const [error, setError] = useState('');
  const { waiting, send } = usePending(c, s);
  const input = useRef<HTMLInputElement>(null);
  const active = w.stage === 'playing' && response?.status === 'thinking';
  const status = w.letters[w.letterIndex];

  const change = (value: string) => {
    setText(value);
    save(key, value, 'session');
    setError('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!active || waiting || !text.trim()) return;
    if (send('passa_answer', { text: text.trim() })) {
      window.clearTimeout(voiceTimer.current);
      voiceTimer.current = undefined;
      queuedVoice.current = null;
      change('');
    } else {
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
    }
  };

  const pass = () => {
    if (!active || waiting) return;
    if (send('passa_pass')) {
      window.clearTimeout(voiceTimer.current);
      voiceTimer.current = undefined;
      queuedVoice.current = null;
      change('');
    }
    else setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
  };

  const voiceState = useRef({ active, waiting, roundId: s.roundId });
  voiceState.current = { active, waiting, roundId: s.roundId };
  const voiceUsed = useRef(false);
  const voiceLocked = useRef(false);
  const lastVoice = useRef('');
  const lastVoiceAt = useRef(0);
  const voiceTimer = useRef<number | undefined>(undefined);
  const queuedVoice = useRef<string[] | null>(null);
  const [voiceNote, setVoiceNote] = useState('');

  const flushVoice = () => {
    window.clearTimeout(voiceTimer.current);
    voiceTimer.current = undefined;
    const transcripts = queuedVoice.current;
    queuedVoice.current = null;
    if (!transcripts || !voiceState.current.active) return;
    lastVoiceAt.current = Date.now();
    if (!c.sendGame('passa_voice', { transcripts, requestId: uid() })) {
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
    }
  };

  useEffect(() => () => window.clearTimeout(voiceTimer.current), []);

  const voice = usePassaVoice({
    voiceKey: 'aile-oyun:voice:' + s.code + ':' + id + ':' + s.gameNumber,
    active: active && !waiting,
    onTranscript: (spoken, alternatives, isFinal) => {
      if (!voiceState.current.active || voiceLocked.current) return true;
      change(spoken);
      voiceUsed.current = true;
      const signature = JSON.stringify(alternatives);
      if (signature !== lastVoice.current || isFinal && lastVoice.current !== signature + ':final') {
        lastVoice.current = isFinal ? signature + ':final' : signature;
        queuedVoice.current = alternatives;
        const elapsed = Date.now() - lastVoiceAt.current;
        if (isFinal || elapsed >= 200) flushVoice();
        else if (voiceTimer.current === undefined) {
          voiceTimer.current = window.setTimeout(() => flushVoice(), 200 - elapsed);
        }
      }
      setVoiceNote(isFinal ? 'Doğruysa hemen gönderilir. Yanlış anlaşıldıysa tekrar söyle veya “Gönder”e dokun.' : '');
      return false;
    },
  });

  const responseStatus = response?.status;
  useEffect(() => {
    if (responseStatus && responseStatus !== 'thinking') {
      voiceLocked.current = true;
      window.clearTimeout(voiceTimer.current);
      queuedVoice.current = null;
      if (responseStatus === 'correct' && voiceUsed.current) sound.play('chime');
    }
  }, [responseStatus]);

  const voiceControl = <div className={'pp-voice ' + (voice.enabled ? 'on ' : '') + (voice.listening ? 'listening' : '')}>
    <button type="button" className="pp-mic" onClick={voice.toggle}
      disabled={!voice.supported} aria-pressed={voice.enabled}
      aria-label={voice.enabled ? 'Sesli Mod Açık — mikrofonu kapat' : '🎙️ Sesli Cevap'}>
      <span className="pp-mic-icon" aria-hidden="true">🎙️</span>
      <span className="pp-mic-copy">
        <strong>{voice.enabled ? 'Sesli Mod Açık' : 'Sesli Cevap'}</strong>
        <small>{voice.enabled
          ? (voice.listening ? 'Dinliyorum... Cevabı söyle veya “Pas” de' : active ? 'Mikrofon hazırlanıyor…' : 'Sonraki harfte otomatik dinleyecek')
          : 'Dokun, Türkçe söyle; doğru cevap hemen gönderilsin'}</small>
      </span>
      {voice.enabled && <span className="pp-mic-stop">Kapat</span>}
    </button>
    {voice.problem && <p className="pp-voice-note" role="status">{voice.problem}</p>}
    {!voice.problem && voice.enabled && active && voiceNote && <p className="pp-voice-note" aria-live="polite">{voiceNote}</p>}
  </div>;

  return <section className="wg-player wg-passa animate-in">
    <div className="wg-player-top">
      <div><span className="wg-kicker">HARF ÇEMBERİ</span><strong>{w.pass}. tur · 26 harf</strong></div>
      {w.stage === 'playing' && <WordTimer s={s} offset={c.offset} compact />}
    </div>
    {w.stage === 'playing' && <WordBar s={s} offset={c.offset} />}

    <div className="pp-phone-card glass">
      <div className={'pp-phone-letter ' + (w.stage === 'result' ? status : 'active')}>{w.first}</div>
      <p>{w.clue}</p>
    </div>

    {w.stage === 'result' ? <div className={'wg-player-result glass ' + (response?.status === 'correct' ? 'success' : '')}>
      <div className="wg-result-emoji">{status === 'correct' ? '🎉' : status === 'passed' ? '⏭️' : '💡'}</div>
      {status === 'passed' ? <>
        <h2>Pas geçildi!</h2>
        <p className="muted">Bu harf ikinci turda tekrar gelecek.</p>
      </> : <>
        <span className="wg-kicker">DOĞRU CEVAP</span>
        <h1 className="pp-phone-answer">{w.answer}</h1>
      </>}
      {response?.status === 'correct' && <div className="wg-points">+{formatScore(response.points)} <small>puan</small></div>}
    </div> : active ? <div className="pp-phone-answer-area">
      <form onSubmit={submit}>
        <input ref={input} className="input pp-input" value={text} onChange={e => change(e.target.value)}
          placeholder={w.first + ' ile başlayan cevabın…'} aria-label="Harf Çemberi cevabı"
          lang="tr" maxLength={80} autoComplete="off" autoCorrect="off" autoCapitalize="characters"
          spellCheck={false} enterKeyHint="send" />
        {voiceControl}
        <div className="pp-phone-buttons">
          <button type="submit" className="btn btn-primary" disabled={waiting || !text.trim()}><Send size={18} /> Gönder</button>
          <button type="button" className="btn pp-pass-btn" disabled={waiting} onClick={pass}>Pas ⏭️</button>
        </div>
      </form>
      <div className={'wg-feedback ' + (response?.wrong || error ? 'error' : '')} aria-live="polite">
        {error || (waiting ? 'Gönderiliyor…' : response?.feedback || 'Hızlı cevap ver, daha çok puan kazan!')}
      </div>
    </div> : <div className={'wg-player-result glass ' + (response?.status === 'correct' ? 'success' : '')}>
      <div className="wg-result-emoji">{response?.status === 'correct' ? '🎉' : '⏭️'}</div>
      <h2>{response?.status === 'correct' ? 'Doğru bildin!' : 'Pas dedin!'}</h2>
      {response?.status === 'correct' && <div className="wg-points">+{formatScore(response.points)} <small>puan</small></div>}
      <p className="muted">Diğer oyuncular bekleniyor.</p>
    </div>}

    {!active && voice.enabled && voiceControl}

    <div className="glass wg-board pp-phone-board">
      <h3>🏆 Puan durumu</h3>
      <Leaderboard state={s} me={id} limit={4} />
    </div>
  </section>;
}
