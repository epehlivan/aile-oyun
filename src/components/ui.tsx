import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Maximize, Minimize, Volume2, VolumeX, X } from 'lucide-react';
import { sound } from '../lib/sound';
import { formatScore, joinUrl } from '../lib/utils';
import type { ConnectionStatus } from '../lib/connection';
import type { FloatingReaction } from '../lib/host';
import type { GameState, Player } from '../games/types';
import { awardsFor, rankOf, sortedPlayers } from '../games/quiz/engine';
import { eliminationPlayers, isLingoEliminated } from '../games/words/ranking';

export const OPTIONS = [
  { shape: '▲', color: 'red', label: 'Kırmızı üçgen' },
  { shape: '◆', color: 'blue', label: 'Mavi baklava' },
  { shape: '●', color: 'yellow', label: 'Sarı daire' },
  { shape: '■', color: 'green', label: 'Yeşil kare' },
];

export function Logo({ onClick, compact = false }: { onClick?: () => void; compact?: boolean }) {
  const content = <>
    <span className="logo-mark"><span>✦</span></span>
    <span className="logo-text">Aile<span>Oyun</span></span>
  </>;
  return onClick
    ? <button className={'logo ' + (compact ? 'compact' : '')} onClick={onClick} aria-label="Aile Oyun ana ekran">{content}</button>
    : <div className={'logo ' + (compact ? 'compact' : '')}>{content}</div>;
}

export function Backdrop() {
  return <div className="backdrop" aria-hidden="true">
    <div className="orb orb-a" /><div className="orb orb-b" /><div className="orb orb-c" />
    <div className="grid-overlay" />
    <span className="spark s1">✦</span><span className="spark s2">✧</span>
    <span className="spark s3">✦</span><span className="spark s4">✧</span>
  </div>;
}

export function SoundButton() {
  const muted = useSyncExternalStore(sound.subscribe, sound.isMuted);
  return <button className="icon-btn" onClick={sound.toggle} title={muted ? 'Sesi aç' : 'Sesi kapat'} aria-label={muted ? 'Sesi aç' : 'Sesi kapat'} aria-pressed={!muted}>
    {muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
  </button>;
}

export function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const fn = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', fn);
    return () => document.removeEventListener('fullscreenchange', fn);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return <button className="icon-btn fullscreen-btn" title={full ? 'Tam ekrandan çık' : 'Tam ekran'} aria-label={full ? 'Tam ekrandan çık' : 'Tam ekran'}
    onClick={() => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().catch(() => undefined);
    }}>
    {full ? <Minimize size={20} /> : <Maximize size={20} />}
  </button>;
}

export function ConnectionBadge({ status, hostOnline = true }: { status: ConnectionStatus; hostOnline?: boolean }) {
  const ok = status === 'connected' && hostOnline;
  const text = status === 'connecting' ? 'Bağlanıyor…' : !hostOnline && status === 'connected' ? 'Ana ekran bekleniyor' : ok ? 'Canlı bağlantı' : 'Yeniden bağlanıyor…';
  return <span className={'connection ' + (ok ? 'ok' : 'bad')}><i />{text}</span>;
}

export function Avatar({ player, size = 'md' }: { player: Pick<Player, 'avatar' | 'name'> & { online?: boolean }; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const colors = ['#8b5cf6', '#ec4899', '#0ea5e9', '#f59e0b', '#10b981', '#6366f1'];
  let hash = 0;
  for (const c of player.name) hash = (hash + c.charCodeAt(0)) % colors.length;
  return <span className={'avatar avatar-' + size + (player.online === false ? ' offline' : '')}
    style={{ '--avatar-color': colors[hash] } as React.CSSProperties} aria-hidden="true">
    {player.avatar}
    {player.online === false && <i className="offline-dot" />}
  </span>;
}

export function QR({ code, small = false }: { code: string; small?: boolean }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(joinUrl(code), {
      width: 480, margin: 1, errorCorrectionLevel: 'M',
      color: { dark: '#21134d', light: '#ffffff' },
    }).then(url => { if (active) setSrc(url); }).catch(() => undefined);
    return () => { active = false; };
  }, [code]);
  return <div className={'qr ' + (small ? 'small' : '')}>
    {src ? <img src={src} alt={code + ' odasına katılmak için QR kod'} /> : <span className="spinner" />}
  </div>;
}

export function CopyButton({ text, label = 'Davet bağlantısını kopyala', className = 'btn btn-ghost' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return <button className={className} onClick={async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }}>
    {copied ? <Check size={18} /> : <Copy size={18} />}
    {copied ? 'Kopyalandı!' : label}
  </button>;
}

export function Modal({ children, onClose, title }: { children: ReactNode; onClose: () => void; title: string }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [onClose]);
  return <div className="modal-backdrop" onClick={onClose}>
    <div className="modal glass" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
      <button className="icon-btn modal-close" onClick={onClose} aria-label="Kapat"><X size={20} /></button>
      <h2>{title}</h2>
      {children}
    </div>
  </div>;
}

export function useNow(interval = 100) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(id);
  }, [interval]);
  return now;
}

export function useRemaining(state: GameState, offset = 0) {
  const now = useNow(100);
  return Math.max(0, state.endsAt ? state.endsAt - (now + offset) : 0);
}

