import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { load, save } from '../../lib/utils';
import { sound } from '../../lib/sound';

interface SpeechResult {
  isFinal: boolean;
  length: number;
  [index: number]: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechResult };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const listeners = new Set<() => void>();
const modes = new Map<string, boolean>();
const errors = new Map<string, string>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function emit() { listeners.forEach(fn => fn()); }

function getMode(key: string): boolean {
  if (!modes.has(key)) modes.set(key, load<boolean>(key, 'session') === true);
  return modes.get(key) === true;
}
function setMode(key: string, value: boolean) {
  modes.set(key, value);
  save(key, value, 'session');
  emit();
}
function setProblem(key: string, value: string) {
  if (value) errors.set(key, value);
  else errors.delete(key);
  emit();
}

// Only one recognition session should use the microphone at a time.
let currentRecognition: Recognition | null = null;

function release(rec: Recognition) {
  rec.onstart = null;
  rec.onresult = null;
  rec.onerror = null;
  rec.onend = null;
  if (currentRecognition === rec) currentRecognition = null;
  try { rec.abort(); } catch { /* already stopped */ }
}

export function usePassaVoice({ voiceKey, active, onTranscript }: {
  voiceKey: string;
  active: boolean;
  onTranscript: (text: string, alternatives: string[], isFinal: boolean) => boolean;
}) {
  const supported = !!recognitionConstructor();
  const enabled = useSyncExternalStore(subscribe, () => getMode(voiceKey));
  const problem = useSyncExternalStore(subscribe, () => errors.get(voiceKey) ?? '');
  const [listening, setListening] = useState(false);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;
  const session = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    if (!enabled || !active || !supported) {
      setListening(false);
      return;
    }
    const Ctor = recognitionConstructor();
    if (!Ctor) return;

    let disposed = false;
    let rec: Recognition | null = null;
    let restartTimer: number | undefined;
    let quickEnds = 0;
    let networkErrors = 0;

    const schedule = (delay: number) => {
      window.clearTimeout(restartTimer);
      if (disposed) return;
      restartTimer = window.setTimeout(start, delay);
    };

    const fail = (message: string) => {
      disposed = true;
      window.clearTimeout(restartTimer);
      if (rec) release(rec);
      rec = null;
      setListening(false);
      setProblem(voiceKey, message);
      setMode(voiceKey, false);
    };

    function start() {
      if (disposed) return;
      if (currentRecognition && currentRecognition !== rec) release(currentRecognition);
      let r: Recognition;
      try {
        r = new Ctor!();
      } catch {
        fail('Sesli cevap başlatılamadı. Yazarak devam edebilirsin.');
        return;
      }
      rec = r;
      currentRecognition = r;
      r.lang = 'tr-TR';
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 3;
      const started = Date.now();

      r.onstart = () => {
        if (!disposed && rec === r) setListening(true);
      };
      r.onresult = event => {
        if (disposed || rec !== r) return;
        let text = '';
        let isFinal = event.results.length > 0;
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          text += (text ? ' ' : '') + (result[0]?.transcript ?? '');
          if (!result.isFinal) isFinal = false;
        }
        text = text.replace(/\s+/g, ' ').trim();
        if (!text) return;
        quickEnds = 0;
        networkErrors = 0;
        const alternatives = [text];
        // Include alternative transcriptions for the latest speech segment.
        const lastIndex = event.results.length - 1;
        const last = event.results[lastIndex];
        if (last) {
          let prefix = '';
          for (let i = 0; i < lastIndex; i++) prefix += (event.results[i][0]?.transcript ?? '') + ' ';
          for (let a = 1; a < last.length && alternatives.length < 3; a++) {
            const alt = (prefix + (last[a]?.transcript ?? '')).trim();
            if (alt && !alternatives.includes(alt)) alternatives.push(alt);
          }
        }
        const locked = callback.current(text.slice(0, 80), alternatives, isFinal);
        if (locked) {
          disposed = true;
          window.clearTimeout(restartTimer);
          release(r);
          rec = null;
          setListening(false);
        }
      };
      r.onerror = event => {
        if (disposed || rec !== r) return;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          fail('Mikrofon izni verilmedi. Tarayıcı ayarlarından izin verebilir veya yazarak devam edebilirsin.');
        } else if (event.error === 'audio-capture') {
          fail('Mikrofon bulunamadı. Yazarak devam edebilirsin.');
        } else if (event.error === 'language-not-supported') {
          fail('Bu tarayıcı sesli cevabı desteklemiyor, yazarak devam edebilirsin.');
        } else if (event.error === 'network') {
          networkErrors++;
          if (networkErrors >= 3) fail('Ses tanıma bağlantısı kurulamadı. Yazarak devam edebilir veya mikrofonu tekrar açabilirsin.');
        }
      };
      r.onend = () => {
        if (currentRecognition === r) currentRecognition = null;
        if (disposed || rec !== r) return;
        rec = null;
        setListening(false);
        if (Date.now() - started < 700) quickEnds++;
        else quickEnds = 0;
        if (quickEnds >= 8) {
          fail('Mikrofon şu anda dinleyemiyor. Yazarak devam edebilir veya mikrofonu tekrar açabilirsin.');
          return;
        }
        schedule(quickEnds > 2 ? 900 : 250);
      };
      try {
        r.start();
      } catch {
        release(r);
        rec = null;
        quickEnds++;
        if (quickEnds >= 3) fail('Sesli cevap başlatılamadı. Yazarak devam edebilirsin.');
        else schedule(700);
      }
    }

    session.current = {
      start,
      stop: () => {
        disposed = true;
        window.clearTimeout(restartTimer);
        if (rec) release(rec);
        rec = null;
        setListening(false);
      },
    };

    // Start directly during the user's click when possible; otherwise start for the new letter.
    if (startImmediately) {
      startImmediately = false;
      start();
    } else {
      schedule(currentRecognition ? 300 : 150);
    }

    return () => {
      disposed = true;
      window.clearTimeout(restartTimer);
      if (rec) release(rec);
      rec = null;
      session.current = null;
    };
  }, [enabled, active, supported, voiceKey]);

  const toggle = useCallback(() => {
    sound.unlock();
    if (!supported) return;
    if (getMode(voiceKey)) {
      session.current?.stop();
      setMode(voiceKey, false);
    } else {
      setProblem(voiceKey, '');
      startImmediately = true;
      setMode(voiceKey, true);
    }
  }, [supported, voiceKey]);

  const disable = useCallback(() => {
    if (!getMode(voiceKey)) return;
    session.current?.stop();
    setMode(voiceKey, false);
  }, [voiceKey]);

  return {
    supported, enabled, listening, toggle, disable,
    problem: !supported ? 'Bu tarayıcı sesli cevabı desteklemiyor, yazarak devam edebilirsin.' : problem,
  };
}

let startImmediately = false;
