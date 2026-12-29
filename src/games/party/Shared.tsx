import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, Send, Trash2, Undo2 } from 'lucide-react';
import { Avatar, Timer, useNow, useRemaining } from '../../components/ui';
import type { GameState, Player } from '../types';
import type { PlayerController } from '../../lib/player';
import { formatScore, load, save, uid } from '../../lib/utils';
import { BOARD_COLOR, BRUSH_SIZES, DRAW_COLORS, applySegment } from './common';
import type { Stroke, StrokeSegment } from './types';
import { PartyVoiceControl, usePartyVoiceGuess } from './PartyVoice';

export function findPlayer(s: GameState, id: string | null | undefined): Player | undefined {
  return s.players.find(p => p.playerId === id);
}

export function PlayerName({ s, id }: { s: GameState; id: string | null | undefined }) {
  const p = findPlayer(s, id);
  return <>{p ? p.name : 'Ayrılan oyuncu'}</>;
}

export function WordMask({ mask, compact = false }: { mask: string[]; compact?: boolean }) {
  const words: { ch: string; i: number }[][] = [[]];
  mask.forEach((ch, i) => {
    if (ch === ' ') words.push([]);
    else words[words.length - 1].push({ ch, i });
  });
  return <div className={'word-mask ' + (compact ? 'compact ' : '') + (mask.length > 24 ? 'long' : '')} aria-label="Kelime ipucu">
    {words.map((w, wi) => <span className="mask-word" key={wi}>
      {w.map(({ ch, i }) => <span key={i} className={'mask-letter ' + (ch ? 'shown' : '')}>{ch || ''}</span>)}
    </span>)}
  </div>;
}

function drawStrokes(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = BOARD_COLOR;
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const st of strokes) {
    const pts = st.points;
    if (pts.length < 2) continue;
    ctx.strokeStyle = st.color;
    ctx.fillStyle = st.color;
    ctx.lineWidth = Math.max(1, st.size * w);
    if (pts.length === 2) {
      ctx.beginPath();
      ctx.arc(pts[0] * w, pts[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0] * w, pts[1] * h);
    for (let i = 2; i < pts.length - 2; i += 2) {
      const x = pts[i] * w;
      const y = pts[i + 1] * h;
      const nx = pts[i + 2] * w;
      const ny = pts[i + 3] * h;
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(pts[pts.length - 2] * w, pts[pts.length - 1] * h);
    ctx.stroke();
  }
}

interface CanvasHandlers {
  down: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  move: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  up: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
}

export function DrawingCanvas({ strokes, className = '', canvasRef, handlers }: {
  strokes: Stroke[];
  className?: string;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  handlers?: CanvasHandlers;
}) {
  const own = useRef<HTMLCanvasElement>(null);
  const ref = canvasRef ?? own;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      drawStrokes(canvas, strokes);
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes, ref]);
  return <canvas ref={ref} className={'drawing-canvas ' + className} aria-label="Çizim tahtası"
    onPointerDown={handlers?.down} onPointerMove={handlers?.move}
    onPointerUp={handlers?.up} onPointerCancel={handlers?.up} onLostPointerCapture={handlers?.up} />;
}

interface LocalDrawing {
  roundId: string;
  strokes: Stroke[];
}

