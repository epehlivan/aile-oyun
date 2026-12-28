import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Delete, Eraser, Mic, MicOff, Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import { formatScore, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { WordBar, WordTimer } from './HostWords';
import { LingoAlphabet, LingoBoard, LingoReactions, lingoLetters, turnMessage, useLingoBoardAnimation } from './LingoBoard';
import { analyzeLingoVoice, type ParsedLingoVoice } from './lingoVoiceParser';
import { useLingoVoice } from './useLingoVoice';
import { EliminationBanner } from './Elimination';

const keyboard = [
  Array.from('ERTYUIOPĞÜ'),
  Array.from('ASDFGHJKLŞİ'),
  Array.from('ZCVBNMÖÇ'),
];

function clean(text: string): string {
  return Array.from(turkishUpper(text)).filter(ch => TURKISH_ALPHABET.includes(ch)).join('');
}

interface Draft {
  text: string;
  // A whole word followed by a separate spelling segment.
  word: string | null;
  spelled: string;
}
const emptyDraft = (): Draft => ({ text: '', word: null, spelled: '' });

function mergeSpeech(base: Draft, parsed: ParsedLingoVoice, first: string): Draft {
  if (parsed.kind === 'clear') return emptyDraft();
  if (parsed.kind === 'empty' || parsed.kind === 'unknown') return base;
  if (parsed.kind === 'word' || parsed.kind === 'combined') {
    return { text: parsed.text, word: parsed.text, spelled: parsed.spelling };
  }

  // The contestant said the word, paused, and is now spelling it.
  if (base.word) {
    const spelled = Array.from(base.spelled + parsed.spelling).slice(0, 5).join('');
    if (Array.from(spelled).length === 5) return { text: spelled, word: spelled, spelled };
    return { ...base, spelled };
  }

  let text = base.text;
  let incoming = parsed.spelling;
  if (!text) {
    if (incoming.startsWith(first)) {
      text = incoming;
      incoming = '';
    } else {
      // The first letter is already given, so the player may spell only the remaining letters.
      text = first + incoming;
      incoming = '';
    }
  }
  text = Array.from(text + incoming).slice(0, 5).join('');
  return { text, word: null, spelled: '' };
}

let draftCounter = 0;
function nextSeq() {
  draftCounter = Math.max(draftCounter + 1, Date.now() * 1000);
  return draftCounter;
}

export function PlayerLingo({ c, s, spectator = false }: { c: PlayerController; s: GameState; spectator?: boolean }) {
  const w = s.words!;
  const id = c.session.player.playerId;
  const turn = w.turn;

  if (w.stage === 'result') {
    const mine = w.lingo[id];
    const e = w.elimination;
    return <section className={'wg-player wg-lingo animate-in ' + (spectator ? 'lg-spectator' : '')}>
      {spectator && <div className="lt-phone-head glass"><div><span className="wg-kicker">👀 İZLEYİCİ MODU</span><h2>Harika yarıştın! 👏</h2></div></div>}
      {e && <EliminationBanner s={s} compact />}
      <div className="lt-phone-head glass">
        <div>
          <span className="wg-kicker">{w.round}. ETAP / {w.total}</span>
          <h2>Etap Özeti</h2>
        </div>
        {!spectator && <div className="wg-points">+{formatScore(mine?.points ?? 0)} <small>puan</small></div>}
      </div>
      <div className="lt-phone-summary glass">
        {(turn?.order ?? s.participants).map(pid => {
          const p = s.players.find(x => x.playerId === pid);
          const r = w.lingo[pid];
          if (!p) return null;
          return <div key={pid}>
            <span>{p.avatar} <strong>{p.name}</strong></span>
            <b>{r?.answer ?? w.answer}</b>
            <small>{r?.status === 'solved' ? '+' + formatScore(r.points) : '0'}</small>
          </div>;
        })}
      </div>
      <div className="glass wg-board"><h3>🏆 Puan durumu</h3><Leaderboard state={s} me={id} limit={8} /></div>
      {spectator && <LingoReactions c={c} />}
    </section>;
  }

  if (!spectator && turn?.playerId === id && w.stage === 'playing') {
    return <ActiveLingo key={s.roundId} c={c} s={s} />;
  }
  return <WatchLingo c={c} s={s} spectator={spectator} />;
}

function WatchLingo({ c, s, spectator }: { c: PlayerController; s: GameState; spectator: boolean }) {
  const w = s.words!;
  const turn = w.turn;
  const id = c.session.player.playerId;
  const player = s.players.find(p => p.playerId === turn?.playerId);
  const animation = useLingoBoardAnimation(s, 'none');
  const myIndex = turn?.order.indexOf(id) ?? -1;
  const eliminated = !!w.elimination?.eliminatedIds.includes(id);

  return <section className={'wg-player wg-lingo lt-phone ' + (spectator ? 'lg-spectator' : '')}>
    <div className="lt-phone-head glass">
      <div>
        <span className="wg-kicker">{spectator ? '👀 İZLEYİCİ MODU' : 'KELİME AVI · ' + w.round + '. ETAP / ' + w.total}</span>
        <h2>🎤 Sıra: {player?.avatar} {player?.name ?? 'Oyuncu'}</h2>
        <p>{spectator
          ? (eliminated ? 'Bu oyunda elendin. Harfleri izleyebilir ve emoji gönderebilirsin.' : 'Yarışmayı izleyebilir ve emoji gönderebilirsin.')
          : myIndex < 0 ? 'Bir sonraki etapta sen de oynayabileceksin.'
          : turn && myIndex > turn.index ? 'Hazır ol, birazdan sıra sana gelecek!'
          : 'Sıran tamamlandı. Diğer yarışmacıları izleyebilirsin.'}</p>
      </div>
      {w.stage === 'playing' && <WordTimer s={s} offset={c.offset} compact />}
    </div>
    {w.stage === 'playing' && <WordBar s={s} offset={c.offset} />}
    {w.stage === 'turn' && <div className={'lt-phone-result ' + (turn?.reason === 'solved' ? 'success' : '')} role="status">{turnMessage(s)}</div>}
    <LingoBoard s={s} animation={animation} />
    <LingoAlphabet s={s} animation={animation} compact />
    <LingoReactions c={c} />
  </section>;
}

function ActiveLingo({ c, s }: { c: PlayerController; s: GameState }) {
  const w = s.words!;
  const id = c.session.player.playerId;
  const progress = w.lingo[id];
  const guesses = progress?.guesses ?? [];
  const count = guesses.length;
  const first = w.first;
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = w.turn?.draft ?? '';
    return saved ? { text: saved, word: null, spelled: '' } : emptyDraft();
  });
  const draftRef = useRef(draft);
  const committed = useRef(draft);
  const [error, setError] = useState('');
  const [heard, setHeard] = useState('');
  const [confirming, setConfirming] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const autoTimer = useRef<number | undefined>(undefined);
  const pendingTimer = useRef<number | undefined>(undefined);
  const latest = useRef({ s, count });
  latest.current = { s, count };
  const animation = useLingoBoardAnimation(s, 'player');
  const trailing = useRef<{ word: string; until: number; collected: string } | null>(null);

  const waiting = pending !== null && !w.processed.includes(pending);
  if (!waiting && pendingRef.current && w.processed.includes(pendingRef.current)) pendingRef.current = null;

  const cancelAuto = () => {
    window.clearTimeout(autoTimer.current);
    autoTimer.current = undefined;
    setConfirming('');
  };

  const broadcast = (text: string) => {
    const st = latest.current.s;
    const visible = text && text.startsWith(first) ? text : '';
    c.sendGame('lingo_draft', {
      roundId: st.roundId,
      attempt: st.words?.lingo[id]?.guesses.length ?? 0,
      text: visible,
      seq: nextSeq(),
    });
  };

  const setValue = (next: Draft, commit = true) => {
    const changed = draftRef.current.text !== next.text;
    draftRef.current = next;
    if (commit) committed.current = next;
    setDraft(next);
    if (changed) broadcast(next.text);
  };

  const submitWord = (word: string, fromVoice = false): boolean => {
    const st = latest.current.s;
    const sw = st.words!;
    const pr = sw.lingo[id];
    if (sw.stage !== 'playing' || sw.turn?.playerId !== id || !pr || pr.status !== 'playing') return false;
    if (pendingRef.current && !sw.processed.includes(pendingRef.current)) return false;
    if (Array.from(word).length !== 5) {
      setError('Tahminini göndermek için 5 harfi tamamla.');
      return false;
    }
    if (!word.startsWith(sw.first)) {
      setError('“' + word + '” ' + sw.first + ' harfiyle başlamıyor. ' + sw.first + ' ile başlayan bir kelime söyle veya hecele.');
      return false;
    }
    if (pr.guesses.some(g => g.word === word)) {
      setError('“' + word + '” kelimesini zaten denedin. Başka bir kelime dene!');
      return false;
    }
    const requestId = uid();
    if (!c.sendGame('lingo_guess', { text: word, attempt: pr.guesses.length, requestId })) {
      setError('Bağlantı kurulamadı. Lütfen tekrar dene.');
      return false;
    }
    pendingRef.current = requestId;
    setPending(requestId);
    setError('');
    cancelAuto();
    const d = draftRef.current;
    trailing.current = fromVoice && !(d.word && Array.from(d.spelled).length === 5) && d.word
      ? { word, until: Date.now() + 10000, collected: d.spelled }
      : null;
    window.clearTimeout(pendingTimer.current);
    pendingTimer.current = window.setTimeout(() => {
      if (pendingRef.current === requestId) {
        pendingRef.current = null;
        setPending(null);
        c.request();
      }
    }, 3000);
    voice.afterSubmit();
    return true;
  };

  const scheduleAuto = (delay: number) => {
    window.clearTimeout(autoTimer.current);
    const word = draftRef.current.text;
    if (Array.from(word).length !== 5) {
      setConfirming('');
      return;
    }
    if (!word.startsWith(first)) {
      setConfirming('');
      setError('“' + word + '” ' + first + ' harfiyle başlamıyor. ' + first + ' ile başlayan bir kelime söyle veya hecele.');
      return;
    }
    if ((latest.current.s.words?.lingo[id]?.guesses ?? []).some(g => g.word === word)) {
      setConfirming('');
      setError('“' + word + '” kelimesini zaten denedin. Başka bir kelime dene!');
      return;
    }
    setConfirming(word);
    autoTimer.current = window.setTimeout(() => {
      autoTimer.current = undefined;
      if (draftRef.current.text === word) handlers.current.submitWord(word, true);
    }, delay);
  };

  const onSpeech = (text: string, alternatives: string[], final: boolean) => {
    const st = latest.current.s;
    if (pendingRef.current && !st.words?.processed.includes(pendingRef.current)) return;

    let parsed = analyzeLingoVoice(text);
    const good = (p: ParsedLingoVoice) =>
      p.kind !== 'empty' && p.kind !== 'unknown' &&
      ((p.kind !== 'word' && p.kind !== 'combined') || p.text.startsWith(first));
    if (!good(parsed) && parsed.kind !== 'clear') {
      for (const alt of alternatives) {
        const candidate = analyzeLingoVoice(alt);
        if (good(candidate)) { parsed = candidate; text = alt; break; }
      }
    }

    // Ignore spelling that continues after the same spoken word was already submitted.
    const tail = trailing.current;
    if (tail) {
      if (Date.now() > tail.until) {
        trailing.current = null;
      } else if (parsed.kind === 'spelling') {
        const candidate = tail.collected + parsed.spelling;
        if (tail.word.startsWith(candidate)) {
          if (final) {
            tail.collected = candidate;
            if (candidate === tail.word) trailing.current = null;
          }
          return;
        }
        // The spelling diverged: treat it as the beginning of a new guess.
        const previous = tail.collected;
        trailing.current = null;
        if (previous) parsed = { ...parsed, spelling: previous + parsed.spelling, text: Array.from(previous + parsed.spelling).slice(0, 5).join('') };
      } else if ((parsed.kind === 'word' || parsed.kind === 'combined') && parsed.text === tail.word &&
                 !committed.current.text) {
        if (final) trailing.current = null;
        return;
      } else {
        trailing.current = null;
      }
    }

    setHeard(text);
    if (parsed.kind === 'empty') return;
    if (parsed.kind === 'unknown') {
      if (final) setError('“' + text + '” anlaşılamadı. Beş harfli kelimeyi söyle veya harf harf hecele.');
      return;
    }
    setError('');
    const next = mergeSpeech(committed.current, parsed, first);
    setValue(next, final);

    if (parsed.kind === 'clear') {
      cancelAuto();
      return;
    }
    const complete = Array.from(next.text).length === 5;
    if (!complete) {
      cancelAuto();
      return;
    }
    if (!final) {
      // Keep showing interim speech; submit only if the browser never finalizes it.
      scheduleAuto(3500);
      return;
    }
    const spelledFully = parsed.kind === 'spelling' ||
      (next.word !== null && Array.from(next.spelled).length === 5);
    // Give the contestant a moment to spell the word after saying it, as in the word game.
    scheduleAuto(spelledFully ? 650 : 2200);
  };

  const voice = useLingoVoice({ active: w.stage === 'playing', onSpeech });
  const handlers = useRef({ submitWord, addLetter: (_: string) => {}, removeLetter: () => {} });

  const previousCount = useRef(count);
  useEffect(() => {
    if (count !== previousCount.current) {
      previousCount.current = count;
      const empty = emptyDraft();
      draftRef.current = empty;
      committed.current = empty;
      setDraft(empty);
      setError('');
      setHeard('');
      cancelAuto();
      pendingRef.current = null;
      setPending(null);
      window.clearTimeout(pendingTimer.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  useEffect(() => () => {
    window.clearTimeout(autoTimer.current);
    window.clearTimeout(pendingTimer.current);
  }, []);

  const manual = (text: string) => {
    if (pendingRef.current && !latest.current.s.words?.processed.includes(pendingRef.current)) return;
    cancelAuto();
    trailing.current = null;
    setError('');
    setValue({ text, word: null, spelled: '' });
  };

  const addLetter = (letter: string) => {
    const current = draftRef.current.text || first;
    if (Array.from(current).length < 5) {
      sound.play('click');
      manual(current + letter);
    }
  };
  const removeLetter = () => {
    const current = Array.from(draftRef.current.text);
    manual(current.length > 1 ? current.slice(0, -1).join('') : '');
  };
  const clear = () => {
    manual('');
    setHeard('');
    voice.discardCurrent();
  };

  handlers.current = { submitWord, addLetter, removeLetter };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        handlers.current.submitWord(draftRef.current.text);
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

  const onInput = (raw: string) => {
    const value = clean(raw);
    if (!value) { manual(''); return; }
    const suffix = value.startsWith(first) ? Array.from(value).slice(1).join('') : value;
    manual(suffix ? first + Array.from(suffix).slice(0, 4).join('') : '');
  };

  const marks = lingoLetters(s, animation ? animation.shown : Infinity);
  const last = guesses[guesses.length - 1];
  const visible = draft.text || first;

  return <section className="wg-player wg-lingo lt-phone lt-active">
    <div className="lt-phone-head glass active">
      <div>
        <span className="wg-kicker">KELİME AVI · {w.round}. ETAP / {w.total}</span>
        <h2>🎤 Sıra Sende!</h2>
      </div>
      <span className="pill">{Math.max(0, 5 - count)} hak</span>
      <WordTimer s={s} offset={c.offset} compact />
    </div>
    <WordBar s={s} offset={c.offset} />

    <div className={'lt-voice glass ' + (voice.listening ? 'listening' : '')}>
      <div className="lt-voice-row">
        <button type="button" className={'lt-mic ' + (voice.enabled ? 'on' : '')}
          onClick={voice.toggle} disabled={!voice.supported} aria-pressed={voice.enabled}>
          {voice.supported ? <Mic size={25} /> : <MicOff size={25} />}
          <span>{voice.enabled ? (voice.listening ? 'Dinliyorum… Durdur' : 'Mikrofon açılıyor…') : '🎙️ Sesli Söyle / Hecele'}</span>
        </button>
        <button type="button" className="lt-clear" onClick={clear} disabled={waiting}>
          <Eraser size={18} /><span>Temizle</span>
        </button>
      </div>
      <p className="lt-voice-hint">Kelimeyi söyle ve hecele — örn: "KALEM, K - A - L - E - M"</p>
      {voice.supported && <label className="lt-continuous">
        <input type="checkbox" checked={voice.continuous} onChange={e => voice.setContinuous(e.target.checked)} />
        <span>Sürekli dinle</span>
        <small>Her tahminde mikrofona tekrar basma</small>
      </label>}
      <div className={'lt-voice-status ' + (error || voice.problem ? 'error' : confirming ? 'confirm' : '')} aria-live="polite">
        {error || voice.problem || (waiting ? 'Tahminin gönderiliyor…'
          : confirming ? '✓ ' + confirming + ' — gönderiliyor…'
          : heard ? 'Duyulan: “' + heard + '”'
          : last?.word ? 'Son tahmin: ' + last.word + ' · İpuçlarına bakıp tekrar dene.'
          : 'İlk harf ' + first + '. Kelimeyi söyle, hecele veya yaz.')}
      </div>
    </div>

    <LingoBoard s={s} draft={visible} animation={animation} />

    <form className="lg-input-form" onSubmit={(e: FormEvent) => { e.preventDefault(); submitWord(draftRef.current.text); }}>
      <input className="input lg-input" value={visible}
        onChange={e => onInput(e.target.value)}
        aria-label="Kelime Avı kelimesi" lang="tr" autoComplete="off" autoCorrect="off"
        autoCapitalize="characters" spellCheck={false} enterKeyHint="send"
        disabled={waiting} />
      <button type="submit" className="btn btn-primary" disabled={waiting || Array.from(draft.text).length !== 5}>
        <Send size={17} /> Gönder
      </button>
    </form>

    <div className="lg-keyboard lt-keyboard" aria-label="Türkçe klavye">
      {keyboard.map((row, i) => <div className="lg-key-row" key={i}>
        {row.map(letter => <button type="button" key={letter}
          className={'lg-key ' + (marks[letter] ?? '')}
          data-letter={letter} data-status={marks[letter] ?? 'unused'}
          disabled={waiting} onClick={() => addLetter(letter)}
          aria-label={letter}>{letter}</button>)}
        {i === 2 && <button type="button" className="lg-key lg-delete" disabled={waiting}
          onClick={removeLetter} aria-label="Son harfi sil"><Delete size={19} /></button>}
      </div>)}
    </div>
  </section>;
}
