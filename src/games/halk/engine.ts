import { getCachedGameData } from '../../lib/dataLoader';
import { sound } from '../../lib/sound';
import { markUsed, pickUnusedItems } from '../../lib/usedPool';
import { uid } from '../../lib/utils';
import { resetPlayer } from '../quiz/engine';
import type { HostState } from '../types';
import { teamDef } from '../party/teams';
import { matchHalkAnswer } from './match';
import { duelForRound, halkLobbyTeams, halkSettings, roundMultiplier } from './teams';
import type { HalkEvent, HalkPublic, HalkQuestion, HalkSecret } from './types';

type S = HostState;
export const HALK_EVENTS = ['halk_buzz', 'halk_answer', 'halk_voice'];

function hs(s: S) { return [s.halk as HalkPublic, s.halkSecret as HalkSecret] as const; }

function event(kind: HalkEvent['kind'], text: string, team: number | null = null): HalkEvent {
  return { id: uid(), kind, text, team };
}

function pool(): HalkQuestion[] {
  return (getCachedGameData('halk') ?? []) as HalkQuestion[];
}

function nameOf(s: S, id: string | null | undefined): string {
  return s.players.find(p => p.playerId === id)?.name ?? 'Oyuncu';
}

function tname(team: number | null): string {
  return team === null ? '' : teamDef(team).name;
}

/** Members in join order, online ones preferred. */
function members(s: S, team: number, teams: string[][]): string[] {
  const list = teams[team] ?? [];
  const online = list.filter(id => s.players.some(p => p.playerId === id && p.online));
  return online.length ? online : list;
}

function pickFaceoff(s: S, teams: string[][], duel: number[], ptr: number[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const team of duel) {
    const list = members(s, team, teams);
    if (list.length) result[team] = list[ptr[team] % list.length];
  }
  return result;
}

function beginRound(s: S, round: number): S {
  const [h, sec] = hs(s);
  const cfg = halkSettings(s.settings);
  const all = pool();
  let picked = pickUnusedItems('halk', all, q => q.id, 1, { exclude: sec.used }).picked[0];
  if (!picked) picked = all[Math.floor(Math.random() * all.length)];
  if (!picked) return s;
  markUsed('halk', [picked.id]);
  const duel = duelForRound(h.teams.length, round);
  const facePtr = [...sec.facePtr];
  const faceoff = pickFaceoff(s, h.teams, duel, facePtr);
  for (const team of duel) facePtr[team] = (facePtr[team] ?? 0) + 1;
  const multiplier = roundMultiplier(round, h.total, cfg.multiplier);
  sound.play('chime');
  const pub: HalkPublic = {
    ...h, stage: 'faceoff', round, multiplier,
    question: picked.q,
    tiles: picked.answers.map(() => ({ revealed: false, text: null, points: null })),
    duel, faceoff, buzzedBy: null, buzzedTeam: null, faceoffResults: [],
    controlTeam: null, turnId: null, strikes: 0, pot: 0, roundWinner: null, roundPoints: 0, stolen: false,
    event: event('info', 'Buzzer için hazır olun!'), feedback: {}, canUndo: false,
  };
  return {
    ...s, index: round - 1, roundId: uid(), startedAt: Date.now(), endsAt: 0, duration: 0,
    participants: s.players.map(p => p.playerId),
    halk: pub,
    halkSecret: { question: picked, used: [...sec.used, picked.id], facePtr, playPtr: sec.playPtr, undo: null },
  };
}

export function startHalk(s: S): S {
  const players = s.players.filter(p => p.online).map(resetPlayer);
  if (players.length < 2 || !pool().length) return s;
  const cfg = halkSettings(s.settings);
  const teams = halkLobbyTeams(players, s.settings);
  if (teams.some(t => !t.length)) return s;
  const pub: HalkPublic = {
    stage: 'faceoff', round: 1, total: cfg.rounds, multiplier: 1, question: '', tiles: [],
    teams, teamScores: teams.map(() => 0), duel: [], faceoff: {}, buzzedBy: null, buzzedTeam: null, faceoffResults: [],
    controlTeam: null, turnId: null, strikes: 0, pot: 0, roundWinner: null, roundPoints: 0, stolen: false,
    event: null, feedback: {}, canUndo: false,
  };
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, phase: 'party', total: cfg.rounds,
    deck: [], answers: {}, answered: {}, question: null, reveal: null, participants: [], seen: [],
    party: null, partySecret: null, words: null, wordsSecret: null, family: null, familySecret: null,
    halk: pub,
    halkSecret: { question: { id: '', q: '', answers: [] }, used: [], facePtr: teams.map(() => 0), playPtr: teams.map(() => 0), undo: null },
  };
  return beginRound(base, 1);
}

