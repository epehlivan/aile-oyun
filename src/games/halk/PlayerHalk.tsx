import { useEffect, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import type { GameState } from '../types';
import { teamDef } from '../party/teams';
import { sound } from '../../lib/sound';
import { formatScore } from '../../lib/utils';
import { PartyVoiceControl, usePartyVoiceGuess } from '../party/PartyVoice';
import { HalkBoard, HalkTeamBadge, Strikes, findPlayer, stealTeamOf, teamStyle } from './Shared';
import { halkTeamOf } from './teams';

type Role = 'buzzer' | 'answer' | 'steal' | 'wait';

export function PlayerHalk({ c, s }: { c: PlayerController; s: GameState }) {
  const h = s.halk;
  const id = c.session.player.playerId;
  const [text, setText] = useState('');
  const [buzzed, setBuzzed] = useState('');
  const myTeam = h ? halkTeamOf(h.teams, id) : null;
  const stealTeam = h ? stealTeamOf(h) : null;
  const isFaceoff = !!h && Object.values(h.faceoff).includes(id);
  let role: Role = 'wait';
  if (h?.stage === 'faceoff' && isFaceoff) role = 'buzzer';
  else if ((h?.stage === 'answer' || h?.stage === 'play') && h.turnId === id) role = 'answer';
  else if (h?.stage === 'steal' && myTeam !== null && myTeam === stealTeam) role = 'steal';
  const canAnswer = role === 'answer' || role === 'steal';

  const voice = usePartyVoiceGuess(c, s, { active: canAnswer, onHeard: () => {}, event: 'halk_voice' });

  useEffect(() => { setText(''); }, [s.roundId, h?.stage, h?.turnId, h?.strikes, h?.tiles.filter(t => t.revealed).length]);

  if (!h) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || !canAnswer) return;
    sound.play('lock');
    c.sendGame('halk_answer', { text: value });
    setText('');
  };
  const buzz = () => {
    if (role !== 'buzzer' || buzzed === s.roundId) return;
    setBuzzed(s.roundId);
    sound.play('lock');
    try { navigator.vibrate?.(60); } catch { /* optional */ }
    c.sendGame('halk_buzz');
  };

  const turnName = findPlayer(s, h.turnId)?.name ?? '';
  let title = '';
  let detail = '';
  if (myTeam === null) { title = 'İzleyicisin'; detail = 'Büyük ekranı takip et.'; }
  else if (h.stage === 'faceoff') {
    if (role === 'buzzer') { title = 'Buzzer senin!'; detail = 'Hazır olduğunda büyük düğmeye bas. İlk basan cevaplar.'; }
    else if (h.duel.includes(myTeam)) { title = 'Takım arkadaşın buzzerda'; detail = 'Büyük ekranı izle ve destek ol.'; }
    else { title = 'Bu tur izliyorsun'; detail = 'Diğer takımlar buzzerda yarışıyor.'; }
  } else if (h.stage === 'answer') {
    if (role === 'answer') { title = 'İlk sen bastın!'; detail = 'Aklına gelen en popüler cevabı söyle ya da yaz.'; }
    else if (h.faceoffResults.length && isFaceoff) { title = 'Sıra sana gelebilir'; detail = 'Rakibin cevabını bekle.'; }
    else { title = turnName + ' cevaplıyor'; detail = 'Buzzer yarışı sürüyor.'; }
  } else if (h.stage === 'play') {
    if (role === 'answer') { title = 'Sıra sende!'; detail = 'Tahtadaki cevaplardan birini söyle ya da yaz.'; }
    else if (myTeam === h.controlTeam) { title = 'Takımın cevaplıyor'; detail = 'Sıra: ' + turnName + '. Sessizce bekle, ipucu verme.'; }
    else { title = teamDef(h.controlTeam ?? 0).name + ' cevaplıyor'; detail = '3 hata yaparlarsa çalma şansı sizin!'; }
  } else if (h.stage === 'steal') {
    if (role === 'steal') { title = 'Çalma şansı!'; detail = 'Takımınla konuş, tek bir cevap gönderin.'; }
    else { title = teamDef(stealTeam ?? 0).name + ' çalmaya çalışıyor'; detail = 'Sonucu büyük ekranda görün.'; }
  } else if (h.stage === 'roundEnd') {
    title = h.roundWinner === null ? 'Tur bitti' : teamDef(h.roundWinner).name + ' turu kazandı!';
    detail = h.roundWinner === null ? '' : '+' + formatScore(h.roundPoints) + ' puan' + (h.stolen ? ' (çalarak!)' : '');
  }

  const feedback = h.feedback[id];

  return <section className={'halk-player role-' + role + ' stage-' + h.stage + ' animate-in'} style={myTeam !== null ? teamStyle(myTeam) : undefined}>
    <div className="halk-player-top">
      <span className="kicker">TUR {h.round} / {h.total}{h.multiplier > 1 ? ' · ×' + h.multiplier : ''}</span>
      {myTeam !== null && <HalkTeamBadge team={myTeam} small />}
    </div>
    <div className="halk-player-scores">
      {h.teams.map((_, t) => <span key={t} className={'halk-mini-score ' + (myTeam === t ? 'mine' : '')} style={teamStyle(t)}>
        {teamDef(t).emoji} <b>{formatScore(h.teamScores[t] ?? 0)}</b>
      </span>)}
      {['play', 'steal'].includes(h.stage) && <Strikes count={h.strikes} />}
    </div>
    <p className="halk-player-question"><small>100 kişiye sorduk:</small> {h.question}</p>
    <HalkBoard h={h} compact />

    <div className={'halk-role-card role-' + role} data-testid={'halk-role-' + role}>
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
    </div>

    {role === 'buzzer' && <button type="button" className="halk-buzzer" onClick={buzz} disabled={buzzed === s.roundId} data-testid="halk-buzzer">
      <span>🔔</span><b>{buzzed === s.roundId ? 'BEKLE…' : 'BAS!'}</b>
    </button>}

    {canAnswer && <form className="guess-form halk-answer-form" onSubmit={submit}>
      <input value={text} onChange={e => setText(e.target.value)} maxLength={60} placeholder={role === 'steal' ? 'Çalma cevabınız…' : 'Cevabını yaz…'}
        aria-label="Cevabın" autoComplete="off" enterKeyHint="send" data-testid="halk-answer-input" />
      <button className="btn btn-primary" disabled={!text.trim()} aria-label="Cevabı gönder"><Send size={19} /></button>
    </form>}
    {canAnswer && <PartyVoiceControl voice={voice} active={canAnswer} />}
    {feedback && !feedback.ok && canAnswer && <p className="halk-feedback" role="status">{feedback.text}</p>}
    {h.event && role !== 'buzzer' && <p className={'halk-player-event kind-' + h.event.kind}>{h.event.text}</p>}
  </section>;
}
