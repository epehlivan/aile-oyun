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
import { splitLingoVoice, type LingoVoiceParts } from './lingoVoiceParser';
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
}
const emptyDraft = (): Draft => ({ text: '' });

/**
 * Voice guess progress. A voice guess needs both parts, in order:
 * first the whole word is said, then it is spelled letter by letter.
 */
interface VoiceGuess {
  word: string | null;
  spelled: string;
  /** Spelling was heard before any word was said. */
  earlySpelling: boolean;
}
const emptyVoice = (): VoiceGuess => ({ word: null, spelled: '', earlySpelling: false });

type SpellState = 'none' | 'partial' | 'match' | 'mismatch';

function spellState(word: string, spelled: string): SpellState {
  if (!spelled) return 'none';
  const rest = Array.from(word).slice(1).join('');
  if (spelled === word) return 'match';
  // The first letter is already on the board, so spelling only the remaining letters is fine.
  if (Array.from(word).length === 5 && spelled === rest) return 'match';
  if (word.startsWith(spelled) || rest.startsWith(spelled)) return 'partial';
  return 'mismatch';
}

function dashed(text: string): string {
  return Array.from(text).join(' - ');
}

/** Merge one recognized utterance into the voice guess progress. */
function applyVoice(base: VoiceGuess, parts: LingoVoiceParts): VoiceGuess {
  if (parts.word) {
    const word = parts.word;
    if (parts.after) return { word, spelled: parts.after, earlySpelling: false };
    if (base.word === word) {
      // The same word said again (e.g. repeated by recognition): keep spelling in progress.
      const st = spellState(word, base.spelled);
      return { word, spelled: st === 'mismatch' ? '' : base.spelled, earlySpelling: false };
    }
    // A new word: letters spelled before it do not count, spelling must follow the word.
    return { word, spelled: '', earlySpelling: false };
  }
  const letters = parts.spelling;
  if (!letters) return base;
  if (!base.word) return { word: null, spelled: '', earlySpelling: true };
  const st = spellState(base.word, base.spelled);
  // After a finished (or wrong) spelling, a new spelling replaces the old one.
  const spelled = st === 'mismatch' || st === 'match' ? letters : base.spelled + letters;
  return { word: base.word, spelled, earlySpelling: false };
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
    return saved ? { text: saved } : emptyDraft();
  });
  const draftRef = useRef(draft);
  const [voiceGuess, setVoiceGuess] = useState<VoiceGuess>(emptyVoice);
  const voiceRef = useRef<VoiceGuess>(emptyVoice());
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

  const setValue = (next: Draft) => {
    const changed = draftRef.current.text !== next.text;
    draftRef.current = next;
    setDraft(next);
    if (changed) broadcast(next.text);
  };

  const submitWord = (word: string, _fromVoice = false): boolean => {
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
      setError('“' + word + '” ' + sw.first + ' harfiyle başlamıyor. ' + sw.first + ' ile başlayan bir kelime söyle.');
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

  const setVoice = (next: VoiceGuess) => {
    voiceRef.current = next;
    setVoiceGuess(next);
  };

  const showSpellingOnBoard = (v: VoiceGuess) => {
    if (!v.word) return;
    const st = spellState(v.word, v.spelled);
    if (st === 'match') {
      setValue({ text: v.word });
      return;
    }
    if (st === 'partial') {
      const text = v.spelled.startsWith(first) ? v.spelled : first + v.spelled;
      setValue({ text: Array.from(text).slice(0, 5).join('') });
      return;
    }
    setValue({ text: '' });
  };

  const onSpeech = (text: string, alternatives: string[], final: boolean) => {
    const st = latest.current.s;
    if (pendingRef.current && !st.words?.processed.includes(pendingRef.current)) return;

    let parts = splitLingoVoice(text);
    if (parts.kind === 'unknown' || parts.kind === 'empty') {
      for (const alt of alternatives) {
        const candidate = splitLingoVoice(alt);
        if (candidate.kind === 'speech' || candidate.kind === 'clear') { parts = candidate; text = alt; break; }
      }
    } else if (parts.word && !parts.after) {
      // Prefer an alternative that also contains the spelling of the same word.
      for (const alt of alternatives) {
        const candidate = splitLingoVoice(alt);
        if (candidate.word === parts.word && candidate.after) { parts = candidate; text = alt; break; }
      }
    }

    if (parts.kind === 'empty') return;
    setHeard(text);
    if (parts.kind === 'clear') {
      cancelAuto();
      setVoice(emptyVoice());
      setError('');
      setValue({ text: '' });
      return;
    }
    if (parts.kind === 'unknown') {
      if (final) {
        setError(voiceRef.current.word
          ? '“' + text + '” anlaşılamadı. Şimdi harf harf hecele: ' + dashed(voiceRef.current.word)
          : '“' + text + '” anlaşılamadı. Önce beş harfli kelimeyi söyle.');
      }
      return;
    }

    const next = applyVoice(voiceRef.current, parts);
    if (!final) {
      // Show interim speech, but only commit it if the browser never finalizes it.
      setVoiceGuess(next);
      window.clearTimeout(autoTimer.current);
      setConfirming('');
      autoTimer.current = window.setTimeout(() => {
        autoTimer.current = undefined;
        handlers.current.commitVoice(next);
      }, 3000);
      return;
    }
    handlers.current.commitVoice(next);
  };

  const commitVoice = (next: VoiceGuess) => {
    window.clearTimeout(autoTimer.current);
    autoTimer.current = undefined;
    setConfirming('');
    setVoice(next);

    if (!next.word) {
      setValue({ text: '' });
      setError(next.earlySpelling ? 'Önce kelimeyi söyle, sonra harf harf hecele.' : '');
      return;
    }
    const word = next.word;
    if (!word.startsWith(first)) {
      setError('“' + word + '” ' + first + ' harfiyle başlamıyor. ' + first + ' ile başlayan bir kelime söyle.');
      setValue({ text: '' });
      return;
    }
    const status = spellState(word, next.spelled);
    showSpellingOnBoard(next);
    if (status === 'mismatch') {
      setError('Söylediğin kelime “' + word + '”, hecelediğin “' + dashed(next.spelled) + '”. Uyuşmuyor: kelimeyi tekrar söyle ve hecele.');
      return;
    }
    setError('');
    if (status !== 'match') return;
    if ((latest.current.s.words?.lingo[id]?.guesses ?? []).some(g => g.word === word)) {
      setError('“' + word + '” kelimesini zaten denedin. Başka bir kelime söyle ve hecele!');
      return;
    }
    setConfirming(word);
    autoTimer.current = window.setTimeout(() => {
      autoTimer.current = undefined;
      handlers.current.submitWord(word, true);
    }, 700);
  };

  const voice = useLingoVoice({ active: w.stage === 'playing', onSpeech });
  const handlers = useRef({ submitWord, commitVoice, addLetter: (_: string) => {}, removeLetter: () => {} });

  const previousCount = useRef(count);
  useEffect(() => {
    if (count !== previousCount.current) {
      previousCount.current = count;
      const empty = emptyDraft();
      draftRef.current = empty;
      setDraft(empty);
      voiceRef.current = emptyVoice();
      setVoiceGuess(emptyVoice());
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
    setVoice(emptyVoice());
    setError('');
    setValue({ text });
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

  handlers.current = { submitWord, commitVoice, addLetter, removeLetter };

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
          <span>{voice.enabled ? (voice.listening ? 'Dinliyorum… Durdur' : 'Mikrofon açılıyor…') : '🎙️ Söyle ve Hecele'}</span>
        </button>
        <button type="button" className="lt-clear" onClick={clear} disabled={waiting}>
          <Eraser size={18} /><span>Temizle</span>
        </button>
      </div>
      <p className="lt-voice-hint">Önce kelimeyi söyle, sonra harf harf hecele — örn: "KALEM, K - A - L - E - M"</p>
      {voice.supported && <label className="lt-continuous">
        <input type="checkbox" checked={voice.continuous} onChange={e => voice.setContinuous(e.target.checked)} />
        <span>Sürekli dinle</span>
        <small>Her tahminde mikrofona tekrar basma</small>
      </label>}
      <div className={'lt-voice-status ' + (error || voice.problem ? 'error' : confirming ? 'confirm' : '')} aria-live="polite">
        {error || voice.problem || (waiting ? 'Tahminin gönderiliyor…'
          : confirming ? '✓ ' + confirming + ' — gönderiliyor…'
          : voiceGuess.word && spellState(voiceGuess.word, voiceGuess.spelled) === 'partial'
            ? 'Heceleme: ' + dashed(voiceGuess.spelled) + ' · Devam et: ' + dashed(voiceGuess.word)
          : voiceGuess.word ? 'Şimdi harf harf hecele: ' + dashed(voiceGuess.word)
          : voiceGuess.earlySpelling ? 'Önce kelimeyi söyle, sonra harf harf hecele.'
          : heard ? 'Duyulan: “' + heard + '”'
          : last?.word ? 'Son tahmin: ' + last.word + ' · İpuçlarına bakıp tekrar dene.'
          : 'İlk harf ' + first + '. Önce kelimeyi söyle, sonra harf harf hecele ya da klavyeyle yaz.')}
      </div>
      {(voiceGuess.word || voiceGuess.earlySpelling) && !waiting && <div className="lt-voice-steps" aria-live="polite">
        <span className={'lt-voice-step ' + (voiceGuess.word ? 'done' : 'todo')}>
          <b>1</b> Kelime: {voiceGuess.word ?? '…'}
        </span>
        <span className={'lt-voice-step ' + (voiceGuess.word && spellState(voiceGuess.word, voiceGuess.spelled) === 'match' ? 'done'
          : voiceGuess.word && spellState(voiceGuess.word, voiceGuess.spelled) === 'mismatch' ? 'bad' : 'todo')}>
          <b>2</b> Heceleme: {voiceGuess.spelled ? dashed(voiceGuess.spelled) : '…'}
        </span>
      </div>}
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
