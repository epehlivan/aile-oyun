import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import type { HostController } from '../../lib/host';
import type { HostState } from '../types';
import { teamDef } from '../party/teams';
import { Avatar } from '../../components/ui';
import { formatScore } from '../../lib/utils';
import { HalkBoard, HalkTeamBadge, Strikes, findPlayer, stealTeamOf, teamStyle } from './Shared';

export function HostHalk({ c, s }: { c: HostController; s: HostState }) {
  const h = s.halk;
  if (!h) return null;
  const stealTeam = stealTeamOf(h);
  const turnPlayer = findPlayer(s, h.turnId);
  const act = (a: string) => c.partyAction(a);
  const [showKey, setShowKey] = useState(false);
  const keyAvailable = ['faceoff', 'answer', 'play', 'steal'].includes(h.stage) && !!s.halkSecret;

  let status = '';
  if (h.stage === 'faceoff') status = 'Buzzer zamanı! İki oyuncu da hazır olsun.';
  else if (h.stage === 'answer') status = nameOf(turnPlayer) + ' cevaplıyor';
  else if (h.stage === 'play') status = 'Sıra: ' + nameOf(turnPlayer) + ' · ' + teamDef(h.controlTeam ?? 0).name;
  else if (h.stage === 'steal') status = teamDef(stealTeam ?? 0).name + ' çalma şansını kullanıyor';
  else if (h.stage === 'roundEnd') status = h.roundWinner === null ? 'Tur tamamlandı' : teamDef(h.roundWinner).name + ' ' + formatScore(h.roundPoints) + ' puan kazandı!';

  return <section className={'halk-host stage-' + h.stage + ' animate-in'}>
    <div className="halk-top">
      <div className="halk-round">
        <span className="kicker">HALK NE DİYOR?</span>
        <strong>{h.round}. Tur <small>/ {h.total}</small></strong>
        {h.multiplier > 1 && <span className="halk-mult" data-testid="halk-multiplier">×{h.multiplier} PUAN</span>}
      </div>
      <div className="halk-question" data-testid="halk-question"><small>100 KİŞİYE SORDUK:</small><h1>{h.question}</h1></div>
      <div className="halk-pot">
        <small>{h.stage === 'roundEnd' ? 'TUR PUANI' : 'TAHTADAKİ PUAN'}</small>
        <strong>{h.stage === 'roundEnd' ? formatScore(h.roundPoints) : h.pot}</strong>
        {h.stage !== 'roundEnd' && h.multiplier > 1 && h.pot > 0 && <em>×{h.multiplier} = {h.pot * h.multiplier}</em>}
      </div>
    </div>

    <div className="halk-main">
      <aside className="halk-teams">
        {h.teams.map((m, t) => {
          const inDuel = h.duel.includes(t);
          const active = (h.stage === 'play' && h.controlTeam === t) || (h.stage === 'steal' && stealTeam === t) || (['faceoff', 'answer'].includes(h.stage) && inDuel);
          return <div key={t} className={'halk-team ' + (active ? 'active ' : '') + (!inDuel ? 'watching ' : '') + (h.stage === 'roundEnd' && h.roundWinner === t ? 'winner' : '')} style={teamStyle(t)} data-testid={'halk-team-' + t}>
            <div className="halk-team-head"><strong>{teamDef(t).emoji} {teamDef(t).name}</strong><b>{formatScore(h.teamScores[t] ?? 0)}</b></div>
            <div className="halk-team-members">
              {m.map(id => {
                const pl = findPlayer(s, id);
                if (!pl) return null;
                const isFace = Object.values(h.faceoff).includes(id) && ['faceoff', 'answer'].includes(h.stage);
                const isTurn = h.turnId === id;
                return <span key={id} className={'halk-member ' + (isTurn ? 'turn ' : '') + (isFace ? 'face ' : '') + (!pl.online ? 'is-offline' : '')}>
                  <Avatar player={pl} size="sm" /><span>{pl.name}</span>{isFace && <i title="Buzzer oyuncusu">🔔</i>}{isTurn && !isFace && <i>▶</i>}
                </span>;
              })}
            </div>
            {h.controlTeam === t && ['play', 'steal'].includes(h.stage) && <small className="halk-role">Kontrol bu takımda</small>}
            {h.stage === 'steal' && stealTeam === t && <small className="halk-role steal">Çalma şansı</small>}
            {!inDuel && <small className="halk-role">Bu tur izliyor</small>}
          </div>;
        })}
      </aside>

      <div className="halk-center">
        <HalkBoard h={h} onReveal={i => act('reveal:' + i)} />
        {h.stage === 'faceoff' && <div className="halk-faceoff" data-testid="halk-faceoff">
          {h.duel.map((t, i) => {
            const pl = findPlayer(s, h.faceoff[t]);
            return <div key={t} className="halk-faceoff-side" style={teamStyle(t)}>
              {i === 1 && <span className="halk-vs">VS</span>}
              <div className="halk-faceoff-player">
                {pl && <Avatar player={pl} size="lg" />}
                <strong>{pl?.name ?? '—'}</strong>
                <HalkTeamBadge team={t} small />
              </div>
            </div>;
          })}
        </div>}
        {h.stage === 'answer' && <div className="halk-faceoff-results">
          {h.faceoffResults.map(r => <span key={r.playerId} className={'halk-fo-result ' + (r.index === null ? 'miss' : 'hit')} style={teamStyle(r.team)}>
            {nameOf(findPlayer(s, r.playerId))}: {r.index === null ? '❌ “' + r.text + '”' : '“' + h.tiles[r.index].text + '” · ' + (r.index + 1) + '. cevap'}
          </span>)}
        </div>}
      </div>

      <aside className="halk-side">
        <div className="halk-status glass" data-testid="halk-status">
          <small>ŞU AN</small>
          <strong>{status}</strong>
          {turnPlayer && ['answer', 'play'].includes(h.stage) && <div className="halk-turn-player"><Avatar player={turnPlayer} size="md" /><span>{turnPlayer.name}</span></div>}
        </div>
        {['play', 'steal', 'roundEnd'].includes(h.stage) && <div className="halk-strike-box glass">
          <small>HATALAR</small>
          <Strikes count={h.strikes} />
        </div>}
        {h.event && <div className={'halk-event kind-' + h.event.kind} key={h.event.id} data-testid="halk-event">{h.event.text}</div>}
      </aside>
    </div>

    <div className="halk-controls">
      {['answer', 'play', 'steal'].includes(h.stage) && <>
        <span className="halk-hint">Ses tanıma ya da eş anlamlı kaçırırsa, söylenen cevabın kapalı sırasına dokunarak açabilirsin.</span>
        <button className="btn btn-ghost btn-sm" onClick={() => act('wrong')}><X size={16} /> Yanlış say</button>
      </>}
      {keyAvailable && <button className="btn btn-ghost btn-sm" onClick={() => setShowKey(v => !v)} data-testid="halk-key-toggle">
        {showKey ? <EyeOff size={16} /> : <Eye size={16} />} {showKey ? 'Cevap anahtarını gizle' : 'Cevap anahtarı (yalnızca ev sahibi)'}
      </button>}
      {h.canUndo && <button className="btn btn-ghost btn-sm" onClick={() => act('undo')} data-testid="halk-undo"><RotateCcw size={16} /> Son hatayı geri al</button>}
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

function nameOf(p: { name: string } | undefined) { return p?.name ?? 'Oyuncu'; }
