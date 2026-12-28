import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Delete, Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import { formatScore, load, save, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { markLabels, WordBar, WordTimer } from './HostWords';
import { animatedMark, LingoReveal, LingoSpellingButton, useLingoAudioLifecycle, useLingoGuessAnimation } from './LingoReveal';
import { primeLingoSpeech } from './lingoAudio';
import type { TileMark } from './types';
import { EliminationBanner, LingoSpectator } from './Elimination';
import { usePassaVoice } from './usePassaVoice';

interface LocalLingo {
  suffix: string;
  guesses: string[];
  attempt?: number;
}

const keyboard = [
  Array.from('ERTYUIOPĞÜ'),
  Array.from('ASDFGHJKLŞİ'),
  Array.from('ZCVBNMÖÇ'),
];

function clean(text: string): string {
  return Array.from(turkishUpper(text)).filter(ch => TURKISH_ALPHABET.includes(ch)).join('');
}

export function PlayerWords({ c, s }: { c: PlayerController; s: GameState }) {
  useLingoAudioLifecycle(s);
  const w = s.words;
  if (!w) return null;
  const id = c.session.player.playerId;
  if (w.elimination && (w.elimination.eliminatedIds.includes(id) || !w.elimination.contestants.includes(id))) {
    return <LingoSpectator c={c} s={s} />;
  }
  if (!s.participants.includes(id) && w.stage === 'playing') {
    return <div className="player-center glass inset-message">
      <div className="big-status-emoji">🎟️</div>
      <h2>Aramıza hoş geldin!</h2>
      <p>Bir sonraki turda sen de oynayabileceksin.</p>
    </div>;
  }
  return w.kind === 'lingo'
    ? <PlayerLingo key={s.roundId} c={c} s={s} />
    : <PlayerPassa key={s.roundId} c={c} s={s} />;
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

function PlayerLingo({ c, s }: { c: PlayerController; s: GameState }) {
  const w = s.words!;
  const id = c.session.player.playerId;
  const progress = w.lingo[id];
  const key = 'aile-oyun:lingo:' + s.code + ':' + id + ':' + s.roundId;
  const [local, setLocal] = useState<LocalLingo>(() => {
    const saved = load<LocalLingo>(key) ?? { suffix: '', guesses: [] };
    if (saved.attempt !== undefined && saved.attempt !== (progress?.guesses.length ?? 0)) {
      return { ...saved, suffix: '', attempt: progress?.guesses.length ?? 0 };
    }
    return saved;
  });
  const localRef = useRef(local);
  const [error, setError] = useState('');
  const { waiting, send } = usePending(c, s);
  const guesses = progress?.guesses ?? [];
  const active = w.stage === 'playing' && progress?.status === 'playing';
  const first = w.first;
  const animation = useLingoGuessAnimation(s, { playerId: id, localGuesses: () => localRef.current.guesses });

  const update = (next: LocalLingo) => {
    localRef.current = next;
    setLocal(next);
    save(key, next);
  };

  // Clear the draft once the host has accepted the submitted guess.
  const count = guesses.length;
  const previousCount = useRef(count);
  useEffect(() => {
    if (count !== previousCount.current) {
      previousCount.current = count;
      update({ ...localRef.current, suffix: '' });
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const setSuffix = (suffix: string) => {
    if (!active || waiting) return;
    update({ ...localRef.current, suffix: Array.from(suffix).slice(0, 4).join(''), attempt: count });
    setError('');
  };

  const addLetter = (letter: string) => {
    const current = localRef.current.suffix;
    if (Array.from(current).length < 4) {
      sound.play('click');
      setSuffix(current + letter);
    }
  };

  const removeLetter = () => {
    setSuffix(Array.from(localRef.current.suffix).slice(0, -1).join(''));
  };

  const submit = () => {
    if (!active || waiting) return;
    const word = first + localRef.current.suffix;
    if (Array.from(word).length !== 5) {
      setError('Tahminini göndermek için 5 harfi tamamla.');
      return;
    }
    if (localRef.current.guesses.slice(0, count).includes(word)) {
      setError('Bu kelimeyi zaten denedin. Başka bir kelime yaz!');
      return;
    }
    const nextGuesses = localRef.current.guesses.slice(0, count);
    nextGuesses[count] = word;
    update({ ...localRef.current, guesses: nextGuesses });
    primeLingoSpeech();
    if (!send('lingo_guess', { text: word, attempt: count })) {
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
    }
  };

  const handlers = useRef({ addLetter, removeLetter, submit });
  handlers.current = { addLetter, removeLetter, submit };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        handlers.current.submit();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlers.current.removeLetter();
      } else {
        const letter = clean(e.key);
        if (Array.from(e.key).length === 1 && letter) handlers.current.addLetter(letter);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const keyboardMarks: Record<string, TileMark> = { [first]: 'green' };
  const priority: Record<TileMark, number> = { gray: 1, yellow: 2, green: 3 };
  guesses.forEach((g, row) => {
    const word = Array.from(local.guesses[row] ?? '');
    g.marks.forEach((mark, col) => {
      const ch = word[col];
      if (!ch) return;
      const old = keyboardMarks[ch];
      if (!old || priority[mark] > priority[old]) keyboardMarks[ch] = mark;
    });
  });

  const onInput = (raw: string) => {
    const value = clean(raw);
    if (!value) {
      setSuffix('');
      return;
    }
    if (value.startsWith(first)) {
      setSuffix(Array.from(value).slice(1).join(''));
    } else {
      // Allow typing only the remaining letters after clearing the field.
      setSuffix(value);
    }
  };

  if (w.stage === 'result') {
    return <section className="wg-player wg-lingo animate-in">
      {w.elimination && <EliminationBanner s={s} compact />}
      <div className="wg-player-result glass">
        <span className="wg-kicker">{w.elimination ? (w.elimination.championId === id ? '🏆 ŞAMPİYON SENSİN!' : '✅ SONRAKİ ETABA GEÇTİN') + ' · ' : 'TUR ÖZETİ · '}{w.round} / {w.total}</span>
        <div className="wg-result-emoji">{progress?.status === 'solved' ? '🎉' : '💡'}</div>
        <h1>{progress?.status === 'solved' ? 'Harika, bildin!' : 'Kelime ortaya çıktı!'}</h1>
        <LingoReveal s={s} small />
        <div className="wg-points">+{formatScore(progress?.points ?? 0)} <small>puan</small></div>
        {progress?.status === 'solved' && <p className="muted">{progress.base} temel puan + {progress.bonus} hız bonusu</p>}
      </div>
      <div className="glass wg-board"><h3>🏆 Puan durumu</h3><Leaderboard state={s} me={id} limit={5} /></div>
    </section>;
  }

  return <section className="wg-player wg-lingo">
    <div className="wg-player-top">
      <div><span className="wg-kicker">{w.elimination ? 'LINGO · ELEME MODU' : 'LINGO'}</span><strong>{w.elimination ? 'Etap ' : 'Kelime '}{w.round} / {w.total}</strong></div>
      <span className="pill">{Math.max(0, 5 - count)} hak</span>
      <WordTimer s={s} offset={c.offset} compact />
    </div>
    <WordBar s={s} offset={c.offset} />

    <div className="lg-grid" aria-label="Lingo tahmin tablosu">
      {Array.from({ length: 5 }, (_, row) => {
        const guess = guesses[row];
        const current = row === count && active;
        const letters = guess ? Array.from(local.guesses[row] ?? '') : current ? Array.from(first + local.suffix) : [];
        return <div className={'lg-row ' + (current ? 'current' : '')} key={row} data-row={row}>
          {Array.from({ length: 5 }, (_, col) => {
            const { mark, className } = animatedMark(guess?.marks[col], animation, id, row, col);
            const ch = letters[col] ?? '';
            return <span key={col}
              className={'lg-tile ' + (mark ?? (ch ? 'filled' : '')) + (current && col === 0 ? ' lg-fixed' : '') + className}
              aria-label={mark ? (ch || 'Harf') + ': ' + markLabels[mark] : ch || 'Boş'}>
              {ch}
            </span>;
          })}
        </div>;
      })}
    </div>
    <div className="lg-phone-spelling"><LingoSpellingButton /></div>

    {active ? <>
      <form className="lg-input-form" onSubmit={(e: FormEvent) => { e.preventDefault(); submit(); }}>
        <input className="input lg-input" value={first + local.suffix}
          onChange={e => onInput(e.target.value)}
          aria-label="Lingo kelimesi" lang="tr" autoComplete="off" autoCorrect="off"
          autoCapitalize="characters" spellCheck={false} enterKeyHint="send"
          disabled={waiting} />
        <button type="submit" className="btn btn-primary" disabled={waiting || Array.from(local.suffix).length !== 4}>
          <Send size={17} /> Gönder
        </button>
      </form>
      <div className={'wg-feedback ' + (error ? 'error' : '')} aria-live="polite">
        {error || (waiting ? 'Tahminin gönderiliyor…' : 'Telefonunun klavyesiyle yaz veya harflere dokun.')}
      </div>
      <div className="lg-keyboard" aria-label="Türkçe klavye">
        {keyboard.map((row, i) => <div className="lg-key-row" key={i}>
          {row.map(letter => <button type="button" key={letter}
            className={'lg-key ' + (keyboardMarks[letter] ?? '')}
            disabled={waiting} onClick={() => addLetter(letter)}
            aria-label={letter}>{letter}</button>)}
          {i === 2 && <button type="button" className="lg-key lg-delete" disabled={waiting}
            onClick={removeLetter} aria-label="Son harfi sil"><Delete size={19} /></button>}
        </div>)}
      </div>
    </> : <div className={'wg-player-result glass ' + (progress?.status === 'solved' ? 'success' : '')}>
      <div className="wg-result-emoji">{progress?.status === 'solved' ? '🎉' : '💪'}</div>
      <h2>{progress?.status === 'solved' ? count + '. denemede bildin!' : 'Deneme hakların bitti!'}</h2>
      {progress?.status === 'solved' && <div className="wg-points">+{formatScore(progress.points)} <small>puan</small></div>}
      <p className="muted">Diğer oyuncuların tamamlaması bekleniyor.</p>
    </div>}
  </section>;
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
      <div><span className="wg-kicker">PASSAPAROLA</span><strong>{w.pass}. tur · 26 harf</strong></div>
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
          placeholder={w.first + ' ile başlayan cevabın…'} aria-label="Passaparola cevabı"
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
