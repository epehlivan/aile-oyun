import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getGame } from '../games/registry';

function GuideContent({ gameId }: { gameId: string }) {
  const guide = getGame(gameId).howToPlay;
  return <>
    <p className="howto-summary">{guide.summary}</p>
    <ol className="howto-steps">
      {guide.steps.map((step, i) => <li key={i}>
        <span className="howto-number" aria-hidden="true">{i + 1}</span>
        <span>{step}</span>
      </li>)}
    </ol>
    <p className="howto-tip"><span aria-hidden="true">💡 </span>{guide.tip}</p>
  </>;
}

export function HowToPlayCard({ gameId, compact = false }: { gameId: string; compact?: boolean }) {
  const game = getGame(gameId);
  return <section className={'howto-card glass ' + (compact ? 'compact' : '')} aria-label={game.title + ' nasıl oynanır?'} data-game={game.id}>
    <div className="howto-heading">
      <h2>📖 Nasıl Oynanır?</h2>
      <span>{game.emoji} {game.title}</span>
    </div>
    <GuideContent gameId={gameId} />
  </section>;
}

export function HowToPlayButton({ gameId, compact = false }: { gameId: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const game = getGame(gameId);

  useEffect(() => {
    if (!open) return;
    const previous = button.current;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'Tab' && dialog.current) {
        const items = Array.from(dialog.current.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])'));
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [open]);

  return <>
    <button ref={button} type="button" className={'icon-btn howto-button ' + (compact ? 'small' : '')}
      title="Nasıl Oynanır?" aria-label="Nasıl Oynanır?" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}>?</button>
    {open && createPortal(
      <div className="modal-backdrop howto-backdrop" onClick={() => setOpen(false)}>
        <div ref={dialog} className="modal glass howto-modal" role="dialog" aria-modal="true"
          aria-label={game.title + ' — Nasıl Oynanır?'} onClick={e => e.stopPropagation()}>
          <button ref={closeButton} type="button" className="icon-btn modal-close" onClick={() => setOpen(false)} aria-label="Kapat"><X size={20} /></button>
          <span className="kicker">{game.emoji} {game.title}</span>
          <h2>📖 Nasıl Oynanır?</h2>
          <GuideContent gameId={gameId} />
          <p className="howto-live">Oyun devam ediyor; süre işlemeye devam eder.</p>
          <button type="button" className="btn btn-primary full" onClick={() => setOpen(false)}>Oyuna Dön</button>
        </div>
      </div>,
      document.body
    )}
  </>;
}
