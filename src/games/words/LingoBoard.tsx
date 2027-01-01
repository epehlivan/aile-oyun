import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../types';
import type { PlayerController } from '../../lib/player';
import { formatScore } from '../../lib/utils';
import { LINGO_TILE_MS, playLingoSequence } from './lingoAudio';
import { TURKISH_ALPHABET } from './lingoWords';
import { markLabels } from './labels';
import type { LingoGuess, LingoProgress, TileMark } from './types';
import { LINGO_STEAL_POINTS } from './types';

export function ownLingoPoints(p: LingoProgress | undefined): number {
  return p ? p.points - (p.stealPoints ?? 0) : 0;
}

export function lingoLetters(s: GameState, revealed = Infinity): Record<string, TileMark> {
  const w = s.words!;
  const id = w.turn?.playerId ?? '';
  const result: Record<string, TileMark> = {};
  if (w.first) result[w.first] = 'green';
  const priority: Record<TileMark, number> = { gray: 1, yellow: 2, green: 3 };
  const guesses = w.lingo[id]?.guesses ?? [];
  guesses.forEach((g, row) => {
    const chars = Array.from(g.word ?? '');
    g.marks.forEach((mark, col) => {
      const ch = chars[col];
      if (!ch) return;
      if (row === guesses.length - 1 && col >= revealed) return;
      const old = result[ch];
      if (!old || priority[mark] > priority[old]) result[ch] = mark;
    });
  });
  return result;
}

export function useLingoBoardAnimation(s: GameState, audio: 'host' | 'player' | 'none') {
  const w = s.words!;
  const id = w.turn?.playerId ?? '';
  const guesses = w.lingo[id]?.guesses ?? [];
  const count = guesses.length;
  const cols = w.wordLength ?? 5;
  const key = s.roundId + ':' + id;
  const previous = useRef({ key, count });
  const [anim, setAnim] = useState<{ key: string; row: number; shown: number } | null>(null);
  const timers = useRef<number[]>([]);
  const latest = useRef({ guesses, audio });
  latest.current = { guesses, audio };

  useEffect(() => {
    const prev = previous.current;
    previous.current = { key, count };
    if (prev.key !== key) {
      timers.current.forEach(t => window.clearTimeout(t));
      timers.current = [];
      setAnim(null);
      return;
    }
    if (count <= prev.count) return;
    timers.current.forEach(t => window.clearTimeout(t));
    const row = count - 1;
    const guess = latest.current.guesses[row];
    setAnim({ key, row, shown: 0 });
    timers.current = [];
    for (let i = 0; i < cols; i++) {
      timers.current.push(window.setTimeout(() => setAnim({ key, row, shown: i + 1 }), i * LINGO_TILE_MS + 60));
    }
    timers.current.push(window.setTimeout(() => setAnim(null), cols * LINGO_TILE_MS + 300));
    if (latest.current.audio !== 'none' && guess) {
      playLingoSequence({
        word: guess.word ?? '',
        marks: guess.marks,
        kind: guess.marks.every(m => m === 'green') ? 'solve' : 'guess',
        spell: latest.current.audio === 'host',
      });
    }
  }, [key, count]);

  useEffect(() => () => {
    timers.current.forEach(t => window.clearTimeout(t));
    timers.current = [];
  }, []);

  // Before the effect runs, keep the newly submitted row visually unrevealed.
  const prev = previous.current;
  const pending = prev.key === key && count > prev.count;
  const current = anim && anim.key === key ? anim : pending ? { key, row: count - 1, shown: 0 } : null;
  // During and after a steal, every clue from the original turn is visible.
  return w.kind === 'lingo' && w.steal ? null : current;
}

