import { useCallback, useEffect, useRef, useState, type RefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { normalizeTurkishAnswer } from '../party/common';
import { isPassaNoise } from './engine';

interface SpeechResult {
  isFinal: boolean;
  length: number;
  [index: number]: { transcript: string };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: { results: { length: number; [index: number]: SpeechResult } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Ctor = new () => Recognition;

function constructor(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

type Phase = 'idle' | 'listening' | 'processing';
interface Segment { alternatives: string[]; final: boolean }
interface Session {
  rec: Recognition;
  seq: number;
  phase: 'listening' | 'processing';
  tap: boolean;
  started: boolean;
  ended: boolean;
  segments: Segment[];
  error: string;
  silence?: number;
  max?: number;
  final?: number;
}

const TAP_MS = 400;
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function collect(session: Session): string[] {
  // Final results take precedence; interim text is only used if the browser never finalized that segment.
  const segments = session.segments.filter(s => s && s.alternatives.some(a => normalizeTurkishAnswer(a)));
  if (!segments.length) return [];
  const primary = segments.map(s => s.alternatives[0] || '');
  const out: string[] = [];
  const add = (value: string) => {
    const v = clean(value);
    if (normalizeTurkishAnswer(v) && !out.includes(v)) out.push(v);
  };
  add(primary.join(' '));
  segments.forEach((segment, i) => {
    segment.alternatives.slice(1).forEach(alt => {
      const copy = [...primary];
      copy[i] = alt;
      add(copy.join(' '));
    });
  });
  // Safari can return cumulative segments; each segment still belongs to this button press.
  if (segments.length > 1) segments.forEach(s => s.alternatives.forEach(add));
  return out.slice(0, 6);
}

function detach(session: Session) {
  window.clearTimeout(session.silence);
  window.clearTimeout(session.max);
  window.clearTimeout(session.final);
  session.rec.onstart = null;
  session.rec.onresult = null;
  session.rec.onerror = null;
  session.rec.onend = null;
}

export function PassaPushToTalk({ active, blocked, seq, onTranscript, cancelRef }: {
  active: boolean;
  blocked: boolean;
  seq: number;
  onTranscript: (transcripts: string[], seq: number) => boolean;
  cancelRef: RefObject<(() => void) | null>;
}) {
  const supported = !!constructor();
  const [phase, setPhase] = useState<Phase>('idle');
  const [tap, setTap] = useState(false);
  const [heard, setHeard] = useState('');
  const [note, setNote] = useState('');
  const current = useRef<Session | null>(null);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;
  const latest = useRef({ active, blocked, seq });
  latest.current = { active, blocked, seq };
  const gesture = useRef<{ pointerId: number; at: number; session: Session; button: HTMLButtonElement } | null>(null);
  const removeGesture = useRef<(() => void) | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const keyHeld = useRef<{ at: number; session: Session } | null>(null);
  const submitted = useRef<{ seq: number; timer: number } | null>(null);
  const [sending, setSending] = useState(false);
  const mounted = useRef(true);

  const endGesture = useCallback(() => {
    gesture.current = null;
    removeGesture.current?.();
    removeGesture.current = null;
  }, []);

  const cancel = useCallback(() => {
    endGesture();
    keyHeld.current = null;
    const s = current.current;
    current.current = null;
    if (s) {
      detach(s);
      if (!s.ended) { try { s.rec.abort(); } catch { /* already stopped */ } }
    }
    if (mounted.current) {
      setPhase('idle');
      setTap(false);
      setHeard('');
    }
  }, [endGesture]);

  const finish = useCallback((s: Session, abort = false) => {
    if (current.current !== s) return;
    current.current = null;
    detach(s);
    if (abort && !s.ended) { try { s.rec.abort(); } catch { /* already stopped */ } }
    setPhase('idle');
    setTap(false);
    setHeard('');
    if (!latest.current.active || latest.current.seq !== s.seq) return;
    const transcripts = collect(s);
    if (!transcripts.length || transcripts.every(t => isPassaNoise(t))) {
      setNote(s.error || 'Duyamadım, tekrar bas');
      return;
    }
    if (submitted.current) window.clearTimeout(submitted.current.timer);
    setSending(true);
    const timer = window.setTimeout(() => {
      submitted.current = null;
      if (mounted.current) setSending(false);
    }, 2500);
    submitted.current = { seq: s.seq, timer };
    if (callback.current(transcripts, s.seq) === false) {
      window.clearTimeout(timer);
      submitted.current = null;
      setSending(false);
    }
  }, []);

  const stop = useCallback((s: Session | null) => {
    if (!s || current.current !== s || s.phase !== 'listening') return;
    window.clearTimeout(s.silence);
    window.clearTimeout(s.max);
    if (s.ended) {
      finish(s);
      return;
    }
    s.phase = 'processing';
    setPhase('processing');
    s.final = window.setTimeout(() => finish(s, true), 1800);
    try { s.rec.stop(); } catch { /* retry on start, or finish after the fallback timeout */ }
  }, [finish]);

  const scheduleSilence = useCallback((s: Session) => {
    window.clearTimeout(s.silence);
    if (!s.tap || s.phase !== 'listening' || current.current !== s) return;
    const hasSpeech = collect(s).length > 0;
    s.silence = window.setTimeout(() => stop(s), hasSpeech ? 1400 : 5000);
  }, [stop]);

  const enterTap = useCallback((s: Session) => {
    if (current.current !== s || s.phase !== 'listening') return;
    s.tap = true;
    setTap(true);
    if (s.ended) {
      finish(s);
      return;
    }
    scheduleSilence(s);
  }, [finish, scheduleSilence]);

  const begin = useCallback((): Session | null => {
    const C = constructor();
    if (!C || !latest.current.active || latest.current.blocked || current.current || submitted.current) return null;
    setNote('');
    setHeard('');
    let rec: Recognition;
    try {
      rec = new C();
    } catch {
      setNote('Sesli cevap başlatılamadı. Yazarak devam edebilirsin.');
      return null;
    }
    const s: Session = {
      rec, seq: latest.current.seq, phase: 'listening', tap: false,
      started: false, ended: false, segments: [], error: '',
    };
    current.current = s;
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 5;
    rec.onstart = () => {
      if (current.current !== s) return;
      s.started = true;
      if (s.phase === 'processing') {
        try { rec.stop(); } catch { /* fallback timer will finish */ }
      }
    };
    rec.onresult = event => {
      if (current.current !== s || s.ended) return;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        const alternatives: string[] = [];
        for (let a = 0; a < result.length; a++) {
          const t = clean(result[a]?.transcript ?? '');
          if (t && !alternatives.includes(t)) alternatives.push(t);
        }
        const previous = s.segments[i];
        if (!alternatives.length && previous) continue;
        if (previous?.final && !result.isFinal) continue;
        s.segments[i] = { alternatives, final: result.isFinal };
      }
      const transcripts = collect(s);
      setHeard(transcripts[0] ?? '');
      if (s.phase === 'listening') scheduleSilence(s);
      else {
        // The browser usually ends right after its final result; don't wait too long if it doesn't.
        const allFinal = s.segments.filter(Boolean).every(x => x.final);
        if (allFinal && transcripts.length) {
          window.clearTimeout(s.final);
          s.final = window.setTimeout(() => finish(s, true), 350);
        }
      }
    };
    rec.onerror = event => {
      if (current.current !== s) return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        s.error = 'Mikrofon izni verilmedi. Tarayıcı ayarlarından izin verebilir veya yazarak devam edebilirsin.';
      } else if (event.error === 'audio-capture') {
        s.error = 'Mikrofon bulunamadı. Yazarak devam edebilirsin.';
      } else if (event.error === 'language-not-supported') {
        s.error = 'Bu tarayıcı sesli cevabı desteklemiyor, yazarak devam edebilirsin.';
      } else if (event.error === 'network') {
        s.error = 'Ses tanıma bağlantısı kurulamadı. Tekrar basabilir veya yazarak devam edebilirsin.';
      }
      if (s.error) finish(s, true);
    };
    rec.onend = () => {
      if (current.current !== s) return;
      s.ended = true;
      if (s.phase === 'processing' || s.tap) finish(s);
      // While the button is still held, keep this transcript until release. Never restart automatically.
    };
    s.max = window.setTimeout(() => {
      if (current.current !== s) return;
      endGesture();
      keyHeld.current = null;
      stop(s);
    }, 12000);
    setPhase('listening');
    setTap(false);
    try {
      // Start synchronously inside the user's gesture for iOS Safari and Android Chrome.
      rec.start();
    } catch {
      current.current = null;
      detach(s);
      setPhase('idle');
      setNote('Sesli cevap başlatılamadı. Tekrar basabilir veya yazarak devam edebilirsin.');
      return null;
    }
    return s;
  }, [endGesture, finish, scheduleSilence, stop]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel();
      if (submitted.current) {
        window.clearTimeout(submitted.current.timer);
        submitted.current = null;
      }
    };
  }, [cancel]);

  useEffect(() => {
    // A new letter or the end of the game always closes the microphone.
    return () => {
      cancel();
      if (submitted.current) {
        window.clearTimeout(submitted.current.timer);
        submitted.current = null;
      }
      if (mounted.current) {
        setSending(false);
        setNote('');
      }
    };
  }, [active, seq, cancel]);

  useEffect(() => {
    cancelRef.current = cancel;
    return () => {
      if (cancelRef.current === cancel) cancelRef.current = null;
    };
  }, [cancelRef, cancel]);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') cancel();
    };
    const leave = () => cancel();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
    };
  }, [cancel]);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary && e.pointerType !== 'mouse') return;
    if (gesture.current) return;
    const existing = current.current;
    if (existing) {
      e.preventDefault();
      if (existing.tap && existing.phase === 'listening') stop(existing);
      return;
    }
    const s = begin();
    if (!s) return;
    // Keep the keyboard closed and avoid focusing/selecting text.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (e.pointerType === 'mouse') e.preventDefault();
    const button = e.currentTarget;
    gesture.current = { pointerId: e.pointerId, at: performance.now(), session: s, button };

    const outside = (ev: PointerEvent) => {
      const r = button.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    const up = (ev: PointerEvent) => {
      const g = gesture.current;
      if (!g || ev.pointerId !== g.pointerId) return;
      endGesture();
      if (current.current !== g.session) return;
      if (!outside(ev) && performance.now() - g.at < TAP_MS) enterTap(g.session);
      else stop(g.session);
    };
    const abort = (ev: PointerEvent) => {
      const g = gesture.current;
      if (!g || ev.pointerId !== g.pointerId) return;
      endGesture();
      stop(g.session);
    };
    const move = (ev: PointerEvent) => {
      const g = gesture.current;
      if (g && ev.pointerId === g.pointerId && outside(ev)) abort(ev);
    };
    const leave = (ev: PointerEvent) => {
      const g = gesture.current;
      if (!g || ev.pointerId !== g.pointerId) return;
      // Touch browsers may emit leave after lifting; only an actual exit stops the hold.
      if (ev.pointerType === 'mouse' || outside(ev)) abort(ev);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('pointermove', move);
    button.addEventListener('pointerleave', leave);
    removeGesture.current = () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('pointermove', move);
      button.removeEventListener('pointerleave', leave);
    };
  };

  const listening = phase === 'listening';
  const unavailable = !supported || !active || blocked || sending;
  const title = listening ? 'Dinliyorum…'
    : phase === 'processing' ? 'Cevabın alınıyor…'
    : '🎙️ Basılı tut ve söyle';

  return <div className={'pp-ptt' + (listening ? ' listening' : '')} data-state={phase}>
    <button ref={buttonRef} type="button" className="pp-ptt-button"
      aria-disabled={unavailable && !listening}
      disabled={!supported}
      aria-pressed={listening}
      aria-label={listening ? 'Dinliyorum…' : '🎙️ Basılı tut ve söyle'}
      onPointerDown={onPointerDown}
      onContextMenu={e => e.preventDefault()}
      onDragStart={e => e.preventDefault()}
      onKeyDown={e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (e.repeat) return;
        const s = current.current;
        if (s) {
          if (s.tap && s.phase === 'listening') stop(s);
          return;
        }
        const started = begin();
        if (started) keyHeld.current = { at: performance.now(), session: started };
      }}
      onKeyUp={e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        const k = keyHeld.current;
        keyHeld.current = null;
        if (!k || current.current !== k.session) return;
        if (performance.now() - k.at < TAP_MS) enterTap(k.session);
        else stop(k.session);
      }}
      onClick={e => {
        // Assistive technology can activate the button without pointer or key events.
        if (e.detail !== 0) return;
        const s = current.current;
        if (s) {
          if (s.phase === 'listening') stop(s);
          return;
        }
        const started = begin();
        if (started) enterTap(started);
      }}
    >
      <span className="pp-ptt-icon" aria-hidden="true">{listening ? '●' : phase === 'processing' ? '…' : '🎤'}</span>
      <span className="pp-ptt-copy">
        <strong>{phase === "idle" ? "Basılı tut ve söyle" : title}</strong>
        <small>{listening
          ? (heard ? '“' + heard + '”' : tap ? 'Söyle; susunca gönderilir' : 'Cevabı söyle ve düğmeyi bırak')
          : phase === 'processing' ? (heard ? '“' + heard + '”' : 'Bir saniye…')
          : !active ? 'Süren doldu'
          : 'Veya dokun, söyle; susunca gönderilir'}</small>
      </span>
    </button>
    {!supported
      ? <p className="pp-ptt-note" role="status">Bu tarayıcı sesli cevabı desteklemiyor, yazarak devam edebilirsin.</p>
      : note ? <p className="pp-ptt-note warning" role="status">{note}</p>
      : <p className="pp-ptt-note">Mikrofon yalnızca bu düğmeyle açılır.</p>}
  </div>;
}
