import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Delete, Mic, MicOff, Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import type { GameState } from '../types';
import { formatScore, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Confetti } from '../../components/ui';
import { WordBar, WordTimer } from './HostWords';
import { LingoAlphabet, LingoBoard, LingoReactions, lingoLetters } from './LingoBoard';
import { isDictionaryWord, resolveSpokenLingoWord } from './lingoVoiceParser';
import { useLingoVoice } from './useLingoVoice';
import { TURKISH_ALPHABET, lingoPoolFor, turkishUpper } from './lingoWords';
import { loadLingoDictionaries } from './lingoDictionary';
import { LINGO_STEAL_POINTS, type LingoStealAttempt } from './types';

const keyboard = [Array.from('ERTYUIOPĞÜ'), Array.from('ASDFGHJKLŞİ'), Array.from('ZCVBNMÖÇ')];

function playerName(s: GameState, id: string | null | undefined): string {
  return s.players.find(p => p.playerId === id)?.name ?? 'Oyuncu';
}

function isValid(s: GameState, word: string): boolean {
  const chars = Array.from(word);
  const length = s.words!.wordLength ?? 5;
  return chars.length === length && chars.every(c => TURKISH_ALPHABET.includes(c)) && chars[0] === s.words!.first &&
    (isDictionaryWord(word, length) || lingoPoolFor(length).some(w => w.word === word));
}

export function stealAttemptText(s: GameState, a: LingoStealAttempt): string {
  const name = playerName(s, a.playerId);
  if (a.result === 'correct') return '🎉 ' + name + ': ' + a.word;
  if (a.result === 'wrong') return '❌ Yanlış! ' + name + ': “' + a.word + '”';
  if (a.result === 'timeout') return '⌛ ' + name + ' süresinde cevap veremedi';
  if (a.result === 'passed') return '❌ ' + name + ': Bilmiyorum';
  return name + ' ayrıldı';
}

function StealAttempts({ s }: { s: GameState }) {
  const attempts = s.words?.steal?.attempts.filter(a => a.result !== 'correct') ?? [];
  if (!attempts.length) return null;
  return <div className="ls-attempts" aria-live="polite">
    {attempts.map(a => <span className="ls-attempt" key={a.playerId} data-testid="lingo-steal-wrong">{stealAttemptText(s, a)}</span>)}
  </div>;
}

export function HostStealBanner({ s }: { s: GameState }) {
  const w = s.words!;
  const steal = w.steal!;
  const answering = steal.phase === 'answering';
  const answerer = s.players.find(p => p.playerId === steal.playerId);
  return <div className={'lt-spotlight ls-banner ' + (answering ? 'answering' : '')} data-testid="lingo-steal-banner">
    <div className="lt-spotlight-person" role="status" aria-live="polite">
      <span className="wg-kicker">KELİME AVI · ÇALMA HAKKI · {steal.reason === 'timeout' ? 'SÜRE DOLDU' : '5 HAK BİTTİ'}</span>
      <h1>{answering ? '🔔 ' + (answerer?.avatar ?? '') + ' ' + (answerer?.name ?? 'Oyuncu') + ' cevaplıyor!' : '🚨 Çalma hakkı! İlk basan cevaplar'}</h1>
    </div>
    <div className="lt-spotlight-time">
      <div><strong>{w.first}</strong><span>harfiyle başlayan<br />{(w.wordLength ?? 5) + ' harfli kelime'}</span></div>
      <WordTimer s={s} />
    </div>
    <div className="lt-spotlight-bar"><WordBar s={s} /></div>
  </div>;
}

export function HostStealStatus({ s }: { s: GameState }) {
  const w = s.words!;
  const steal = w.steal!;
  return <div className="ls-host-status" data-testid="lingo-steal-status">
    <StealAttempts s={s} />
    <div className="ls-host-line">
      <div className="ls-chips">
        {steal.eligible.map(id => {
          const used = steal.attempts.some(a => a.playerId === id);
          const current = steal.playerId === id;
          return <span key={id} className={'ls-chip ' + (used ? 'used' : current ? 'current' : '')}>
            {used ? '✕ ' : current ? '🎙️ ' : '🔔 '}{playerName(s, id)}
          </span>;
        })}
      </div>
      <strong className="ls-reward">Doğru cevap +{formatScore(LINGO_STEAL_POINTS)}</strong>
    </div>
  </div>;
}

export function StealCelebration({ s }: { s: GameState }) {
  return s.words?.stage === 'turn' && s.words.steal?.winnerId ? <div className="ls-confetti"><Confetti /></div> : null;
}

