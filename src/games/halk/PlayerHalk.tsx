import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { PlayerController } from '../../lib/player';
import type { GameState } from '../types';
import { teamDef } from '../party/teams';
import { sound } from '../../lib/sound';
import { formatScore } from '../../lib/utils';
import { usePassaVoice } from '../words/usePassaVoice';
import { HalkBoard, HalkGuesses, HalkTeamBadge, findPlayer, teamStyle } from './Shared';
import { halkTeamOf } from './teams';

function HalkVoice({ c, s }: { c: PlayerController; s: GameState }) {
  const id = c.session.player.playerId;
  const turnKey = s.halk!.turnKey;
  const [heard, setHeard] = useState('');
  const locked = useRef(false);
  useEffect(() => { setHeard(''); locked.current = false; }, [turnKey]);
  const voice = usePassaVoice({
    voiceKey: 'aile-oyun:voice:' + s.code + ':' + id + ':' + s.gameNumber,
    active: true,
    onTranscript: (spoken, alternatives, isFinal) => {
      if (locked.current) return true;
      setHeard(spoken);
      c.sendGame('halk_voice', { transcripts: alternatives.slice(0, 3).map(t => t.slice(0, 120)), final: isFinal, turnKey });
      return false;
    },
  });
  return <div className={'pp-voice party-voice ' + (voice.enabled ? 'on ' : '') + (voice.listening ? 'listening' : '')}>
    <button type="button" className="pp-mic" onClick={() => { sound.unlock(); voice.toggle(); }}
      disabled={!voice.supported} aria-pressed={voice.enabled}
      aria-label={voice.enabled ? 'Sesli Mod Açık — mikrofonu kapat' : '🎙️ Sesli Cevap'}>
      <span className="pp-mic-icon" aria-hidden="true">🎙️</span>
      <span className="pp-mic-copy">
        <strong>{voice.enabled ? 'Sesli Mod Açık' : 'Sesli Cevap'}</strong>
        <small>{voice.enabled
          ? (voice.listening ? 'Dinliyorum... Cevabını söyle' : 'Mikrofon hazırlanıyor…')
          : 'Dokun ve cevabını Türkçe söyle'}</small>
      </span>
      {voice.enabled && <span className="pp-mic-stop">Kapat</span>}
    </button>
    {voice.problem && <p className="pp-voice-note" role="status">{voice.problem}</p>}
    {!voice.problem && voice.enabled && heard && <p className="pp-voice-note party-voice-heard" aria-live="polite">Duyulan: “{heard}”</p>}
  </div>;
}

export function PlayerHalk({ c, s }: { c: PlayerController; s: GameState }) {
  const h = s.halk;
  const id = c.session.player.playerId;
  const [text, setText] = useState('');
  useEffect(() => { setText(''); }, [s.roundId, h?.turnKey]);
  if (!h) return null;
  if (!h.turns) return <section className="halk-player"><p>Oyun güncellendi. Büyük ekranı takip et.</p></section>;

  const myTeam = halkTeamOf(h.teams, id);
  const current = h.stage === 'play' ? h.turns[h.turnIndex] : undefined;
  const mine = !!current && h.turnId === id;
  const turnPlayer = findPlayer(s, h.turnId);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || !mine) return;
    sound.play('lock');
    c.sendGame('halk_answer', { text: value, turnKey: h.turnKey });
    setText('');
  };

  const feedback = h.feedback[id];
  const nextMine = h.stage === 'play' ? h.turns.findIndex((t, i) => i > h.turnIndex && t.playerId === id && t.status === 'pending') : -1;

  return <section className={'halk-player halk-turns-player role-' + (mine ? 'answer' : 'wait') + ' stage-' + h.stage + ' animate-in'} style={myTeam !== null ? teamStyle(myTeam) : undefined}>
    <div className="halk-player-top">
      <span className="kicker">TUR {h.round} / {h.total}{h.multiplier > 1 ? ' · ×' + h.multiplier : ''}</span>
      {myTeam !== null && <HalkTeamBadge team={myTeam} small />}
    </div>
    <div className="halk-player-scores">
      {h.teams.map((_, t) => <span key={t} className={'halk-mini-score ' + (myTeam === t ? 'mine' : '')} style={teamStyle(t)}>
        {teamDef(t).emoji} <b>{formatScore(h.teamScores[t] ?? 0)}</b> <HalkGuesses h={h} team={t} compact />
      </span>)}
    </div>
    <p className="halk-player-question"><small>100 kişiye sorduk:</small> {h.question}</p>

    {mine ? <div className="halk-role-card role-answer" style={teamStyle(myTeam)} data-testid="halk-role-answer">
      <strong>Senin sıran!</strong>
      <span>Tahtadaki cevaplardan birini söyle ya da yaz. Doğru cevabın puanı takımına eklenir.</span>
    </div> : current ? <div className="halk-role-card halk-wait-card" style={teamStyle(current.team)} data-testid="halk-role-wait">
      <strong>Sıra: {turnPlayer?.name ?? 'Oyuncu'}</strong>
      <span>{teamDef(current.team).emoji} {teamDef(current.team).name}{nextMine >= 0 ? ' · Senin sıran ' + (nextMine - h.turnIndex) + ' cevap sonra' : ''}</span>
    </div> : <div className="halk-round-summary" data-testid="halk-round-summary">
      <strong>Tur tamamlandı</strong>
      {h.teams.map((_, t) => <div key={t} className="halk-round-result" style={teamStyle(t)}>
        <span>{teamDef(t).emoji} {teamDef(t).name}</span>
        <span>+{formatScore(h.roundScores[t] ?? 0)}</span>
        <b>Toplam {formatScore(h.teamScores[t] ?? 0)}</b>
      </div>)}
    </div>}

    {mine && <form className="guess-form halk-answer-form" onSubmit={submit}>
      <input value={text} onChange={e => setText(e.target.value)} maxLength={60} placeholder="Cevabını yaz…"
        aria-label="Cevabın" autoComplete="off" enterKeyHint="send" data-testid="halk-answer-input" />
      <button className="btn btn-primary" disabled={!text.trim()} aria-label="Cevabı gönder"><Send size={19} /></button>
    </form>}
    {mine && <HalkVoice key={h.turnKey} c={c} s={s} />}
    {feedback && !feedback.ok && mine && <p className="halk-feedback" role="status">{feedback.text}</p>}
    {mine && <button type="button" className="btn btn-ghost full" data-testid="halk-skip"
      onClick={() => { sound.play('click'); c.sendGame('halk_skip', { turnKey: h.turnKey }); }}>Bilmiyorum</button>}

    <HalkBoard h={h} compact />
    {h.event && <p className={'halk-player-event kind-' + h.event.kind}>{h.event.text}</p>}
  </section>;
}