export function DrawingPad({ c, s }: { c: PlayerController; s: GameState }) {
  const p = s.party!;
  const storageKey = 'aile-oyun:drawing:' + s.code;
  const [strokes, setStrokes] = useState<Stroke[]>(() => {
    const saved = load<LocalDrawing>(storageKey, 'session');
    return saved?.roundId === s.roundId ? saved.strokes : p.strokes;
  });
  const strokesRef = useRef(strokes);
  const [color, setColor] = useState(DRAW_COLORS[0]);
  const [size, setSize] = useState(1);
  const [eraser, setEraser] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ pointer: number; id: string } | null>(null);
  const queue = useRef<StrokeSegment[]>([]);
  const roundId = s.roundId;

  const update = (next: Stroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
  };

  const flush = () => {
    if (!queue.current.length) return;
    const segments = queue.current;
    queue.current = [];
    const sent = c.sendGame('draw_stroke', { segments, roundId });
    if (!sent) {
      queue.current = [...segments, ...queue.current];
    }
    save(storageKey, { roundId, strokes: strokesRef.current }, 'session');
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    // Resend the restored drawing after a refresh or reconnect to fill any gaps.
    const resend = () => {
      const segments: StrokeSegment[] = [];
      for (const st of strokesRef.current) {
        for (let i = 0; i < st.points.length; i += 200) {
          segments.push({ id: st.id, color: st.color, size: st.size, start: i, points: st.points.slice(i, i + 200) });
        }
      }
      for (let i = 0; i < segments.length; i += 20) {
        c.sendGame('draw_stroke', { segments: segments.slice(i, i + 20), roundId });
      }
    };
    const saved = load<LocalDrawing>(storageKey, 'session');
    if (saved?.roundId === roundId && saved.strokes.length) resend();
    const id = window.setInterval(() => flushRef.current(), 120);
    window.addEventListener('online', resend);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', resend);
      flushRef.current();
    };
    // The pad is mounted once per round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, roundId, storageKey]);

  const previousStatus = useRef(c.status);
  useEffect(() => {
    if (previousStatus.current !== 'connected' && c.status === 'connected') {
      const segments: StrokeSegment[] = [];
      for (const st of strokesRef.current) {
        for (let i = 0; i < st.points.length; i += 200) {
          segments.push({ id: st.id, color: st.color, size: st.size, start: i, points: st.points.slice(i, i + 200) });
        }
      }
      for (let i = 0; i < segments.length; i += 20) c.sendGame('draw_stroke', { segments: segments.slice(i, i + 20), roundId });
    }
    previousStatus.current = c.status;
  }, [c, c.status, roundId]);

  const point = (e: { clientX: number; clientY: number }) => {
    const rect = canvas.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
    return [clamp((e.clientX - rect.left) / rect.width), clamp((e.clientY - rect.top) / rect.height)];
  };

  const append = (id: string, pts: number[], strokeColor: string, strokeSize: number) => {
    const current = strokesRef.current.find(st => st.id === id);
    const seg: StrokeSegment = { id, color: strokeColor, size: strokeSize, start: current?.points.length ?? 0, points: pts };
    const last = queue.current[queue.current.length - 1];
    if (last && last.id === id && last.start + last.points.length === seg.start && last.points.length + pts.length <= 400) {
      queue.current[queue.current.length - 1] = { ...last, points: [...last.points, ...pts] };
    } else {
      queue.current.push(seg);
    }
    update(applySegment(strokesRef.current, seg));
  };

  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = uid();
    active.current = { pointer: e.pointerId, id };
    append(id, point(e), eraser ? BOARD_COLOR : color, eraser ? BRUSH_SIZES[size] * 2.2 : BRUSH_SIZES[size]);
  };

  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const a = active.current;
    if (!a || a.pointer !== e.pointerId) return;
    e.preventDefault();
    const st = strokesRef.current.find(x => x.id === a.id);
    if (!st) return;
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const source = events.length ? events : [e.nativeEvent];
    const pts: number[] = [];
    let lx = st.points[st.points.length - 2];
    let ly = st.points[st.points.length - 1];
    for (const ev of source) {
      const [x, y] = point(ev);
      if (Math.hypot(x - lx, y - ly) < 0.004) continue;
      pts.push(x, y);
      lx = x; ly = y;
    }
    for (let i = 0; i < pts.length; i += 400) append(a.id, pts.slice(i, i + 400), st.color, st.size);
  };

  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current?.pointer !== e.pointerId) return;
    active.current = null;
    flush();
  };

  const undo = () => {
    flush();
    const last = strokesRef.current[strokesRef.current.length - 1];
    if (!last) return;
    active.current = null;
    const next = strokesRef.current.slice(0, -1);
    update(next);
    c.sendGame('draw_undo', { strokeId: last.id, roundId });
    save(storageKey, { roundId, strokes: next }, 'session');
  };

  const clear = () => {
    queue.current = [];
    active.current = null;
    update([]);
    c.sendGame('draw_clear', { roundId });
    save(storageKey, { roundId, strokes: [] }, 'session');
  };

  return <div className="drawing-pad">
    <div className="pad-board">
      <DrawingCanvas strokes={strokes} className="editable" canvasRef={canvas} handlers={{ down, move, up }} />
    </div>
    <div className="draw-tools glass">
      <div className="color-swatches">
        {DRAW_COLORS.map((cl, i) => <button key={cl} type="button"
          className={'swatch ' + (!eraser && color === cl ? 'selected' : '')}
          style={{ background: cl }} aria-label={'Renk ' + (i + 1)} aria-pressed={!eraser && color === cl}
          onClick={() => { setColor(cl); setEraser(false); }} />)}
      </div>
      <div className="brush-tools">
        <div className="brush-sizes">
          {BRUSH_SIZES.map((_, i) => <button key={i} type="button"
            className={'brush ' + (size === i ? 'selected' : '')}
            aria-label={['İnce fırça', 'Orta fırça', 'Kalın fırça'][i]} aria-pressed={size === i}
            onClick={() => setSize(i)}>
            <i style={{ width: 6 + i * 6, height: 6 + i * 6 }} />
          </button>)}
        </div>
        <button type="button" className={'draw-tool ' + (eraser ? 'selected' : '')} aria-label="Silgi" aria-pressed={eraser} onClick={() => setEraser(v => !v)}><Eraser size={19} /></button>
        <button type="button" className="draw-tool" aria-label="Geri al" disabled={!strokes.length} onClick={undo}><Undo2 size={19} /></button>
        <button type="button" className="draw-tool" aria-label="Temizle" disabled={!strokes.length} onClick={clear}><Trash2 size={19} /></button>
      </div>
    </div>
  </div>;
}