export function HostStealWrong({ s }: { s: GameState }) {
  const last = s.words?.steal?.attempts.filter(a => a.result !== 'correct').slice(-1)[0];
  if (!last) return null;
  return <span className="ls-attempt" data-testid="lingo-steal-wrong">{stealAttemptText(s, last)}</span>;
}

export function PlayerSteal({ c, s, spectator }: { c: PlayerController; s: GameState; spectator: boolean }) {
  const w = s.words!;
  const steal = w.steal!;
  const id = c.session.player.playerId;
  const eliminated = !!w.elimination?.eliminatedIds.includes(id);
  const used = steal.attempts.find(a => a.playerId === id);
  const eligible = !spectator && !eliminated && id !== w.turn?.playerId && steal.eligible.includes(id) && !used;
  const mine = eligible && steal.phase === 'answering' && steal.playerId === id;
  const [buzzed, setBuzzed] = useState<number | null>(null);
  const buzzRef = useRef<number | null>(null);

  useEffect(() => {
    if (mine) {
      try { navigator.vibrate?.([60, 40, 60]); } catch { /* optional */ }
      sound.play('lock');
    }
  }, [mine]);

  useEffect(() => {
    if (buzzed === null) return;
    const t = window.setTimeout(() => {
      if (buzzRef.current === buzzed) {
        buzzRef.current = null;
        setBuzzed(null);
        c.request();
      }
    }, 2000);
    return () => window.clearTimeout(t);
  }, [buzzed, c]);

  const buzz = () => {
    if (!eligible || steal.phase !== 'open' || buzzRef.current === steal.seq) return;
    sound.unlock();
    sound.play('click');
    if (c.sendGame('lingo_steal_buzz', { seq: steal.seq, requestId: uid() })) {
      buzzRef.current = steal.seq;
      setBuzzed(steal.seq);
      try { navigator.vibrate?.(40); } catch { /* optional */ }
    }
  };

  const canBuzz = eligible && steal.phase === 'open';
  let message = '';
  if (eliminated) message = 'Elendin; bu turu izleyebilirsin.';
  else if (id === w.turn?.playerId) message = 'Bu kelimenin çalma hakkı diğer oyuncuların.';
  else if (used) message = 'Bu kelimedeki çalma hakkını kullandın.';
  else if (!eligible) message = 'Bu turda çalma hakkın yok.';
  else if (steal.phase === 'answering') message = '🔔 ' + playerName(s, steal.playerId) + ' ilk bastı ve cevaplıyor.';

  return <section className={'wg-player wg-lingo lt-phone ls-phone ' + (mine ? 'ls-answering' : '')} data-testid="lingo-steal-phone">
    <div className={'lt-phone-head glass ls-phone-head ' + (mine ? 'mine' : '')}>
      <div>
        <span className="wg-kicker">KELİME AVI · DOĞRU CEVAP +{LINGO_STEAL_POINTS}</span>
        <h2>{mine ? '🔔 Söz sende!' : '🚨 Çalma Hakkı'}</h2>
        <p>{mine ? 'Tek hakkın var. ' + w.first + ' ile başlayan kelimeyi söyle ya da yaz.' :
          steal.phase === 'answering' ? 'Cevap için 10 saniye' :
          canBuzz ? 'İlk basan cevaplar. Bu kelimede tek hakkın var.' :
          (steal.reason === 'timeout' ? 'Süre doldu!' : 'Deneme hakları bitti!')}</p>
      </div>
      <WordTimer s={s} offset={c.offset} compact />
    </div>
    <WordBar s={s} offset={c.offset} />

    {mine ? <StealAnswer key={s.roundId + ':' + steal.seq} c={c} s={s} /> : <>
      {canBuzz && <div className="ls-buzzer-wrap">
        <button type="button" className="ls-buzzer" data-testid="lingo-steal-buzzer"
          disabled={buzzed === steal.seq}
          onPointerDown={e => { if (e.button === 0 && e.isPrimary) buzz(); }}
          onClick={buzz}>
          <span aria-hidden="true">🔔</span>
          <b>{buzzed === steal.seq ? '…' : 'BAS!'}</b>
          <small>Cevabı ben söyleyeceğim</small>
        </button>
      </div>}
      {!canBuzz && <div className="ls-wait glass" role="status">{message}</div>}
      <StealAttempts s={s} />
      <LingoBoard s={s} animation={null} />
      {!canBuzz && <LingoAlphabet s={s} animation={null} compact />}
      {canBuzz && <PhoneClues s={s} />}
      {!canBuzz && <LingoReactions c={c} />}
    </>}
  </section>;
}

