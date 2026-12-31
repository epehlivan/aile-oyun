import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import type { HostController } from '../../lib/host';
import type { HostState } from '../types';
import { teamDef } from '../party/teams';
import { Avatar } from '../../components/ui';
import { formatScore } from '../../lib/utils';
import { HalkBoard, HalkGuesses, findPlayer, teamStyle } from './Shared';

export function HostHalk({ c, s }: { c: HostController; s: HostState }) {
  const [showKey, setShowKey] = useState(false);
  const h = s.halk;
  if (!h) return null;
  const act = (a: string) => c.partyAction(a);
  if (!h.turns) return <section className="halk-host">
    <p>Halk Ne Diyor? güncellendi. Artık takımlar sırayla cevap veriyor.</p>
    <button className="btn btn-primary" onClick={() => act('next')}>Yeni kurallarla devam et</button>
  </section>;
  const turnPlayer = findPlayer(s, h.turnId);
  const current = h.stage === 'play' ? h.turns[h.turnIndex] : undefined;
  const keyAvailable = h.stage === 'play' && !!s.halkSecret;
  const many = h.turns.length > 6;
  const roundTotal = h.roundScores.reduce((a, b) => a + b, 0);

  return <section className={'halk-host halk-turns stage-' + h.stage + ' animate-in'}>
    <div className="halk-top">
      <div className="halk-round">
        <span className="kicker">HALK NE DİYOR?</span>
        <strong>{h.round}. Tur <small>/ {h.total}</small></strong>
        {h.multiplier > 1 && <span className="halk-mult" data-testid="halk-multiplier">×{h.multiplier} PUAN</span>}
      </div>
      <div className="halk-question" data-testid="halk-question"><small>100 KİŞİYE SORDUK:</small><h1>{h.question}</h1></div>
      <div className="halk-pot">
        <small>BU TURDA TOPLANAN</small>
        <strong>{formatScore(roundTotal)}</strong>
        {h.multiplier > 1 && <em>Her doğru cevap ×{h.multiplier}</em>}
      </div>
    </div>

    <div className="halk-main">
      <aside className="halk-teams">
        {h.teams.map((m, t) => {
          const active = current?.team === t;
          return <div key={t} className={'halk-team ' + (active ? 'active' : '')} style={teamStyle(t)} data-testid={'halk-team-' + t}>
            <div className="halk-team-head"><strong>{teamDef(t).emoji} {teamDef(t).name}</strong><b data-testid={'halk-score-' + t}>{formatScore(h.teamScores[t] ?? 0)}</b></div>
            <div className="halk-team-meta"><HalkGuesses h={h} team={t} /><small>Bu tur +{formatScore(h.roundScores[t] ?? 0)}</small></div>
            <div className="halk-team-members">
              {m.map(id => {
                const pl = findPlayer(s, id);
                if (!pl) return null;
                const isTurn = h.stage === 'play' && h.turnId === id;
                return <span key={id} className={'halk-member ' + (isTurn ? 'turn ' : '') + (!pl.online ? 'is-offline' : '')}>
                  <Avatar player={pl} size="sm" /><span>{pl.name}</span>
                </span>;
              })}
            </div>
          </div>;
        })}
      </aside>

      <div className="halk-center">
        <HalkBoard h={h} onReveal={i => act('reveal:' + i)} />
        {h.event && <div className={'halk-event kind-' + h.event.kind} key={h.event.id} data-testid="halk-event">{h.event.text}</div>}
      </div>

      <aside className="halk-side">
        <div className={'halk-status ' + (current ? 'current' : 'glass')} style={current ? teamStyle(current.team) : undefined} data-testid="halk-status">
          {current ? <>
            <small>SIRA BU OYUNCUDA</small>
            <div className="halk-turn-player">{turnPlayer && <Avatar player={turnPlayer} size="md" />}<span>{turnPlayer?.name ?? 'Oyuncu'}</span></div>
            <strong className="halk-turn-team">{teamDef(current.team).name}</strong>
          </> : <>
            <small>TUR SONUCU</small>
            <strong>{h.round}. tur tamamlandı</strong>
            {h.teams.map((_, t) => <div className="halk-round-result" key={t} style={teamStyle(t)}>
              <span>{teamDef(t).emoji} {teamDef(t).name}</span><b>+{formatScore(h.roundScores[t] ?? 0)}</b>
            </div>)}
          </>}
        </div>
        <div className="halk-order glass" data-testid="halk-order">
          <small>{h.stage === 'roundEnd' ? 'TUR SONU TOPLAM PUANLAR' : 'CEVAP SIRASI'}</small>
          {h.stage === 'roundEnd'
            ? <ol data-testid="halk-round-totals">{h.teams.map((_, t) => <li key={t} className="total" style={teamStyle(t)}>
                <span className="halk-order-name">{teamDef(t).emoji} {teamDef(t).name}</span><b>{formatScore(h.teamScores[t] ?? 0)}</b>
              </li>)}</ol>
            : <ol className={many ? 'many' : ''}>{h.turns.map((t, i) => {
                const pl = findPlayer(s, t.playerId);
                const isCurrent = i === h.turnIndex;
                return <li key={i} className={isCurrent ? 'current' : t.status !== 'pending' ? 'done' : ''} style={teamStyle(t.team)} data-testid={'halk-order-' + i}>
                  <span className="halk-order-num">{i + 1}</span>
                  <span className="halk-order-name">{pl?.name ?? 'Oyuncu'}</span>
                  <b>{t.status === 'correct' ? '+' + t.points : t.status === 'wrong' ? '❌' : t.status === 'skip' ? '—' : isCurrent ? '▶' : ''}</b>
                </li>;
              })}</ol>}
        </div>
      </aside>
    </div>

    <div className="halk-controls">
      {h.stage === 'play' && <>
        <span className="halk-hint">Ses tanıma ya da eş anlamlı kaçırırsa, söylenen cevabın kapalı sırasına dokunarak açabilirsin.</span>
        <button className="btn btn-ghost btn-sm" onClick={() => act('wrong')}><X size={16} /> Yanlış say</button>
      </>}
      {keyAvailable && <button className="btn btn-ghost btn-sm" onClick={() => setShowKey(v => !v)} data-testid="halk-key-toggle">
        {showKey ? <EyeOff size={16} /> : <Eye size={16} />} {showKey ? 'Cevap anahtarını gizle' : 'Cevap anahtarı (yalnızca ev sahibi)'}
      </button>}
      {h.canUndo && <button className="btn btn-ghost btn-sm" onClick={() => act('undo')} data-testid="halk-undo"><RotateCcw size={16} /> Son cevabı geri al</button>}
      {h.stage === 'roundEnd' && <button className="btn btn-primary btn-lg" onClick={() => act('next')} data-testid="halk-next">
        {h.round >= h.total ? 'Podyuma geç' : 'Sonraki Tur'} <ArrowRight size={20} />
      </button>}
    </div>
    {showKey && keyAvailable && <div className="halk-key glass" data-testid="halk-key">
      <strong>Cevap anahtarı</strong><small>Oyunculara göstermeyin. Açmak için tahtadaki sıraya dokunun.</small>
      <ol>{s.halkSecret!.question.answers.map((a, i) => <li key={i} className={h.tiles[i]?.revealed ? 'open' : ''}><span>{a.text}</span><b>{a.points}</b></li>)}</ol>
      <button className="btn btn-light btn-sm" onClick={() => setShowKey(false)}>Kapat</button>
    </div>}
  </section>;
}
