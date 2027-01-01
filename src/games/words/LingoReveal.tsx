import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { GameState, HostState } from '../types';
import { LINGO_TILE_MS, playLingoSequence, stopLingoAudio, useLingoSpelling } from './lingoAudio';
import type { LingoProgress, TileMark } from './types';

const allGreen: TileMark[] = ['green', 'green', 'green', 'green', 'green'];

export function LingoSpellingButton() {
  const { enabled, toggle } = useLingoSpelling();
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return <button type="button" className={'lg-spelling-toggle ' + (enabled ? 'on' : '')}
    onClick={toggle} aria-pressed={enabled}
    title={enabled ? 'Harfleri sesli okumayı kapat' : 'Harfleri sesli okumayı aç'}>
    {enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
    <span>Harf okuma: {enabled ? 'Açık' : 'Kapalı'}</span>
  </button>;
}

// Cancel audio when leaving a round or the Lingo game.
export function useLingoAudioLifecycle(s: GameState) {
  const phase = s.phase;
  const round = s.roundId;
  useEffect(() => {
    return () => stopLingoAudio();
  }, [phase, round]);
}

export function LingoReveal({ s, host = false, small = false }: { s: GameState; host?: boolean; small?: boolean }) {
  const word = s.words?.answer ?? '';
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let active = true;
    const timers: number[] = [];
    setShown(0);
    for (let i = 0; i < Math.max(1, Array.from(word).length); i++) {
      timers.push(window.setTimeout(() => { if (active) setShown(i + 1); }, i * LINGO_TILE_MS));
    }
    if (host) {
      playLingoSequence({ word, marks: allGreen, kind: 'reveal', spell: true });
    }
    return () => {
      active = false;
      timers.forEach(t => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.roundId, word, host]);

  return <div className={'lg-reveal ' + (small ? 'small' : '')} aria-label={'Doğru kelime: ' + word}>
    {Array.from(word).map((ch, i) =>
      <span key={i} className={'lg-tile ' + (i < shown ? 'green lg-flip-now' : 'lg-unrevealed')}>{i < shown ? ch : ''}</span>)}
  </div>;
}

export interface LingoAnimation {
  [playerId: string]: { row: number; shown: number };
}

// Animate newly received guesses. Existing guesses remain visible after a refresh.
export function useLingoGuessAnimation(s: GameState, options: {
  host?: boolean;
  playerId?: string;
  localGuesses?: () => string[];
}) {
  const w = s.words!;
  const [animation, setAnimation] = useState<LingoAnimation>({});
  const previous = useRef<{ round: string; counts: Record<string, number> } | null>(null);
  const timers = useRef(new Map<string, number[]>());
  const latest = useRef(options);
  latest.current = options;

  const signature = Object.entries(w.lingo).map(([id, p]) => id + ':' + p.guesses.length).join('|');

  useEffect(() => {
    const counts = Object.fromEntries(Object.entries(w.lingo).map(([id, p]) => [id, p.guesses.length]));
    const prev = previous.current;
    previous.current = { round: s.roundId, counts };
    if (!prev || prev.round !== s.roundId) return;

    const changed: { id: string; progress: LingoProgress; row: number }[] = [];
    for (const [id, progress] of Object.entries(w.lingo)) {
      if (!latest.current.host && id !== latest.current.playerId) continue;
      if (progress.guesses.length > (prev.counts[id] ?? 0)) {
        changed.push({ id, progress, row: progress.guesses.length - 1 });
      }
    }
    if (!changed.length) return;

    for (const { id, row } of changed) {
      (timers.current.get(id) ?? []).forEach(t => window.clearTimeout(t));
      const list: number[] = [];
      setAnimation(a => ({ ...a, [id]: { row, shown: 0 } }));
      const cols = w.wordLength ?? 5;
      for (let i = 0; i < cols; i++) {
        list.push(window.setTimeout(() => {
          setAnimation(a => ({ ...a, [id]: { row, shown: i + 1 } }));
        }, i * LINGO_TILE_MS));
      }
      list.push(window.setTimeout(() => {
        setAnimation(a => {
          const next = { ...a };
          delete next[id];
          return next;
        });
        timers.current.delete(id);
      }, cols * LINGO_TILE_MS + 200));
      timers.current.set(id, list);
    }

    if (w.stage !== 'playing') return;
    if (latest.current.host) {
      // Announce one newly solved word; other guesses only play tile tones.
      const solved = changed.find(x => x.progress.status === 'solved');
      const item = solved ?? changed[changed.length - 1];
      playLingoSequence({
        word: solved ? ((s as HostState).wordsSecret?.answer ?? '') : '',
        marks: item.progress.guesses[item.row].marks,
        kind: solved ? 'solve' : 'guess',
        spell: !!solved,
        preserveSolve: true,
      });
    } else {
      const item = changed[0];
      playLingoSequence({
        word: latest.current.localGuesses?.()[item.row] ?? '',
        marks: item.progress.guesses[item.row].marks,
        kind: item.progress.status === 'solved' ? 'solve' : 'guess',
        spell: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.roundId, signature]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach(list => list.forEach(t => window.clearTimeout(t)));
      map.clear();
    };
  }, [s.roundId]);

  return animation;
}

export function animatedMark(mark: TileMark | undefined, animation: LingoAnimation, id: string, row: number, col: number) {
  const a = animation[id];
  if (!mark || !a || a.row !== row) return { mark, className: '' };
  if (col >= a.shown) return { mark: undefined, className: ' lg-unrevealed' };
  return { mark, className: ' lg-flip-now' };
}

