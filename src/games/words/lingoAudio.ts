import { useSyncExternalStore } from 'react';
import { sound } from '../../lib/sound';
import { load, save } from '../../lib/utils';
import { turkishUpper } from './lingoWords';
import type { TileMark } from './types';

export const LINGO_TILE_MS = 220;

const pronunciations: Record<string, string> = {
  A: 'A', B: 'Be', C: 'Ce', Ç: 'Çe', D: 'De', E: 'E', F: 'Fe', G: 'Ge',
  Ğ: 'Yumuşak ge', H: 'He', I: 'I', İ: 'İ', J: 'Je', K: 'Ke', L: 'Le',
  M: 'Me', N: 'Ne', O: 'O', Ö: 'Ö', P: 'Pe', R: 'Re', S: 'Se', Ş: 'Şe',
  T: 'Te', U: 'U', Ü: 'Ü', V: 'Ve', Y: 'Ye', Z: 'Ze',
};

const spellingKey = 'aile-oyun:lingo-spelling-v2';
// Off by default so spoken letters never feed back into the player's microphone.
let spelling = load<boolean>(spellingKey) === true;
const listeners = new Set<() => void>();
let generation = 0;
let timers: number[] = [];
let speaking = false;
let currentKind: 'guess' | 'solve' | 'reveal' | null = null;
let retained: SpeechSynthesisUtterance[] = [];

function cancelSynthesis() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch { /* Speech is optional. */ }
  retained = [];
}

export function stopLingoAudio() {
  generation++;
  timers.forEach(t => window.clearTimeout(t));
  timers = [];
  if (speaking) cancelSynthesis();
  speaking = false;
  currentKind = null;
}

function later(fn: () => void, ms: number, gen: number) {
  const t = window.setTimeout(() => {
    timers = timers.filter(x => x !== t);
    if (gen === generation) fn();
  }, ms);
  timers.push(t);
}

export function primeLingoSpeech() {
  sound.unlock();
  if (sound.isMuted() || !spelling) return;
  try {
    if ('speechSynthesis' in window && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
      // Unlock speech synthesis during a user gesture on mobile browsers.
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      u.lang = 'tr-TR';
      window.speechSynthesis.speak(u);
    }
  } catch { /* Speech is optional. */ }
}

function turkishVoice(): SpeechSynthesisVoice | null {
  try {
    const voices = window.speechSynthesis.getVoices();
    return voices.find(v => v.lang.toLowerCase().replace('_', '-') === 'tr-tr')
      ?? voices.find(v => v.lang.toLowerCase().startsWith('tr'))
      ?? null;
  } catch {
    return null;
  }
}

function speak(text: string, gen: number, onDone?: () => void) {
  if (gen !== generation || sound.isMuted() || !spelling) return;
  try {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      onDone?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    u.rate = 1.05;
    u.pitch = 1;
    const voice = turkishVoice();
    if (voice) u.voice = voice;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      retained = retained.filter(x => x !== u);
      if (gen === generation) onDone?.();
    };
    u.onend = finish;
    u.onerror = finish;
    retained.push(u);
    speaking = true;
    window.speechSynthesis.speak(u);
  } catch {
    onDone?.();
  }
}

export function playLingoSequence(options: {
  word?: string;
  marks: TileMark[];
  kind: 'guess' | 'solve' | 'reveal';
  spell?: boolean;
  onTile?: (index: number) => void;
  onDone?: () => void;
  preserveSolve?: boolean;
}) {
  const { word = '', marks, kind, spell = false, onTile, onDone } = options;

  // Keep an ongoing solved-word announcement on the TV when another player guesses.
  if (kind !== 'reveal' && currentKind === 'solve' && speaking && options.preserveSolve) {
    return () => {};
  }

  stopLingoAudio();
  const gen = generation;
  currentKind = kind;
  const letters = Array.from(turkishUpper(word));
  const useSpeech = spell && letters.length >= 4 && letters.length <= 7 && !sound.isMuted() && spelling;
  let spoken = 0;
  let tilesDone = false;
  let fullSaid = false;

  const sayFull = () => {
    if (fullSaid || gen !== generation || !tilesDone || spoken < letters.length) return;
    fullSaid = true;
    speak(word.toLocaleLowerCase('tr-TR'), gen, () => {
      if (gen === generation) {
        speaking = false;
        currentKind = null;
      }
    });
  };

  marks.forEach((mark, i) => {
    later(() => {
      onTile?.(i);
      sound.lingoTile(mark, i);
      if (useSpeech) {
        speak(pronunciations[letters[i]] ?? letters[i], gen, () => {
          spoken++;
          sayFull();
        });
      }
    }, i * LINGO_TILE_MS, gen);
  });

  later(() => {
    tilesDone = true;
    onDone?.();
    if (marks.length >= 4 && marks.every(m => m === 'green')) sound.lingoFanfare();
    if (useSpeech) sayFull();
    else currentKind = null;
  }, marks.length * LINGO_TILE_MS, gen);

  return () => {
    if (gen === generation) stopLingoAudio();
  };
}

if (typeof window !== 'undefined') {
  sound.subscribe(() => {
    if (sound.isMuted()) {
      // Stop speech immediately; visual animations are completed by their own fallback timers.
      const wasSpeaking = speaking;
      speaking = false;
      if (wasSpeaking) cancelSynthesis();
      stopLingoAudio();
      cancelSynthesis();
    }
  });
  window.addEventListener('pagehide', stopLingoAudio);
}

export function useLingoSpelling() {
  const enabled = useSyncExternalStore(
    fn => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    () => spelling,
  );
  const toggle = () => {
    spelling = !spelling;
    save(spellingKey, spelling);
    if (!spelling) {
      stopLingoAudio();
      cancelSynthesis();
    }
    listeners.forEach(fn => fn());
  };
  return { enabled, toggle };
}
