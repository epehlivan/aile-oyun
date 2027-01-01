import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Delete, Eraser, Mic, MicOff, Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import { formatScore, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import { Leaderboard } from '../../components/ui';
import type { GameState } from '../types';
import { TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { loadLingoDictionaries } from './lingoDictionary';
import { WordBar, WordTimer } from './HostWords';
import { LingoAlphabet, LingoBoard, LingoReactions, lingoLetters, turnMessage, useLingoBoardAnimation } from './LingoBoard';
import { resolveSpokenLingoWord, isDictionaryWord } from './lingoVoiceParser';
import { useLingoVoice } from './useLingoVoice';
import { EliminationBanner } from './Elimination';
import { PlayerSteal } from './LingoSteal';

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
            <small>{r?.points ? '+' + formatScore(r.points) : '0'}</small>
          </div>;
        })}
      </div>
      <div className="glass wg-board"><h3>🏆 Puan durumu</h3><Leaderboard state={s} me={id} limit={8} /></div>
      {spectator && <LingoReactions c={c} />}
    </section>;
  }

  if (w.stage === 'steal' && w.steal) {
    return <PlayerSteal key={s.roundId} c={c} s={s} spectator={spectator} />;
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
    {w.stage === 'turn' && <div className={'lt-phone-result ' + (turn?.reason === 'solved' || w.steal?.winnerId ? 'success' : '')} role="status">{turnMessage(s)}</div>}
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
  const wordLength = w.wordLength ?? 5;
  useEffect(() => { void loadLingoDictionaries(); }, []);
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = w.turn?.draft ?? '';
    return saved ? { text: saved } : emptyDraft();
  });
  const draftRef = useRef(draft);
  const [heardWord, setHeardWord] = useState('');
  const interimTimer = useRef<number | undefined>(undefined);
  const interimWord = useRef('');
  // Last voice guess that was sent, to ignore the same utterance arriving again (interim + final).
  const lastVoice = useRef<{ word: string; at: number; attempt: number } | null>(null);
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
    const need = sw.wordLength ?? 5;
    if (Array.from(word).length !== need) {
      setError('Tahminini göndermek için ' + need + ' harfi tamamla.');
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

  const isPending = () => {
    const sw = latest.current.s.words;
    return !!pendingRef.current && !sw?.processed.includes(pendingRef.current);
  };

  const clearInterim = () => {
    window.clearTimeout(interimTimer.current);
    interimTimer.current = undefined;
    interimWord.current = '';
  };

  /** Write a voice guess on the board and send it right away. */
  const submitVoiceWord = (word: string, heard: string, snapped: boolean) => {
    clearInterim();
    cancelAuto();
    const st = latest.current.s;
    const sw = st.words!;
    const pr = sw.lingo[id];
    if (sw.stage !== 'playing' || sw.turn?.playerId !== id || !pr || pr.status !== 'playing') return;
    if (isPending()) return;
    const attempt = pr.guesses.length;
    const last = lastVoice.current;
    if (last && last.word === word && last.attempt === attempt && Date.now() - last.at < 4000) return;

    setValue({ text: word });
    setHeardWord(word);
    if (!word.startsWith(first)) {
      setError('“' + word + '” ' + first + ' harfiyle başlamıyor. ' + first + ' ile başlayan bir kelime söyle.');
      return;
    }
    if (pr.guesses.some(g => g.word === word)) {
      setError('“' + word + '” kelimesini zaten denedin. Başka bir kelime söyle!');
      return;
    }
    setError('');
    setHeard(snapped ? heard : '');
    if (handlers.current.submitWord(word, true)) {
      lastVoice.current = { word, at: Date.now(), attempt };
      setConfirming(word);
    }
  };

  const queuedSpeech = useRef<{ text: string; alternatives: string[]; final: boolean } | null>(null);

  const onSpeech = (text: string, alternatives: string[], final: boolean) => {
    if (isPending()) {
      // A previous guess is still being confirmed. Keep this utterance and use it as soon as that finishes.
      queuedSpeech.current = { text, alternatives, final };
      return;
    }
    const heardTexts = [text, ...alternatives].filter(Boolean);
    const resolved = heardTexts.map(t => ({ t, r: resolveSpokenLingoWord(t, first, latest.current.s.words?.wordLength ?? 5) }));
    if (resolved.every(x => x.r.kind === 'empty')) return;

    if (resolved.some(x => x.r.kind === 'clear') && resolved[0].r.kind === 'clear') {
      clearInterim();
      cancelAuto();
      setError('');
      setHeard('');
      setHeardWord('');
      setValue({ text: '' });
      return;
    }

    const words = resolved.filter(x => x.r.kind === 'word');
    // Prefer a usable word starting with the given letter; among those prefer dictionary words.
    const usable = words.filter(x => x.r.word.startsWith(first));
    const pick = usable.find(x => isDictionaryWord(x.r.word, latest.current.s.words?.wordLength ?? 5) && !x.r.snapped)
      ?? usable.find(x => isDictionaryWord(x.r.word, latest.current.s.words?.wordLength ?? 5))
      ?? usable[0]
      ?? null;

    if (pick) {
      const word = pick.r.word;
      if (final) {
        handlers.current.submitVoiceWord(word, pick.r.heard, pick.r.snapped);
        return;
      }
      // Interim result: accept a clear word promptly, but give the final result a brief moment.
      setValue({ text: word });
      setHeardWord(word);
      setHeard(pick.t);
      setError('');
      if (interimWord.current !== word) {
        clearInterim();
        interimWord.current = word;
        interimTimer.current = window.setTimeout(() => {
          interimTimer.current = undefined;
          if (interimWord.current === word) handlers.current.submitVoiceWord(word, pick.r.heard, pick.r.snapped);
        }, 900);
      }
      return;
    }

    // Something was heard but it could not be used as a guess.
    const wrongStart = words[0];
    if (!final) {
      setHeard(text);
      return;
    }
    if (!wrongStart && interimWord.current) {
      // The final result was unclear, but an interim result already held a clear word.
      const word = interimWord.current;
      handlers.current.submitVoiceWord(word, heard, false);
      return;
    }
    clearInterim();
    if (wrongStart) {
      handlers.current.submitVoiceWord(wrongStart.r.word, wrongStart.r.heard, false);
      return;
    }
    const heardText = resolved[0].r.heard || text;
    setHeard(heardText);
    setError('“' + heardText + '” anlaşılamadı. ' + first + ' ile başlayan ' + wordLength + ' harfli kelimeyi tekrar söyle ya da klavyeyle yaz.');
  };

  const voice = useLingoVoice({ active: w.stage === 'playing', onSpeech });
  const speechRef = useRef(onSpeech);
  speechRef.current = onSpeech;
  useEffect(() => {
    if (waiting || !queuedSpeech.current) return;
    const queued = queuedSpeech.current;
    queuedSpeech.current = null;
    speechRef.current(queued.text, queued.alternatives, queued.final);
  }, [waiting, count]);
  const handlers = useRef({ submitWord, submitVoiceWord, addLetter: (_: string) => {}, removeLetter: () => {} });

  const previousCount = useRef(count);
  useEffect(() => {
    if (count !== previousCount.current) {
      previousCount.current = count;
      const empty = emptyDraft();
      draftRef.current = empty;
      setDraft(empty);
      clearInterim();
      setHeardWord('');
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
    window.clearTimeout(interimTimer.current);
  }, []);

  const manual = (text: string) => {
    if (pendingRef.current && !latest.current.s.words?.processed.includes(pendingRef.current)) return;
    cancelAuto();
    clearInterim();
    setHeardWord('');
    setError('');
    setValue({ text });
  };

  const addLetter = (letter: string) => {
    const current = draftRef.current.text || first;
    if (Array.from(current).length < wordLength) {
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

  handlers.current = { submitWord, submitVoiceWord, addLetter, removeLetter };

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
    manual(suffix ? first + Array.from(suffix).slice(0, wordLength - 1).join('') : '');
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
          <span>{voice.enabled ? (voice.listening ? 'Dinliyorum… Durdur' : 'Mikrofon açılıyor…') : '🎙️ Sesli Söyle'}</span>
        </button>
        <button type="button" className="lt-clear" onClick={clear} disabled={waiting}>
          <Eraser size={18} /><span>Temizle</span>
        </button>
      </div>
      <p className="lt-voice-hint">Kelimeyi söyle, duyulunca hemen yazılır ve gönderilir — örn: "kalem"</p>
      {voice.supported && <label className="lt-continuous">
        <input type="checkbox" checked={voice.continuous} onChange={e => voice.setContinuous(e.target.checked)} />
        <span>Sürekli dinle</span>
        <small>Her tahminde mikrofona tekrar basma</small>
      </label>}
      <div className={'lt-voice-status ' + (error || voice.problem ? 'error' : confirming ? 'confirm' : '')} aria-live="polite">
        {error || voice.problem || (waiting ? 'Tahminin gönderiliyor…'
          : confirming ? '✓ ' + confirming + ' — gönderiliyor…'
          : heardWord && heard ? 'Duyulan: “' + heard + '” → ' + heardWord
          : heard ? 'Duyulan: “' + heard + '”'
          : last?.word ? 'Son tahmin: ' + last.word + ' · İpuçlarına bakıp tekrar dene.'
          : 'İlk harf ' + first + '. Kelimeyi söyle ya da klavyeyle yaz.')}
      </div>
    </div>

    <LingoBoard s={s} draft={visible} animation={animation} />

    <form className="lg-input-form" onSubmit={(e: FormEvent) => { e.preventDefault(); submitWord(draftRef.current.text); }}>
      <input className="input lg-input" value={visible}
        onChange={e => onInput(e.target.value)}
        aria-label="Kelime Avı kelimesi" lang="tr" autoComplete="off" autoCorrect="off"
        autoCapitalize="characters" spellCheck={false} enterKeyHint="send"
        disabled={waiting} />
      <button type="submit" className="btn btn-primary" disabled={waiting || Array.from(draft.text).length !== wordLength}>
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
