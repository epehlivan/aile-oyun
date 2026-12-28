import { ArrowRight } from 'lucide-react';
import type { HostController } from '../../lib/host';
import { formatScore } from '../../lib/utils';
import { Avatar, useRemaining } from '../../components/ui';
import type { GameState } from '../types';
import { wordSettings } from './engine';
import { passaSets, WHEEL_LETTERS } from './passaparolaClues';
import { HostLingo } from './HostLingo';

import { markLabels } from './labels';
export { markLabels };

export function WordTimer({ s, offset = 0, compact = false }: { s: GameState; offset?: number; compact?: boolean }) {
  const remaining = useRemaining(s, offset);
  const sec = Math.ceil(remaining / 1000);
  return <div className={'wg-timer ' + (compact ? 'compact ' : '') + (sec <= 5 ? 'urgent' : '')}
    role="timer" aria-label={sec + ' saniye kaldı'}>
    <strong>{sec}</strong><small>sn</small>
  </div>;
}

export function WordBar({ s, offset = 0 }: { s: GameState; offset?: number }) {
  const remaining = useRemaining(s, offset);
  const pct = s.duration ? Math.max(0, Math.min(100, remaining / s.duration * 100)) : 0;
  return <div className={'wg-bar ' + (remaining <= 5000 ? 'urgent' : '')}><i style={{ width: pct + '%' }} /></div>;
}

export function RevealedWord({ word, small = false }: { word: string; small?: boolean }) {
  return <div className={'lg-reveal ' + (small ? 'small' : '')} aria-label={'Doğru kelime: ' + word}>
    {Array.from(word).map((ch, i) => <span key={i} className="lg-tile green" style={{ animationDelay: i * 90 + 'ms' }}>{ch}</span>)}
  </div>;
}

export function HostWords({ c, s }: { c: HostController; s: GameState }) {
  if (!s.words) return null;
  return s.words.kind === 'lingo' ? <HostLingo key={s.roundId} c={c} s={s} /> : <HostPassa c={c} s={s} />;
}

const statusLabels = {
  pending: 'Bekliyor',
  correct: 'Doğru',
  passed: 'Pas',
  missed: 'Bilinmedi',
};

function HostPassa({ c, s }: { c: HostController; s: GameState }) {
  const w = s.words!;
  const players = s.players.filter(p => s.participants.includes(p.playerId));
  const current = w.letters[w.letterIndex];
  const result = w.stage === 'result';
  const cfg = wordSettings(s.settings);
  const correctCount = Object.values(w.responses).filter(r => r.status === 'correct').length;
  const passCount = Object.values(w.responses).filter(r => r.status === 'passed').length;
  const setLabel = passaSets.find(x => x.id === cfg.passaSet)?.label;

  let status = correctCount + ' doğru · ' + passCount + ' pas · ' + players.length + ' oyuncu';
  if (result) {
    status = current === 'correct' ? '✓ Doğru cevap: ' + w.answer
      : current === 'passed' ? '⏭️ Pas! Bu harf ikinci turda geri gelecek.'
      : 'Doğru cevap: ' + w.answer;
  }

  return <section className="wg-host wg-passa animate-in">
    <div className="pp-heading">
      <div>
        <span className="wg-kicker">{setLabel} · {w.pass}. TUR</span>
        <h1>PASSA<span>PAROLA</span></h1>
      </div>
      <div className="pp-counts">
        <span className="correct">{w.letters.filter(l => l === 'correct').length} doğru</span>
        <span className="passed">{w.letters.filter(l => l === 'passed').length} pas</span>
        <span className="missed">{w.letters.filter(l => l === 'missed').length} bilinmedi</span>
      </div>
    </div>

    <div className="pp-layout">
      <div className="pp-stage">
        <div className="pp-wheel" aria-label="Passaparola harf çemberi">
          <svg className="pp-rings" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" className="pp-ring-outer" />
            <circle cx="50" cy="50" r="37.5" className="pp-ring-inner" />
            <circle cx="50" cy="50" r="49" className="pp-ring-dash" />
          </svg>
          {WHEEL_LETTERS.map((letter, i) => {
            const angle = (i / WHEEL_LETTERS.length) * Math.PI * 2 - Math.PI / 2;
            const active = i === w.letterIndex && !result;
            const st = w.letters[i];
            return <span key={letter}
              className={'pp-letter ' + st + (active ? ' active' : '') + (result && i === w.letterIndex ? ' current-result' : '')}
              data-letter={letter} data-status={st}
              aria-label={letter + ': ' + (active ? 'Aktif' : statusLabels[st])}
              style={{ left: (50 + 44 * Math.cos(angle)) + '%', top: (50 + 44 * Math.sin(angle)) + '%' }}>
              {letter}
            </span>;
          })}
          <div className="pp-center" key={s.roundId}>
            <span className="pp-center-kicker">{w.pass === 2 ? 'İKİNCİ TUR' : 'SIRA BU HARFTE'}</span>
            <div className={'pp-active-letter ' + (result ? current : '')}>{w.first}</div>
            <p className="pp-clue">{w.clue}</p>
            {!result && <div className="pp-center-timer"><WordBar s={s} /><WordTimer s={s} offset={0} compact /></div>}
            <div className={'pp-live-status ' + (result ? current : '')} aria-live="polite">{status}</div>
          </div>
        </div>
      </div>

      <aside className="pp-side">
        <div className="glass pp-panel">
          <div className="pp-panel-head"><h2>🏆 Yarışmacılar</h2><span className="pill">{w.pass}. tur</span></div>
          <div className={'pp-players ' + (players.length > 6 ? 'many' : '')}>
            {[...players].sort((a, b) => b.score - a.score).map(p => {
              const r = w.responses[p.playerId];
              return <div key={p.playerId} className={'pp-player ' + (r?.status ?? '')}>
                <Avatar player={p} size="sm" />
                <div>
                  <strong>{p.name}</strong>
                  <small>{r?.status === 'correct' ? '✓ Doğru! +' + r.points
                    : r?.status === 'passed' ? '⏭️ Pas'
                    : !p.online ? 'Bağlantı yok'
                    : r?.wrong ? 'Tekrar deniyor…' : 'Düşünüyor…'}</small>
                </div>
                <b>{formatScore(p.score)}</b>
              </div>;
            })}
          </div>
        </div>
        <div className="glass pp-panel">
          <div className="wg-legend pp-legend">
            <span><i className="pp-pending" />Bekliyor</span>
            <span><i className="pp-active" />Aktif</span>
            <span><i className="green" />Doğru</span>
            <span><i className="yellow" />Pas</span>
            <span><i className="red" />Bilinmedi</span>
          </div>
          <button className="btn btn-primary full" onClick={() => c.partyAction(result ? 'next' : 'skip')}>
            {result ? 'Sonraki Harf' : 'Sonraki Harf / Pas'} <ArrowRight size={19} />
          </button>
        </div>
      </aside>
    </div>
  </section>;
}
