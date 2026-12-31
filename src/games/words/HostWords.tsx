import type { HostController } from '../../lib/host';
import { formatScore } from '../../lib/utils';
import { Avatar, useNow, useRemaining } from '../../components/ui';
import type { GameState } from '../types';
import type { PassaRun } from './types';
import { wordSettings } from './engine';
import { passaSets, WHEEL_LETTERS } from './passaparolaClues';
import { HostLingo } from './HostLingo';

import { markLabels } from './labels';
import { passaPlayerName, passaTurnLabel } from './passaTurns';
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
  return s.words.kind === 'lingo' ? <HostLingo key={s.roundId} c={c} s={s} /> : <HostPassa s={s} />;
}

const statusLabels = {
  pending: 'Bekliyor',
  correct: 'Doğru',
  passed: 'Pas',
  missed: 'Bilinmedi',
};

function remainingOf(run: PassaRun, now: number) {
  if (run.done || run.paused) return run.remainingMs;
  return Math.max(0, run.endsAt - now);
}

function PassaClock({ run, offset = 0, big = false }: { run: PassaRun; offset?: number; big?: boolean }) {
  const now = useNow(200);
  const remaining = remainingOf(run, now + offset);
  const sec = Math.ceil(remaining / 1000);
  const total = Math.max(1, run.endsAt - run.startedAt);
  const pct = Math.max(0, Math.min(100, remaining / total * 100));
  return <div className={'pp-total-clock ' + (big ? 'big ' : '') + (sec <= 10 && !run.done ? 'urgent' : '')} role="timer" aria-label={sec + ' saniye kaldı'}>
    <span className="pp-total-label">{run.done ? 'Bitti' : 'Kalan süre'}</span>
    <strong>{sec}</strong><small>sn</small>
    <i style={{ width: pct + '%' }} />
  </div>;
}

export function PassaWheel({ run, showClue }: { run: PassaRun; showClue: boolean }) {
  return <div className="pp-wheel" aria-label="Harf Çemberi">
    <svg className="pp-rings" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="44" className="pp-ring-outer" />
      <circle cx="50" cy="50" r="37.5" className="pp-ring-inner" />
      <circle cx="50" cy="50" r="49" className="pp-ring-dash" />
    </svg>
    {WHEEL_LETTERS.map((letter, i) => {
      const angle = (i / WHEEL_LETTERS.length) * Math.PI * 2 - Math.PI / 2;
      const active = i === run.letterIndex && !run.done;
      const st = run.letters[i];
      return <span key={letter}
        className={'pp-letter ' + st + (active ? ' active' : '')}
        data-letter={letter} data-status={st}
        aria-label={letter + ': ' + (active ? 'Aktif' : statusLabels[st])}
        style={{ left: (50 + 44 * Math.cos(angle)) + '%', top: (50 + 44 * Math.sin(angle)) + '%' }}>
        {letter}
      </span>;
    })}
    <div className="pp-center">
      {run.done ? <>
        <span className="pp-center-kicker">OYUN BİTTİ</span>
        <div className="pp-active-letter">{run.correct}</div>
        <p className="pp-clue">{run.correct} doğru cevap</p>
      </> : <>
        <span className="pp-center-kicker">{run.pass === 2 ? 'İKİNCİ TUR' : 'SIRA BU HARFTE'}</span>
        <div className="pp-active-letter">{run.first}</div>
        {showClue && <p className="pp-clue">{run.clue}</p>}
      </>}
      {run.feedback && <div className={'pp-live-status ' + (run.feedbackKind === 'wrong' ? 'missed' : run.feedbackKind === 'correct' ? 'correct' : run.feedbackKind === 'pass' ? 'passed' : '')} aria-live="polite">{run.feedback}</div>}
    </div>
  </div>;
}