export function Timer({ state, offset = 0, compact = false }: { state: GameState; offset?: number; compact?: boolean }) {
  const remaining = useRemaining(state, offset);
  const seconds = Math.ceil(remaining / 1000);
  const pct = state.duration ? Math.max(0, Math.min(100, remaining / state.duration * 100)) : 0;
  return <div className={'timer ' + (compact ? 'compact' : '') + (seconds <= 5 ? ' urgent' : '')}>
    <div className="timer-track"><div className="timer-fill" style={{ width: pct + '%' }} /></div>
    <div className="timer-number" aria-label={seconds + ' saniye kaldı'}>{seconds}</div>
  </div>;
}

export function Reactions({ reactions }: { reactions: FloatingReaction[] }) {
  return <div className="reactions-layer" aria-hidden="true">
    {reactions.map(r => <div className="floating-reaction" key={r.id} style={{ left: r.x + '%' }}>
      <span>{r.emoji}</span><small>{r.name}</small>
    </div>)}
  </div>;
}

export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr; canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const colors = ['#ff4f81', '#ffd84d', '#38bdf8', '#a78bfa', '#34d399', '#fb923c', '#ffffff'];
    const particles = Array.from({ length: width < 600 ? 85 : 180 }, (_, i) => ({
      x: i % 3 === 0 ? width / 2 : Math.random() * width,
      y: i % 3 === 0 ? height * 0.45 : -Math.random() * height,
      vx: (Math.random() - 0.5) * (i % 3 === 0 ? 16 : 3),
      vy: i % 3 === 0 ? -Math.random() * 13 - 4 : Math.random() * 3 + 2,
      size: Math.random() * 7 + 5,
      rotation: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.2,
      color: colors[i % colors.length],
      round: i % 4 === 0,
    }));
    let frame = 0;
    const start = performance.now();
    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const elapsed = t - start;
      for (const p of particles) {
        p.vy += 0.09;
        p.vx *= 0.992;
        if (p.vy > 3.5) p.vy = 3.5;
        p.x += p.vx; p.y += p.vy; p.rotation += p.spin;
        if (p.y > height + 20 && elapsed < 4500) {
          p.y = -20; p.x = Math.random() * width; p.vy = 2;
        }
        ctx.save();
        ctx.globalAlpha = elapsed > 6500 ? Math.max(0, 1 - (elapsed - 6500) / 1500) : 1;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        }
        ctx.restore();
      }
      if (elapsed < 8000) frame = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

export function Leaderboard({ state, me, limit }: { state: GameState; me?: string; limit?: number }) {
  const finalOrder = state.phase === 'final' ? eliminationPlayers(state) : null;
  const players = finalOrder ?? sortedPlayers(state.players);
  const shown = limit ? players.slice(0, limit) : players;
  const max = Math.max(1, ...players.map(p => p.score));
  return <div className="leaderboard">
    {shown.map((p, i) => {
      const rank = finalOrder ? i + 1 : rankOf(state.players, p.playerId);
      const previous = state.previousRanks[p.playerId];
      const gained = state.reveal?.results[p.playerId]?.points ?? 0;
      return <div key={p.playerId} className={'leader-row ' + (p.playerId === me ? 'me ' : '') + (rank === 1 ? 'first' : '')}
        style={{ animationDelay: i * 65 + 'ms' }}>
        <span className="leader-rank">{rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : rank}</span>
        <Avatar player={p} size="sm" />
        <div className="leader-info">
          <div className="leader-name">
            <strong>{p.name}{p.playerId === me ? ' (sen)' : ''}</strong>
            {isLingoEliminated(state, p.playerId) && <span className="lg-eliminated-tag">Elendi</span>}
            {p.streak >= 2 && <span className="streak">🔥 {p.streak}</span>}
            {previous && previous > rank && <span className="rank-up">↑ {previous - rank}</span>}
          </div>
          <div className="leader-track"><div style={{ width: (p.score / max * 100) + '%' }} /></div>
        </div>
        {gained > 0 && <span className="leader-gain">+{formatScore(gained)}</span>}
        <strong className="leader-score">{formatScore(p.score)}</strong>
      </div>;
    })}
  </div>;
}

export function Podium({ state, compact = false }: { state: GameState; compact?: boolean }) {
  const finalOrder = state.phase === 'final' ? eliminationPlayers(state) : null;
  const top = (finalOrder ?? sortedPlayers(state.players)).slice(0, 3);
  const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
  return <div className={'podium ' + (compact ? 'compact' : '')}>
    {order.map(i => {
      const p = top[i];
      const rank = finalOrder ? i + 1 : rankOf(state.players, p.playerId);
      return <div className={'podium-item place-' + (i + 1)} key={p.playerId}>
        {i === 0 && <div className="crown">👑</div>}
        <Avatar player={p} size={compact ? 'lg' : 'xl'} />
        <strong className="podium-name">{p.name}</strong>
        <span className="podium-score">{formatScore(p.score)} <small>puan</small></span>
        <div className="podium-block"><span>{rank}</span></div>
      </div>;
    })}
  </div>;
}

export function Awards({ state }: { state: GameState }) {
  // Quiz ödülleri (En Hızlı Parmak, Seri Ustası, Bilgi Küpü) yalnızca bilgi yarışmasında anlamlı.
  if (state.gameId !== 'quiz') return null;
  const awards = awardsFor(state.players);
  if (!awards.length) return null;
  return <div className="awards">
    {awards.map(a => <div className="award glass" key={a.title}>
      <span className="award-icon">{a.emoji}</span>
      <div><small>{a.title}</small><strong>{a.player.avatar} {a.player.name}</strong><span>{a.detail}</span></div>
    </div>)}
  </div>;
}