function revealedSum(h: HalkPublic, sec: HalkSecret): number {
  return sec.question.answers.reduce((sum, a, i) => sum + (h.tiles[i]?.revealed ? a.points : 0), 0);
}

function revealTile(h: HalkPublic, sec: HalkSecret, index: number): HalkPublic {
  const a = sec.question.answers[index];
  const tiles = h.tiles.map((t, i) => i === index ? { revealed: true, text: a.text, points: a.points } : t);
  return { ...h, tiles };
}

function allRevealed(h: HalkPublic): boolean {
  return h.tiles.length > 0 && h.tiles.every(t => t.revealed);
}

function giveControl(s: S, team: number, note: string): S {
  const [h, sec] = hs(s);
  const playPtr = [...sec.playPtr];
  const list = members(s, team, h.teams);
  const turnId = list.length ? list[playPtr[team] % list.length] : null;
  playPtr[team] = (playPtr[team] ?? 0) + 1;
  sound.play('go');
  return { ...s, halk: { ...h, stage: 'play', controlTeam: team, turnId, strikes: 0, pot: revealedSum(h, sec), event: event('control', note, team), feedback: {}, canUndo: false }, halkSecret: { ...sec, undo: null } };
}

function nextControlTurn(s: S, h: HalkPublic, sec: HalkSecret): string | null {
  const team = h.controlTeam!;
  const list = members(s, team, h.teams);
  if (!list.length) return null;
  return list[sec.playPtr[team] % list.length];
}

function endRound(s: S, h: HalkPublic, sec: HalkSecret, winner: number | null, stolen: boolean, ev: HalkEvent): S {
  const tiles = h.tiles.map((t, i) => t.revealed ? t : { revealed: true, text: sec.question.answers[i].text, points: sec.question.answers[i].points });
  const base = sec.question.answers.reduce((sum, a) => sum + a.points, 0);
  const points = winner === null ? 0 : base * h.multiplier;
  const teamScores = h.teamScores.map((score, t) => t === winner ? score + points : score);
  const players = s.players.map(p => {
    const t = h.teams.findIndex(team => team.includes(p.playerId));
    return t >= 0 ? { ...p, score: teamScores[t] } : p;
  });
  sound.play(stolen ? 'victory' : 'correct');
  return {
    ...s, players,
    halk: { ...h, stage: 'roundEnd', tiles, teamScores, pot: base, roundWinner: winner, roundPoints: points, stolen, turnId: null, event: ev, canUndo: false },
    halkSecret: { ...sec, undo: null },
  };
}

function snapshot(h: HalkPublic, sec: HalkSecret) {
  const { undo: _u, ...rest } = sec;
  void _u;
  return { pub: { ...h, canUndo: false }, secret: rest };
}

