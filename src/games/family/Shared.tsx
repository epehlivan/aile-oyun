import { useEffect, useState, type CSSProperties } from 'react';
import { CITY_LETTERS } from './cityScoring';
import { MEMORY_COLORS, MEMORY_THEMES, memoryItem } from './memory';
import type { CityCell, MemoryOption, MemoryScene } from './types';

export function RollingLetter({ letter, rollId, small = false }: { letter: string; rollId: string; small?: boolean }) {
  const [shown, setShown] = useState(letter);
  const [rolling, setRolling] = useState(true);
  useEffect(() => {
    let step = 0;
    let t = 0;
    setRolling(true);
    const tick = () => {
      step++;
      if (step > 14) { setShown(letter); setRolling(false); return; }
      setShown(CITY_LETTERS[Math.floor(Math.random() * CITY_LETTERS.length)]);
      t = window.setTimeout(tick, 45 + step * 9);
    };
    tick();
    return () => window.clearTimeout(t);
  }, [letter, rollId]);
  return <div className={'city-letter ' + (small ? 'small ' : '') + (rolling ? 'rolling' : 'landed')} data-testid="city-letter" data-letter={letter}>
    <span key={rolling ? 'r' : rollId}>{shown}</span>
  </div>;
}

export function cellClass(cell: CityCell) {
  return 'city-cell pts-' + cell.points + (cell.valid !== cell.auto ? ' edited' : '');
}

export function cellReason(cell: CityCell): string {
  if (!cell.key) return 'Boş';
  if (cell.valid !== cell.auto) return cell.valid ? 'Kabul edildi' : 'Sayılmadı';
  if (cell.reason === 'letter') return 'Yanlış harf';
  if (cell.reason === 'unknown') return 'Bulunamadı';
  return cell.points === 5 ? 'Aynı cevap' : 'Tek cevap';
}

export function MemoryBoard({ scene, focus, compact = false }: { scene: MemoryScene; focus?: number[]; compact?: boolean }) {
  const theme = MEMORY_THEMES[scene.theme] ?? MEMORY_THEMES[0];
  const dim = !!focus && focus.length > 0;
  return <div className={'mem-scene theme-' + scene.theme + (compact ? ' compact' : '')} data-testid="memory-scene"
    style={{ '--cols': scene.cols, '--rows': scene.rows } as CSSProperties}>
    <span className="mem-scene-tag">{theme.emoji} {theme.name}</span>
    <div className="mem-grid">
      {scene.tiles.map((t, i) => {
        if (!t) return <span key={i} className="mem-slot" />;
        const item = memoryItem(t.item);
        const on = !!focus?.includes(i);
        return <span key={i} className={'mem-tile' + (on ? ' focus' : dim ? ' dim' : '')}
          style={{ '--tile': MEMORY_COLORS[t.color].hex, animationDelay: (i % 7) * 40 + 'ms' } as CSSProperties}
          title={item.name} aria-label={item.name + ', ' + MEMORY_COLORS[t.color].name}>
          {item.emoji}
        </span>;
      })}
    </div>
  </div>;
}

export function OptionFace({ option }: { option: MemoryOption }) {
  return <>
    {option.emoji && <span className="mem-opt-emoji" aria-hidden="true">{option.emoji}</span>}
    {option.color !== undefined && <span className="mem-swatch" style={{ background: MEMORY_COLORS[option.color].hex }} aria-hidden="true" />}
    <span className="mem-opt-label">{option.label}</span>
  </>;
}
