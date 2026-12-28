import { ArrowRight, SkipForward } from 'lucide-react';
import type { HostController } from '../../lib/host';
import { formatScore } from '../../lib/utils';
import { Avatar, Leaderboard, useRemaining } from '../../components/ui';
import type { GameState } from '../types';
import { lingoLevels } from './Settings';
import { wordSettings } from './engine';
import { passaSets, WHEEL_LETTERS } from './passaparolaClues';
import { EliminationBanner, EliminationRoster } from './Elimination';
import { animatedMark, LingoReveal, LingoSpellingButton, useLingoAudioLifecycle, useLingoGuessAnimation } from './LingoReveal';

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

function HostLingo({ c, s }: { c: HostController; s: GameState }) {
  useLingoAudioLifecycle(s);
  const animation = useLingoGuessAnimation(s, { host: true });
  const w = s.words!;
  const cfg = wordSettings(s.settings);
  const players = s.players.filter(p => s.participants.includes(p.playerId));
  const level = lingoLevels.find(l => l.value === cfg.lingoLevel)?.label;
  const e = w.elimination;
  const finished = !!e && (!!e.championId || w.round >= w.total);

  if (w.stage === 'result' && e) {
    return <section className="wg-host wg-lingo animate-in">
      <EliminationBanner s={s} />
      <div className="lg-elim-word glass">
        <div><span className="wg-kicker">{w.round}. ETAP ÖZETİ · {w.round} / {w.total}</span><h1>Gizli kelime ortaya çıktı!</h1></div>
        <LingoReveal s={s} host />
      </div>
      <EliminationRoster s={s} />
      <div className="wg-summary-next">
        <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
          {finished ? 'Final Podyumu' : activeCount(s) === 2 ? 'Final Etabına Geç' : 'Sonraki Etap'} <ArrowRight size={21} />
        </button>
        <p className="muted small-text">Birazdan otomatik olarak devam edecek.</p>
      </div>
    </section>;
  }

  if (w.stage === 'result') {
    return <section className="wg-host wg-lingo animate-in">
      <div className="lg-summary glass">
        <span className="wg-kicker">TUR ÖZETİ · {w.round} / {w.total}</span>
        <h1>Gizli kelime ortaya çıktı!</h1>
        <LingoReveal s={s} host />
        <div className="lg-summary-results">
          {players.map(p => {
            const r = w.lingo[p.playerId];
            return <div key={p.playerId} className={'lg-summary-player ' + (r?.status === 'solved' ? 'solved' : '')}>
              <Avatar player={p} size="sm" />
              <div><strong>{p.name}</strong><small>{r?.status === 'solved' ? '🎉 ' + r.guesses.length + '. denemede bildi!' : 'Bu turda bilemedi'}</small></div>
              <b>+{formatScore(r?.points ?? 0)}</b>
            </div>;
          })}
        </div>
      </div>
      <div className="wg-summary-bottom">
        <div className="glass wg-board"><h2>🏆 Puan durumu</h2><Leaderboard state={s} limit={8} /></div>
        <div className="wg-summary-next">
          <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
            {w.round >= w.total ? 'Final Podyumu' : 'Sonraki Kelime'} <ArrowRight size={21} />
          </button>
          <p className="muted small-text">Birazdan otomatik olarak devam edecek.</p>
        </div>
      </div>
    </section>;
  }

  return <section className="wg-host wg-lingo animate-in">
    <div className="lg-hero glass">
      <div className="lg-hero-side">
        <span className="wg-kicker">{e ? (players.length === 2 ? 'FİNAL ETABI' : 'ELEME MODU') + ' · ' + w.round + '. ETAP / ' + w.total : 'KELİME ' + w.round + ' / ' + w.total}</span>
        <h1 className="lg-title" aria-label="Lingo">
          {Array.from('LINGO').map((ch, i) => <span key={i}>{ch}</span>)}
        </h1>
        <p>{level} · 5 harf · 5 tahmin hakkı</p>
        {e && <p className="lg-elim-rule">Etap sonunda toplam puanı en düşük olan yarışmacı elenir.</p>}
        {w.soloPractice && <p className="lg-elim-rule">Tek kişilik pratik · Eleme yok 😊</p>}
      </div>
      <div className="lg-big-word" aria-label={'İlk harf ' + w.first}>
        {Array.from({ length: 5 }, (_, i) => <span key={i} className={'lg-tile ' + (i === 0 ? 'given' : 'unknown')}>{i === 0 ? w.first : ''}</span>)}
      </div>
      <div className="lg-hero-timer"><WordTimer s={s} /></div>
      <div className="lg-hero-bar"><WordBar s={s} /></div>
    </div>

    <div className="wg-subhead">
      <div className="wg-legend">
        <span><i className="green" />Doğru yerde</span>
        <span><i className="yellow" />Kelimede var</span>
        <span><i className="gray" />Kelimede yok</span>
      </div>
<div className="lg-host-actions">
        <LingoSpellingButton />
        <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('skip')}>Turu bitir <SkipForward size={16} /></button>
      </div>
    </div>

    <div className={'lg-players ' + (players.length > 4 ? 'many ' : '') + (players.length > 8 ? 'crowded' : '')}>
      {players.map(p => {
        const r = w.lingo[p.playerId];
        return <article key={p.playerId} className={'lg-player glass ' + (r?.status === 'solved' ? 'solved ' : '') + (!p.online ? 'is-offline' : '')}>
          <div className="lg-player-head">
            <Avatar player={p} size="sm" />
            <div><strong>{p.name}</strong><small>{r?.guesses.length ?? 0} / 5 tahmin{!p.online ? ' · Bağlantı yok' : ''}</small></div>
            <b>{formatScore(p.score)}</b>
          </div>
          <div className="lg-mini" aria-label={p.name + ' ilerleme tablosu'}>
            {Array.from({ length: 5 }, (_, row) => <div className="lg-mini-row" key={row}>
              {Array.from({ length: 5 }, (_, col) => {
                const { mark, className } = animatedMark(r?.guesses[row]?.marks[col], animation, p.playerId, row, col);
                return <span key={col} className={'lg-mini-tile ' + (mark ?? '') + className}
                  aria-label={mark ? markLabels[mark] : 'Boş'} />;
              })}
            </div>)}
          </div>
          <div className="lg-player-status">
            {r?.status === 'solved'
              ? <span className="lg-solved">🎉 {p.name} {r.guesses.length}. denemede bildi! <b>+{formatScore(r.points)}</b></span>
              : r?.status === 'exhausted' ? <span>Deneme hakkı bitti</span>
              : <span>{p.online ? 'Düşünüyor…' : 'Yeniden bağlanması bekleniyor'}</span>}
          </div>
        </article>;
      })}
    </div>
    {e && e.eliminatedIds.length > 0 && <div className="lg-out-strip">
      <strong>👀 İzleyiciler:</strong>
      {[...e.eliminationOrder].reverse().map(id => {
        const p = s.players.find(x => x.playerId === id);
        return p ? <span key={p.playerId}>{p.avatar} {p.name} · Elendi</span> : null;
      })}
    </div>}
  </section>;
}

function activeCount(s: GameState): number {
  const e = s.words?.elimination;
  return e ? s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId)).length : 0;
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