/** Apply an answer from the player whose turn it is. */
function judge(s: S, id: string, text: string, opts: { voice: boolean; forcedIndex?: number }): S {
  const [h0, sec] = hs(s);
  let h = h0;
  const answers = sec.question.answers;
  const index = opts.forcedIndex ?? matchHalkAnswer(text, answers);
  const hit = index >= 0 && index < answers.length && !h.tiles[index].revealed;
  const shown = text.trim().slice(0, 60);

  if (h.stage === 'answer') {
    const team = h.teams.findIndex(t => t.includes(id));
    const result = { playerId: id, team, text: shown, index: hit ? index : null };
    if (hit) h = revealTile(h, sec, index);
    const results = [...h.faceoffResults, result];
    h = { ...h, faceoffResults: results, pot: revealedSum(h, sec) };
    if (results.length === 1) {
      if (hit && index === 0) {
        sound.play('correct');
        return giveControl({ ...s, halk: h }, team, nameOf(s, id) + ' en popüler cevabı buldu! Söz ' + tname(team) + ' takımında.');
      }
      const other = h.duel.find(t => t !== team)!;
      const otherId = h.faceoff[other] ?? null;
      sound.play(hit ? 'correct' : 'wrong');
      return { ...s, halk: { ...h, turnId: otherId, event: event(hit ? 'correct' : 'wrong', hit
        ? nameOf(s, id) + ': “' + answers[index].text + '” (' + (index + 1) + '. cevap). Şimdi sıra ' + nameOf(s, otherId) + ' oyuncusunda!'
        : nameOf(s, id) + ': “' + shown + '” tahtada yok! Şimdi sıra ' + nameOf(s, otherId) + ' oyuncusunda!', team) } };
    }
    const [first, second] = results;
    sound.play(hit ? 'correct' : 'wrong');
    const rank = (r: typeof first) => r.index === null ? 99 : r.index;
    if (rank(first) === 99 && rank(second) === 99) {
      // Nobody found an answer: buzz again with the next players.
      const facePtr = [...sec.facePtr];
      const faceoff = pickFaceoff(s, h.teams, h.duel, facePtr);
      for (const t of h.duel) facePtr[t] = (facePtr[t] ?? 0) + 1;
      return { ...s, halk: { ...h, stage: 'faceoff', buzzedBy: null, buzzedTeam: null, faceoffResults: [], faceoff, turnId: null,
        event: event('wrong', 'İki oyuncu da bilemedi! Yeni buzzer için hazır olun.') }, halkSecret: { ...sec, facePtr } };
    }
    const winner = rank(second) < rank(first) ? second : first;
    const why = winner === second && rank(first) !== 99 ? 'daha üst sıradaki cevabı buldu' : winner === second ? 'cevabı buldu' : rank(second) === 99 ? 'rakibi bilemedi' : 'daha üst sıradaki cevabı buldu';
    return giveControl({ ...s, halk: h }, winner.team, nameOf(s, winner.playerId) + ' ' + why + '! Söz ' + tname(winner.team) + ' takımında.');
  }

  if (h.stage === 'play') {
    if (hit) {
      h = revealTile(h, sec, index);
      h = { ...h, pot: revealedSum(h, sec), feedback: {}, canUndo: false };
      sound.play('correct');
      const ev = event('correct', nameOf(s, id) + ': “' + answers[index].text + '” doğru!', h.controlTeam);
      if (allRevealed(h)) return endRound(s, h, sec, h.controlTeam, false, event('correct', 'Tüm cevaplar bulundu! ' + tname(h.controlTeam) + ' turu kazandı.', h.controlTeam));
      const playPtr = [...sec.playPtr];
      playPtr[h.controlTeam!]++;
      const turnId = nextControlTurn(s, h, { ...sec, playPtr });
      return { ...s, halk: { ...h, turnId, event: ev }, halkSecret: { ...sec, playPtr, undo: null } };
    }
    if (opts.voice) {
      // Speech that does not match is not a strike; the player can try again or type.
      return { ...s, halk: { ...h, feedback: { ...h.feedback, [id]: { id: uid(), text: 'Duyulan: “' + shown + '” tahtada bulunamadı. Tekrar söyle ya da yaz.', ok: false } } } };
    }
    const undo = snapshot(h, sec);
    const strikes = h.strikes + 1;
    sound.play('wrong');
    const already = index >= 0;
    const playPtr = [...sec.playPtr];
    playPtr[h.controlTeam!]++;
    if (strikes >= 3) {
      const stealTeam = h.duel.find(t => t !== h.controlTeam)!;
      return { ...s, halk: { ...h, stage: 'steal', strikes, turnId: null, canUndo: true, feedback: {},
        event: event('strike', '❌ 3. hata! ' + tname(stealTeam) + ' çalmak için tek şansını kullanacak.', h.controlTeam) },
        halkSecret: { ...sec, playPtr, undo } };
    }
    const turnId = nextControlTurn(s, h, { ...sec, playPtr });
    return { ...s, halk: { ...h, strikes, turnId, canUndo: true, feedback: {},
      event: event('strike', '❌ ' + nameOf(s, id) + ': “' + shown + '” ' + (already ? 'zaten açılmıştı!' : 'tahtada yok!'), h.controlTeam) },
      halkSecret: { ...sec, playPtr, undo } };
  }

  if (h.stage === 'steal') {
    const stealTeam = h.duel.find(t => t !== h.controlTeam)!;
    if (hit) {
      h = revealTile(h, sec, index);
      return endRound(s, h, sec, stealTeam, true, event('stealOk', '🎉 ' + tname(stealTeam) + ' “' + answers[index].text + '” cevabıyla puanları çaldı!', stealTeam));
    }
    if (opts.voice) {
      return { ...s, halk: { ...h, feedback: { ...h.feedback, [id]: { id: uid(), text: 'Duyulan: “' + shown + '” tahtada bulunamadı. Takımla konuşup tekrar deneyin.', ok: false } } } };
    }
    return endRound(s, h, sec, h.controlTeam, false, event('stealFail', '❌ “' + shown + '” tahtada yok! Puanlar ' + tname(h.controlTeam) + ' takımında kalıyor.', stealTeam));
  }
  return s;
}