function PhoneClues({ s }: { s: GameState }) {
  const marks = lingoLetters(s);
  const groups = [
    { key: 'green', label: 'Doğru yerde' },
    { key: 'yellow', label: 'Kelimede var' },
    { key: 'gray', label: 'Yok' },
  ];
  return <div className="ls-clues">
    {groups.map(g => <div key={g.key}>
      <small>{g.label}</small>
      <div>{Object.entries(marks).filter(([, m]) => m === g.key).map(([ch]) => <span key={ch} className={g.key}>{ch}</span>)}</div>
    </div>)}
  </div>;
}

function StealAnswer({ c, s }: { c: PlayerController; s: GameState }) {
  const w = s.words!;
  const steal = w.steal!;
  const first = w.first;
  const wordLength = w.wordLength ?? 5;
  useEffect(() => { void loadLingoDictionaries(); }, []);
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const interim = useRef<number | undefined>(undefined);
  const interimWord = useRef('');
  const latest = useRef({ c, s });
  latest.current = { c, s };

  const waiting = pending !== null && !w.processed.includes(pending);
  if (!waiting && pendingRef.current && w.processed.includes(pendingRef.current)) pendingRef.current = null;

  const clearInterim = () => {
    window.clearTimeout(interim.current);
    interim.current = undefined;
    interimWord.current = '';
  };

  const change = (value: string) => {
    draftRef.current = value;
    setDraft(value);
  };

  const isWaiting = () => !!pendingRef.current && !latest.current.s.words?.processed.includes(pendingRef.current);

  const submit = (raw: string) => {
    const { c: controller, s: st } = latest.current;
    const sw = st.words!;
    const ss = sw.steal;
    if (sw.stage !== 'steal' || !ss || ss.phase !== 'answering' || ss.playerId !== controller.session.player.playerId || isWaiting()) return;
    clearInterim();
    const word = turkishUpper(raw.trim());
    const chars = Array.from(word);
    const need = sw.wordLength ?? 5;
    if (chars.length !== need) {
      setError(need + ' harfi tamamla. Çalma hakkın devam ediyor.');
      return;
    }
    if (chars[0] !== sw.first) {
      setError('“' + word + '” ' + sw.first + ' harfiyle başlamıyor. Tekrar dene, hakkın devam ediyor.');
      return;
    }
    if (!isValid(st, word)) {
      setError('“' + word + '” kelime listesinde yok. Tekrar dene, hakkın devam ediyor.');
      voiceRef.current?.discardCurrent();
      return;
    }
    const requestId = uid();
    if (!controller.sendGame('lingo_steal_answer', { text: word, seq: ss.seq, requestId })) {
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
      return;
    }
    pendingRef.current = requestId;
    setPending(requestId);
    setError('');
    voiceRef.current?.afterSubmit();
  };

  const onSpeech = (text: string, alternatives: string[], final: boolean) => {
    if (isWaiting()) return;
    const st = latest.current.s;
    const resolved = [text, ...alternatives].filter(Boolean).map(t => resolveSpokenLingoWord(t, first, latest.current.s.words?.wordLength ?? 5));
    if (!resolved.length || resolved.every(r => r.kind === 'empty')) return;
    if (resolved[0].kind === 'clear') {
      clearInterim();
      change('');
      setError('');
      return;
    }
    const candidates = resolved.filter(r => r.kind === 'word' && isValid(st, r.word));
    const pick = candidates.find(r => !r.snapped) ?? candidates[0];
    if (pick) {
      change(pick.word);
      setError('');
      if (final) {
        handlers.current.submit(pick.word);
      } else if (interimWord.current !== pick.word) {
        clearInterim();
        interimWord.current = pick.word;
        interim.current = window.setTimeout(() => handlers.current.submit(pick.word), 900);
      }
      return;
    }
    if (!final) return;
    if (interimWord.current) {
      handlers.current.submit(interimWord.current);
      return;
    }
    const other = resolved.find(r => r.kind === 'word');
    if (other) {
      change(other.word.startsWith(first) ? other.word : '');
      setError(other.word.startsWith(first)
        ? '“' + other.word + '” kelime listesinde yok. Tekrar dene, hakkın devam ediyor.'
        : '“' + other.word + '” ' + first + ' harfiyle başlamıyor. Tekrar dene, hakkın devam ediyor.');
    } else {
      setError('“' + text + '” anlaşılamadı. Tekrar söyle ya da yaz; hakkın devam ediyor.');
    }
  };

  const voice = useLingoVoice({ active: true, autoStart: true, onSpeech });
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const handlers = useRef({ submit, addLetter: (_: string) => {}, removeLetter: () => {} });

  const manual = (value: string) => {
    if (isWaiting()) return;
    clearInterim();
    change(value);
    setError('');
  };
  const addLetter = (letter: string) => {
    const current = draftRef.current || first;
    if (Array.from(current).length < wordLength) {
      sound.play('click');
      manual(current + letter);
    }
  };
  const removeLetter = () => {
    const current = Array.from(draftRef.current);
    manual(current.length > 1 ? current.slice(0, -1).join('') : '');
  };
  handlers.current = { submit, addLetter, removeLetter };

  useEffect(() => {
    if (!pending || waiting) return;
    setPending(null);
  }, [pending, waiting]);

  useEffect(() => {
    if (!pending) return;
    const t = window.setTimeout(() => {
      if (pendingRef.current === pending) {
        pendingRef.current = null;
        setPending(null);
        latest.current.c.request();
      }
    }, 3000);
    return () => window.clearTimeout(t);
  }, [pending]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        handlers.current.submit(draftRef.current);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlers.current.removeLetter();
      } else {
        const letter = turkishUpper(e.key);
        if (Array.from(e.key).length === 1 && TURKISH_ALPHABET.includes(letter)) handlers.current.addLetter(letter);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => window.clearTimeout(interim.current), []);

  const marks = lingoLetters(s);
  const shownError = error || (steal.feedback?.playerId === c.session.player.playerId ? steal.feedback.text : '') || voice.problem;

  const onInput = (raw: string) => {
    const value = Array.from(turkishUpper(raw)).filter(ch => TURKISH_ALPHABET.includes(ch)).join('');
    if (!value) { manual(''); return; }
    const suffix = value.startsWith(first) ? Array.from(value).slice(1).join('') : value;
    manual(suffix ? first + Array.from(suffix).slice(0, wordLength - 1).join('') : '');
  };

  const pass = () => {
    if (isWaiting()) return;
    voice.stop();
    const requestId = uid();
    if (c.sendGame('lingo_steal_pass', { seq: steal.seq, requestId })) {
      pendingRef.current = requestId;
      setPending(requestId);
    }
  };

  return <>
    <div className={'lt-voice glass ls-voice ' + (voice.listening ? 'listening' : '')}>
      <div className="lt-voice-row">
        <button type="button" className={'lt-mic ' + (voice.enabled ? 'on' : '')}
          onClick={voice.toggle} disabled={!voice.supported || waiting} aria-pressed={voice.enabled}>
          {voice.supported ? <Mic size={23} /> : <MicOff size={23} />}
          <span>{voice.enabled ? (voice.listening ? 'Dinliyorum… Durdur' : 'Mikrofon açılıyor…') : '🎙️ Sesli Söyle'}</span>
        </button>
        <button type="button" className="btn btn-ghost ls-pass" onClick={pass} disabled={waiting}>Bilmiyorum</button>
      </div>
      <div className={'lt-voice-status ' + (shownError ? 'error' : '')} aria-live="polite">
        {shownError || (waiting ? 'Cevabın gönderiliyor…' : 'Kelimeyi söyle, hemen gönderilsin. İstersen klavyeyle yaz.')}
      </div>
    </div>

    <form className="lg-input-form" onSubmit={(e: FormEvent) => { e.preventDefault(); submit(draftRef.current); }}>
      <input className="input lg-input" value={draft || first} onChange={e => onInput(e.target.value)}
        aria-label="Çalma cevabı" lang="tr" autoComplete="off" autoCorrect="off"
        autoCapitalize="characters" spellCheck={false} enterKeyHint="send" disabled={waiting} />
      <button type="submit" className="btn btn-primary" disabled={waiting || Array.from(draft).length !== wordLength}>
        <Send size={17} /> Gönder
      </button>
    </form>

    <div className="lg-keyboard lt-keyboard ls-keyboard" aria-label="Türkçe klavye">
      {keyboard.map((row, i) => <div className="lg-key-row" key={i}>
        {row.map(letter => <button type="button" key={letter} className={'lg-key ' + (marks[letter] ?? '')}
          data-letter={letter} disabled={waiting} onClick={() => addLetter(letter)} aria-label={letter}>{letter}</button>)}
        {i === 2 && <button type="button" className="lg-key lg-delete" disabled={waiting}
          onClick={removeLetter} aria-label="Son harfi sil"><Delete size={19} /></button>}
      </div>)}
    </div>
    <LingoBoard s={s} animation={null} />
  </>;
}