export function GuessForm({ c, s, placeholder = 'Tahminini yaz…' }: { c: PlayerController; s: GameState; placeholder?: string }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const lastSent = useRef(0);
  const id = c.session.player.playerId;
  const feedback = s.party?.feedback[id];
  const stage = s.party?.stage;
  const voiceActive = stage === 'drawing' || stage === 'puzzle';
  const voice = usePartyVoiceGuess(c, s, { active: voiceActive, onHeard: spoken => setText(spoken) });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    const now = Date.now();
    if (now - lastSent.current < 450) return;
    if (c.sendGame('player_guess', { text: value })) {
      lastSent.current = now;
      setText('');
    }
    input.current?.focus();
  };

  return <div className="guess-area">
    <div className={'guess-feedback ' + (feedback?.kind ?? '')} aria-live="polite" key={feedback?.id ?? 'none'}>
      {feedback?.text ?? 'Aklına gelen ilk cevabı yaz ya da sesli söyle!'}
    </div>
    <form className="guess-form" onSubmit={submit}>
      <input ref={input} className="input" value={text} onChange={e => setText(e.target.value)}
        placeholder={placeholder} aria-label="Tahminin" maxLength={80}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" />
      <button className="btn btn-primary" type="submit" disabled={!text.trim()} aria-label="Tahmini gönder"><Send size={20} /></button>
    </form>
    <PartyVoiceControl voice={voice} active={voiceActive} />
  </div>;
}

export function GuessFeed({ s, compact = false }: { s: GameState; compact?: boolean }) {
  const now = useNow(500);
  const p = s.party!;
  const items = p.feed.filter(f => f.correct || now - f.at < 12000 || p.stage === 'result').slice(compact ? -4 : -8);
  return <div className={'guess-feed ' + (compact ? 'compact' : '')}>
    {!items.length && <div className="feed-empty">İlk tahmin bekleniyor… 💬</div>}
    {items.map(f => {
      const player = findPlayer(s, f.playerId);
      return <div key={f.id} className={'feed-item ' + (f.correct ? 'correct' : '')}>
        {player && <Avatar player={player} size="sm" />}
        <div>
          {f.correct
            ? <strong>🎉 {player?.name ?? 'Oyuncu'} bildi!</strong>
            : <><small>{player?.name ?? 'Oyuncu'}</small><span>{f.text}</span></>}
        </div>
      </div>;
    })}
  </div>;
}

export function Countdown({ s, offset = 0, mobile = false }: { s: GameState; offset?: number; mobile?: boolean }) {
  const remaining = useRemaining(s, offset);
  const sec = Math.max(1, Math.ceil(remaining / 1000));
  return <div className={'countdown ' + (mobile ? 'mobile' : '')} key={sec}>{sec}</div>;
}

export function PartyTimer({ s, offset = 0, compact = false }: { s: GameState; offset?: number; compact?: boolean }) {
  if (!s.endsAt) return null;
  return <Timer state={s} offset={offset} compact={compact} />;
}

export function EmojiDisplay({ emojis, compact = false }: { emojis: string; compact?: boolean }) {
  const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('tr', { granularity: 'grapheme' }) : null;
  const parts = segmenter ? Array.from(segmenter.segment(emojis), x => x.segment) : [...emojis];
  return <div className={'emoji-display ' + (compact ? 'compact' : '')} aria-label={emojis}>
    {parts.map((e, i) => <span key={i} style={{ animationDelay: (i * 0.12) + 's' }} aria-hidden="true">{e}</span>)}
  </div>;
}

export function SolvedList({ s }: { s: GameState }) {
  const p = s.party!;
  return <div className="solved-list">
    {s.players.filter(x => s.participants.includes(x.playerId)).map(x => {
      const isDrawer = x.playerId === p.drawerId;
      const solved = p.solved[x.playerId];
      return <div className={'solved-player ' + (solved ? 'done' : '')} key={x.playerId}>
        <Avatar player={x} size="sm" />
        <strong>{x.name}</strong>
        <span>{isDrawer ? '🎨 Çiziyor' : solved ? '✓ +' + formatScore(solved.points) : x.online ? 'Düşünüyor…' : 'Bağlantı yok'}</span>
      </div>;
    })}
  </div>;
}