export function LingoBoard({ s, draft, animation, size = 'phone' }: {
  s: GameState;
  draft?: string;
  animation: ReturnType<typeof useLingoBoardAnimation>;
  size?: 'tv' | 'phone';
}) {
  const w = s.words!;
  const id = w.turn?.playerId ?? '';
  const guesses = w.lingo[id]?.guesses ?? [];
  const live = draft ?? w.turn?.draft ?? '';
  const stolen = w.steal?.winnerId && w.answer ? w.answer : null;
  const cols = w.wordLength ?? (w.answer ? Array.from(w.answer).length : 5);
  const extra = !!stolen && guesses.length >= 5;
  return <div className={'lt-board lt-board-' + size + (extra ? ' ls-extra' : '') + ' lt-cols-' + cols} style={{ '--cols': cols } as CSSProperties} aria-label="Kelime Avı tahmin tablosu" data-testid="lingo-board">
    {Array.from({ length: extra ? 6 : 5 }, (_, row) => {
      const stolenRow = !!stolen && row === guesses.length;
      const guess: LingoGuess | undefined = stolenRow
        ? { word: stolen!, marks: Array.from({ length: Array.from(stolen!).length }, () => 'green' as const) }
        : guesses[row];
      const current = row === guesses.length && w.stage === 'playing';
      const chars = guess ? Array.from(guess.word ?? '') : current ? Array.from(live || w.first) : [];
      return <div className={'lt-row' + (current ? ' current' : '') + (stolenRow ? ' ls-stolen-row' : '')} key={s.roundId + ':' + row} data-row={row}>
        {Array.from({ length: cols }, (_, col) => {
          const ch = chars[col] ?? '';
          const hiddenColor = !!guess && !!animation && animation.row === row && col >= animation.shown;
          const mark = guess && !hiddenColor ? guess.marks[col] : undefined;
          const flipping = !!mark && !!animation && animation.row === row;
          const cls = mark ?? (current && col === 0 ? 'lt-fixed' : ch ? 'filled' : 'empty');
          return <span key={col}
            className={'lt-tile ' + cls + (flipping ? ' flip' : '')}
            data-mark={mark ?? ''}
            aria-label={mark ? (ch || 'Harf') + ': ' + markLabels[mark] : ch || 'Boş'}>
            {ch}
          </span>;
        })}
      </div>;
    })}
  </div>;
}

export function LingoAlphabet({ s, animation, compact = false }: {
  s: GameState;
  animation: ReturnType<typeof useLingoBoardAnimation>;
  compact?: boolean;
}) {
  const marks = lingoLetters(s, animation ? animation.shown : Infinity);
  const groups: { mark: TileMark; label: string }[] = [
    { mark: 'green', label: 'Doğru yerde' },
    { mark: 'yellow', label: 'Kelimede var' },
    { mark: 'gray', label: 'Kelimede yok' },
  ];
  return <section className={'lt-alphabet ' + (compact ? 'compact' : '')} aria-label="Türkçe harf durumu" data-testid="lingo-alphabet">
    <div className="lt-alphabet-head">
      <strong>Harf tablosu</strong>
      <div className="lt-legend">
        {groups.map(g => {
          const list = TURKISH_ALPHABET.filter(ch => marks[ch] === g.mark);
          return <span key={g.mark} className={'lt-legend-' + g.mark}>
            <i />{g.label}<b>{list.length ? list.join(' ') : '—'}</b>
          </span>;
        })}
      </div>
    </div>
    <div className="lt-alphabet-grid">
      {TURKISH_ALPHABET.map(ch => {
        const mark = marks[ch];
        return <span key={ch} className={'lt-letter ' + (mark ?? 'unused')} data-letter={ch}
          data-status={mark ?? 'unused'} aria-label={ch + ': ' + (mark ? markLabels[mark] : 'Henüz denenmedi')}>
          {ch}
        </span>;
      })}
    </div>
  </section>;
}

export function turnMessage(s: GameState): string {
  const w = s.words!;
  const turn = w.turn;
  if (!turn) return '';
  const p = s.players.find(x => x.playerId === turn.playerId);
  const name = p?.name ?? 'Oyuncu';
  const progress = w.lingo[turn.playerId];
  const answer = progress?.answer ?? w.answer ?? '';
  if (turn.reason === 'solved') {
    return '🎉 ' + name + ' ' + (progress?.guesses.length ?? 0) + '. denemede bildi! +' + formatScore(ownLingoPoints(progress)) + ' puan';
  }
  if (w.steal?.winnerId) {
    const winner = s.players.find(x => x.playerId === w.steal!.winnerId);
    return '🎉 ' + (winner?.name ?? 'Oyuncu') + ' kelimeyi çaldı! +' + formatScore(LINGO_STEAL_POINTS) + ' puan';
  }
  if (turn.reason === 'timeout') return 'Süre doldu! Kelime: ' + answer;
  if (turn.reason === 'exhausted') return 'Deneme hakları bitti! Kelime: ' + answer;
  if (turn.reason === 'removed') return 'Oyuncu ayrıldı. Kelime: ' + answer;
  return 'Sıra geçildi. Kelime: ' + answer;
}

export function LingoReactions({ c }: { c: PlayerController }) {
  const last = useRef(0);
  const [sent, setSent] = useState('');
  return <div className="lt-reactions">
    <div>
      {['👏', '🔥', '😱', '😂'].map(emoji =>
        <button type="button" key={emoji} aria-label={'Tepki gönder ' + emoji} onClick={() => {
          const now = Date.now();
          if (now - last.current < 700) return;
          last.current = now;
          c.react(emoji);
          setSent(emoji);
        }}>{emoji}</button>)}
    </div>
    <small aria-live="polite">{sent ? sent + ' büyük ekrana gönderildi!' : 'Yarışmacıya emoji gönder'}</small>
  </div>;
}