export function halkMessage(s: S, ev: string, payload: any): S {
  if (s.phase !== 'party' || !s.halk || !s.halkSecret || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.players.some(p => p.playerId === id)) return s;
  const [h] = hs(s);
  if (ev === 'halk_buzz') {
    if (h.stage !== 'faceoff') return s;
    const team = h.duel.find(t => h.faceoff[t] === id);
    if (team === undefined) return s;
    sound.play('lock');
    return { ...s, halk: { ...h, stage: 'answer', buzzedBy: id, buzzedTeam: team, turnId: id, event: event('buzz', '🔔 ' + nameOf(s, id) + ' ilk bastı!', team) } };
  }
  if (ev === 'halk_answer' || ev === 'halk_voice') {
    const voice = ev === 'halk_voice';
    const allowed = h.stage === 'steal'
      ? h.teams[h.duel.find(t => t !== h.controlTeam)!]?.includes(id)
      : h.turnId === id;
    if (!allowed) return s;
    if (voice) {
      const transcripts: unknown[] = Array.isArray(payload.transcripts) ? payload.transcripts.slice(0, 3) : [];
      const texts = transcripts.filter((t): t is string => typeof t === 'string' && !!t.trim());
      if (!texts.length) return s;
      const answers = s.halkSecret.question.answers;
      const match = texts.find(t => { const i = matchHalkAnswer(t, answers); return i >= 0 && !h.tiles[i]?.revealed; });
      return judge(s, id, match ?? texts[0], { voice: true });
    }
    const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 80) : '';
    if (!text) return s;
    return judge(s, id, text, { voice: false });
  }
  return s;
}

export function halkAction(s: S, action: string): S {
  if (s.phase !== 'party' || !s.halk || !s.halkSecret) return s;
  const [h, sec] = hs(s);
  if (action === 'next') {
    if (h.stage !== 'roundEnd') return s;
    if (h.round >= h.total) {
      sound.play('victory');
      return { ...s, phase: 'final', startedAt: Date.now(), endsAt: 0, duration: 0 };
    }
    return beginRound(s, h.round + 1);
  }
  if (action.startsWith('reveal:')) {
    const index = Number(action.slice(7));
    if (!Number.isInteger(index) || index < 0 || index >= h.tiles.length || h.tiles[index].revealed) return s;
    if (h.stage === 'answer' && h.turnId) return judge(s, h.turnId, sec.question.answers[index].text, { voice: false, forcedIndex: index });
    if (h.stage === 'play' && h.turnId) return judge(s, h.turnId, sec.question.answers[index].text, { voice: false, forcedIndex: index });
    if (h.stage === 'steal') {
      const stealTeam = h.duel.find(t => t !== h.controlTeam)!;
      const id = h.teams[stealTeam]?.[0];
      if (id) return judge(s, id, sec.question.answers[index].text, { voice: false, forcedIndex: index });
    }
    return s;
  }
  if (action === 'wrong') {
    // Host marks the current answer as wrong.
    if (h.stage === 'answer' && h.turnId) return judge(s, h.turnId, '(cevap yok)', { voice: false, forcedIndex: -1 });
    if (h.stage === 'play' && h.turnId) return judge(s, h.turnId, '(cevap yok)', { voice: false, forcedIndex: -1 });
    if (h.stage === 'steal') {
      const stealTeam = h.duel.find(t => t !== h.controlTeam)!;
      const id = h.teams[stealTeam]?.[0];
      if (id) return judge(s, id, '(cevap yok)', { voice: false, forcedIndex: -1 });
    }
    return s;
  }
  if (action === 'undo') {
    if (!h.canUndo || !sec.undo) return s;
    sound.play('click');
    return { ...s, halk: { ...sec.undo.pub, event: event('info', '↩️ Son hata geri alındı.'), canUndo: false }, halkSecret: { ...sec.undo.secret, undo: null } };
  }
  if (action === 'buzz:') return s;
  return s;
}

export function halkPresenceChanged(s: S): S {
  const h = s.halk;
  if (s.phase !== 'party' || !h || !s.halkSecret) return s;
  // If the player whose turn it is left, pass to the next online teammate.
  if ((h.stage === 'play') && h.turnId && h.controlTeam !== null) {
    const p = s.players.find(x => x.playerId === h.turnId);
    if (p && !p.online) {
      const list = members(s, h.controlTeam, h.teams);
      if (list.length && !list.includes(h.turnId)) return { ...s, halk: { ...h, turnId: list[0] } };
    }
  }
  return s;
}