function HostPassaTurns({ s }: { s: GameState }) {
  const now = useNow(200);
  const w = s.words!;
  const turn = w.passaTurn!;
  const runs = w.passaRuns ?? {};
  const run = runs[turn.playerId];
  const player = s.players.find(p => p.playerId === turn.playerId);
  const cfg = wordSettings(s.settings);
  const setLabel = passaSets.find(x => x.id === cfg.passaSet)?.label;
  if (!run) return null;
  const name = passaPlayerName(s, turn.playerId);
  const remaining = run.done || run.paused ? run.remainingMs : Math.max(0, run.endsAt - now);
  const sec = Math.ceil(remaining / 1000);
  const total = Math.max(1, run.totalMs ?? (run.endsAt - run.startedAt));
  const others = turn.order
    .filter(id => id !== turn.playerId)
    .map(id => s.players.find(p => p.playerId === id))
    .filter((p): p is NonNullable<typeof p> => !!p && !!runs[p.playerId]);

  return <section className={'wg-host wg-passa pp-turns animate-in' + (others.length > 6 ? ' many' : '')}>
    <div className="pp-heading pp-turns-heading">
      <div>
        <span className="wg-kicker">{setLabel} · SIRAYLA OYUN</span>
        <h1>HARF <span>ÇEMBERİ</span></h1>
      </div>
      <div className={'pp-turn-banner' + (turn.handover ? ' handover' : '')} role="status" aria-live="assertive" key={turn.number + ':' + turn.handover}>
        {player && <Avatar player={player} size="md" />}
        <div>
          <strong>{passaTurnLabel(name)}{turn.handover ? '!' : ''}</strong>
          <small>{turn.handover ? 'Hazırlan, süre birazdan başlıyor…' : (run.pass === 2 ? 'İkinci tur' : 'İlk tur') + ' · Doğru bilirsen devam edersin'}</small>
        </div>
      </div>
    </div>

    <div className="pp-layout pp-turns-layout">
      <div className="pp-stage">
        <PassaWheel run={{ ...run, feedback: '' }} showClue={false} />
      </div>
      <aside className="pp-side pp-turns-side">
        <div className="glass pp-panel pp-turns-active">
          <div className="pp-player">
            {player && <Avatar player={player} size="sm" />}
            <div><strong>{name}</strong><small>{run.correct} doğru</small></div>
            <b>{formatScore(player?.score ?? 0)}</b>
          </div>
          <div className={'pp-total-clock big ' + (sec <= 10 ? 'urgent' : '')} role="timer" aria-label={sec + ' saniye kaldı'}>
            <span className="pp-total-label">{run.paused ? 'Süre durdu' : 'Kalan süre'}</span>
            <strong>{sec}</strong><small>sn</small>
            <i style={{ width: Math.max(0, Math.min(100, remaining / total * 100)) + '%' }} />
          </div>
        </div>
        <div className="glass pp-panel pp-turns-clue">
          <span className="wg-kicker">{run.first} HARFİ</span>
          <p>{run.clue}</p>
        </div>
        <div className="pp-turns-feedback" aria-live="polite">
          {turn.latest && <div className={'pp-turns-note ' + turn.latest.feedbackKind}>
            <b>{turn.latest.name}:</b> {turn.latest.feedback}
          </div>}
        </div>
      </aside>
    </div>

    <div className="pp-turns-strip" aria-label="Diğer oyuncular">
      {others.map(p => {
        const r = runs[p.playerId];
        const seconds = Math.ceil((r.done || r.paused ? r.remainingMs : Math.max(0, r.endsAt - now)) / 1000);
        return <article className={'glass pp-turns-other' + (r.done ? ' done' : '')} key={p.playerId} data-player={p.playerId}>
          <div className="pp-turns-other-head">
            <Avatar player={p} size="sm" />
            <strong title={p.name}>{p.name}</strong>
          </div>
          <div className="pp-turns-other-stats">
            <span>{r.correct} doğru</span>
            <b>{seconds} sn</b>
          </div>
          <small>{r.done ? (r.remainingMs === 0 ? '🏁 Süre doldu' : '🏁 Tamamladı') : 'Süre duraklatıldı'}</small>
        </article>;
      })}
    </div>
  </section>;
}

function HostPassa({ s }: { s: GameState }) {
  if (s.words?.passaTurn) return <HostPassaTurns s={s} />;
  const w = s.words!;
  const players = s.players.filter(p => s.participants.includes(p.playerId));
  const runs = w.passaRuns ?? {};
  const cfg = wordSettings(s.settings);
  const setLabel = passaSets.find(x => x.id === cfg.passaSet)?.label;
  const solo = players.length <= 1;
  const soloRun = players[0] ? runs[players[0].playerId] : undefined;

  return <section className="wg-host wg-passa animate-in">
    <div className="pp-heading">
      <div>
        <span className="wg-kicker">{setLabel} · TOPLAM SÜRE</span>
        <h1>HARF <span>ÇEMBERİ</span></h1>
      </div>
      {solo && soloRun && <PassaClock run={soloRun} big />}
    </div>

    {solo && soloRun ? <div className="pp-layout">
      <div className="pp-stage">
        <PassaWheel run={soloRun} showClue />
      </div>
      <aside className="pp-side">
        <div className="glass pp-panel">
          <div className="pp-panel-head"><h2>🏆 Yarışmacı</h2></div>
          {players[0] && <div className="pp-player">
            <Avatar player={players[0]} size="sm" />
            <div><strong>{players[0].name}</strong><small>{soloRun.correct} doğru</small></div>
            <b>{formatScore(players[0].score)}</b>
          </div>}
        </div>
        <div className="glass pp-panel">
          <div className="wg-legend pp-legend">
            <span><i className="pp-pending" />Bekliyor</span>
            <span><i className="pp-active" />Aktif</span>
            <span><i className="green" />Doğru</span>
            <span><i className="yellow" />Pas</span>
            <span><i className="red" />Yanlış</span>
          </div>
        </div>
      </aside>
    </div> : <div className="pp-multi">
      {players.map(p => {
        const run = runs[p.playerId];
        if (!run) return null;
        return <article key={p.playerId} className={'glass pp-multi-card ' + (run.feedbackKind || '') + (run.done ? ' done' : '')}>
          <header>
            <Avatar player={p} size="sm" />
            <div>
              <strong>{p.name}</strong>
              <small>{run.done ? 'Bitti' : (run.pass === 2 ? '2. tur · ' : '') + run.first + ' harfi'} · {run.correct} doğru</small>
            </div>
            <b>{formatScore(p.score)}</b>
          </header>
          <PassaClock run={run} />
          <div className="pp-mini-wheel"><PassaWheel run={{ ...run, clue: '', feedback: '' }} showClue={false} /></div>
          {run.feedback && <p className={'pp-multi-feedback ' + run.feedbackKind} aria-live="polite">{run.feedback}</p>}
        </article>;
      })}
    </div>}
  </section>;
}
