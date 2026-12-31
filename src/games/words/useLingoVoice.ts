import { useEffect, useRef, useState } from 'react';
import { load, save } from '../../lib/utils';
import { sound } from '../../lib/sound';

interface Result {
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
  onresult: ((event: { resultIndex: number; results: { length: number; [index: number]: Result } }) => void) | null;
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

const continuousKey = 'aile-oyun:lingo-continuous';

export function useLingoVoice(options: {
  active: boolean;
  autoStart?: boolean;
  onSpeech: (text: string, alternatives: string[], final: boolean) => void;
}) {
  const supported = !!constructor();
  const [enabled, setEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState('');
  const [continuous, setContinuousState] = useState(() => load<boolean>(continuousKey) !== false);
  const callback = useRef(options.onSpeech);
  callback.current = options.onSpeech;
  const continuousRef = useRef(continuous);
  continuousRef.current = continuous;
  const enabledRef = useRef(false);
  const recRef = useRef<Recognition | null>(null);
  const restartRef = useRef<number | undefined>(undefined);
  const activeRef = useRef(options.active);
  activeRef.current = options.active;
  const quickEnds = useRef(0);
  const networkErrors = useRef(0);
  const lastEvent = useRef(0);
  const startedAt = useRef(0);
  const discarded = useRef(new Set<number>());
  const processed = useRef(new Set<number>());

  function release() {
    window.clearTimeout(restartRef.current);
    const r = recRef.current;
    recRef.current = null;
    if (r) {
      r.onstart = null;
      r.onresult = null;
      r.onerror = null;
      r.onend = null;
      try { r.abort(); } catch { /* already stopped */ }
    }
  }

  function stop() {
    enabledRef.current = false;
    release();
    setEnabled(false);
    setListening(false);
  }

  function fail(message: string) {
    stop();
    setProblem(message);
  }

  function schedule(delay: number) {
    window.clearTimeout(restartRef.current);
    restartRef.current = window.setTimeout(() => {
      if (enabledRef.current && activeRef.current) begin();
    }, delay);
  }

  function begin() {
    const C = constructor();
    if (!C || !activeRef.current) return;
    release();
    let r: Recognition;
    try {
      r = new C();
    } catch {
      fail('Sesli tahmin başlatılamadı. Klavyeyle yazarak devam edebilirsin.');
      return;
    }
    recRef.current = r;
    discarded.current = new Set();
    processed.current = new Set();
    r.lang = 'tr-TR';
    r.interimResults = true;
    r.continuous = continuousRef.current;
    r.maxAlternatives = 5;
    const started = Date.now();
    startedAt.current = started;
    lastEvent.current = started;

    r.onstart = () => {
      if (recRef.current === r) { lastEvent.current = Date.now(); setListening(true); }
    };
    r.onresult = event => {
      if (recRef.current !== r) return;
      lastEvent.current = Date.now();
      for (let i = 0; i < event.results.length; i++) {
        if (discarded.current.has(i) || processed.current.has(i)) continue;
        const result = event.results[i];
        const text = (result?.[0]?.transcript ?? '').trim();
        if (result?.isFinal) processed.current.add(i);
        if (!text) continue;
        quickEnds.current = 0;
        networkErrors.current = 0;
        const alternatives: string[] = [];
        for (let a = 1; a < result.length; a++) {
          const alt = result[a]?.transcript?.trim();
          if (alt) alternatives.push(alt);
        }
        callback.current(text, alternatives, !!result.isFinal);
        if (recRef.current !== r) break;
      }
    };
    r.onerror = event => {
      if (recRef.current !== r) return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        fail('Mikrofon izni verilmedi. Tarayıcı ayarlarından izin verebilir veya klavyeyle yazabilirsin.');
      } else if (event.error === 'audio-capture') {
        fail('Mikrofon bulunamadı. Klavyeyle yazarak devam edebilirsin.');
      } else if (event.error === 'language-not-supported') {
        fail('Bu tarayıcı Türkçe ses tanımayı desteklemiyor. Klavyeyle yazabilirsin.');
      } else if (event.error === 'network') {
        networkErrors.current++;
        if (networkErrors.current >= 3) fail('Ses tanıma bağlantısı kurulamadı. Mikrofonu tekrar açabilir veya klavyeyle yazabilirsin.');
      }
    };
    r.onend = () => {
      if (recRef.current !== r) return;
      recRef.current = null;
      setListening(false);
      if (!enabledRef.current || !activeRef.current) return;
      if (Date.now() - started < 700) quickEnds.current++;
      else quickEnds.current = 0;
      if (quickEnds.current >= 8) {
        fail('Mikrofon şu anda dinleyemiyor. Tekrar açabilir veya klavyeyle yazabilirsin.');
        return;
      }
      schedule(quickEnds.current > 2 ? 700 : 120);
    };
    try {
      r.start();
    } catch {
      // Usually "already started" right after a restart; try again shortly instead of giving up.
      recRef.current = null;
      quickEnds.current++;
      if (quickEnds.current >= 8) fail('Sesli tahmin başlatılamadı. Mikrofonu tekrar açabilir veya klavyeyle yazabilirsin.');
      else schedule(400);
    }
  }

  useEffect(() => {
    if (!options.active && enabledRef.current) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.active]);

  useEffect(() => () => {
    enabledRef.current = false;
    release();
  }, []);

  useEffect(() => {
    if (!options.autoStart || !activeRef.current || !constructor() || enabledRef.current) return;
    enabledRef.current = true;
    setEnabled(true);
    begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.autoStart]);

  const toggle = () => {
    sound.unlock();
    if (!supported || !activeRef.current) return;
    if (enabledRef.current) {
      stop();
      return;
    }
    setProblem('');
    quickEnds.current = 0;
    networkErrors.current = 0;
    enabledRef.current = true;
    setEnabled(true);
    begin();
  };

  const setContinuous = (value: boolean) => {
    continuousRef.current = value;
    setContinuousState(value);
    save(continuousKey, value);
    // Apply the new mode without losing the current draft.
    if (enabledRef.current) {
      release();
      setListening(false);
      schedule(200);
    }
  };

  /** Ignore the remainder of speech segments already heard (after clearing or submitting). */
  const discardCurrent = () => {
    // The next recognition event may still update an unfinished segment.
    // Restarting the session cleanly separates the next guess from the previous one.
    if (enabledRef.current && activeRef.current) {
      release();
      setListening(false);
      schedule(80);
    }
  };

  // Watchdog: on mobile the recognizer can silently stop without an "end" event.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!enabledRef.current || !activeRef.current) return;
      if (!recRef.current) {
        setListening(false);
        begin();
        return;
      }
      // A session that never started, or a non-continuous session that went quiet, is restarted.
      const idle = Date.now() - Math.max(lastEvent.current, startedAt.current);
      if (idle > (continuousRef.current ? 15000 : 10000)) {
        release();
        setListening(false);
        begin();
      }
    }, 2500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const afterSubmit = () => {
    if (!enabledRef.current) return;
    if (!continuousRef.current) stop();
    else discardCurrent();
  };

  return {
    supported, enabled, listening, continuous, toggle, stop, setContinuous,
    discardCurrent, afterSubmit,
    problem: !supported ? 'Bu tarayıcı sesli tanımayı desteklemiyor. Aşağıdaki klavyeyle yazabilirsin.' : problem,
  };
}
