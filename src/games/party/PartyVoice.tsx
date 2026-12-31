import { useEffect, useRef, useState } from 'react';
import type { PlayerController } from '../../lib/player';
import { usePassaVoice } from '../words/usePassaVoice';

/**
 * Harf Çemberi-style voice answering for guessing players.
 * Speech is sent to the host as transcripts; the host checks it against the secret
 * answer, so the answer never has to be on the phone. Wrong speech is not a guess.
 */
export function usePartyVoiceGuess(c: PlayerController, s: { code: string; gameNumber: number; roundId: string }, options: {
  active: boolean;
  onHeard: (text: string) => void;
  event?: string;
}) {
  const id = c.session.player.playerId;
  const [heard, setHeard] = useState('');
  const state = useRef({ active: options.active, roundId: s.roundId });
  state.current = { active: options.active, roundId: s.roundId };
  const lastSent = useRef('');
  const lastSentAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const queued = useRef<string[] | null>(null);
  const heardCb = useRef(options.onHeard);
  heardCb.current = options.onHeard;
  // Keep the controller so sendGame keeps its `this` binding.
  const controller = useRef(c);
  controller.current = c;

  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const transcripts = queued.current;
    queued.current = null;
    if (!transcripts || !state.current.active) return;
    lastSentAt.current = Date.now();
    controller.current.sendGame(options.event ?? 'party_voice', { transcripts });
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // New turn or round: forget what was heard before.
  useEffect(() => {
    setHeard('');
    lastSent.current = '';
    window.clearTimeout(timer.current);
    timer.current = undefined;
    queued.current = null;
  }, [s.roundId]);

  const voice = usePassaVoice({
    voiceKey: 'aile-oyun:voice:' + s.code + ':' + id + ':' + s.gameNumber,
    active: options.active,
    onTranscript: (spoken, alternatives, isFinal) => {
      if (!state.current.active) return true;
      setHeard(spoken);
      heardCb.current(spoken);
      const signature = JSON.stringify(alternatives);
      if (signature !== lastSent.current || (isFinal && lastSent.current !== signature + ':final')) {
        lastSent.current = isFinal ? signature + ':final' : signature;
        queued.current = alternatives.slice(0, 3).map(t => t.slice(0, 120));
        const elapsed = Date.now() - lastSentAt.current;
        if (isFinal || elapsed >= 200) flush();
        else if (timer.current === undefined) {
          timer.current = window.setTimeout(() => flush(), 200 - elapsed);
        }
      }
      return false;
    },
  });

  return { ...voice, heard };
}

export function PartyVoiceControl({ voice, active }: {
  voice: ReturnType<typeof usePartyVoiceGuess>;
  active: boolean;
}) {
  return <div className={'pp-voice party-voice ' + (voice.enabled ? 'on ' : '') + (voice.listening ? 'listening' : '')}>
    <button type="button" className="pp-mic" onClick={voice.toggle}
      disabled={!voice.supported} aria-pressed={voice.enabled}
      aria-label={voice.enabled ? 'Sesli Mod Açık — mikrofonu kapat' : '🎙️ Sesli Cevap'}>
      <span className="pp-mic-icon" aria-hidden="true">🎙️</span>
      <span className="pp-mic-copy">
        <strong>{voice.enabled ? 'Sesli Mod Açık' : 'Sesli Cevap'}</strong>
        <small>{voice.enabled
          ? (voice.listening ? 'Dinliyorum... Tahminini söyle' : active ? 'Mikrofon hazırlanıyor…' : 'Sonraki turda otomatik dinleyecek')
          : 'Dokun, Türkçe söyle; doğru tahmin hemen gönderilsin'}</small>
      </span>
      {voice.enabled && <span className="pp-mic-stop">Kapat</span>}
    </button>
    {voice.problem && <p className="pp-voice-note" role="status">{voice.problem}</p>}
    {!voice.problem && voice.enabled && active && voice.heard && <p className="pp-voice-note party-voice-heard" aria-live="polite">
      Duyulan: “{voice.heard}” · Doğruysa hemen gönderilir, yanlış anlaşıldıysa tekrar söyle.
    </p>}
  </div>;
}
