import { getCachedGameData } from '../../lib/dataLoader';
import { sound } from '../../lib/sound';
import { markUsed, pickUnusedItems } from '../../lib/usedPool';
import { uid } from '../../lib/utils';
import { resetPlayer } from '../quiz/engine';
import type { HostState } from '../types';
import { teamDef } from '../party/teams';
import { matchHalkAnswer, normalizeHalk } from './match';
import { halkLobbyTeams, halkSettings, roundMultiplier } from './teams';
import type { HalkEvent, HalkPublic, HalkQuestion, HalkSecret, HalkTurn } from './types';

type S = HostState;
export const HALK_EVENTS = ['halk_answer', 'halk_voice', 'halk_skip'];

function event(kind: HalkEvent['kind'], text: string, team: number | null = null): HalkEvent {
  return { id: uid(), kind, text, team };
}
function pool(): HalkQuestion[] {
  return (getCachedGameData('halk') ?? []) as HalkQuestion[];
}
function nameOf(s: S, id: string | null | undefined): string {
  return s.players.find(p => p.playerId === id)?.name ?? 'Oyuncu';
}
function syncPlayers(s: S, h: HalkPublic) {
  return s.players.map(p => {
    const t = h.teams.findIndex(team => team.includes(p.playerId));
    return t >= 0 ? { ...p, score: h.teamScores[t] ?? 0 } : p;
  });
}

export const GUESSES_PER_TEAM = 3;

/** Her takımın 3 tahmin hakkı vardır; takımlar sırayla oynar, takım içi sıra sonraki soruda kaldığı yerden devam eder. */
export function buildHalkTurns(teams: string[][], round: number, nextPlayers: Record<string, string> = {}): HalkTurn[] {
  const n = teams.length;
  // Oyun Mavi Takım ile başlar; sonraki sorularda başlayan takım değişir.
  const base = n >= 2 ? [1, 0, ...Array.from({ length: n - 2 }, (_, i) => i + 2)] : [0];
  const start = (round - 1) % n;
  const teamOrder = base.map((_, i) => base[(start + i) % n]);
  const cursors = teams.map((list, t) => {
    const i = list.indexOf(nextPlayers[t]);
    return i >= 0 ? i : 0;
  });
  const turns: HalkTurn[] = [];
  for (let i = 0; i < GUESSES_PER_TEAM; i++) {
    for (const team of teamOrder) {
      const list = teams[team];
      if (!list.length) continue;
      const playerId = list[cursors[team] % list.length];
      cursors[team]++;
      turns.push({ playerId, team, status: 'pending', text: '', points: 0 });
    }
  }
  return turns;
}

function beginRound(s: S, round: number): S {
  const h = s.halk!;
  const sec = s.halkSecret!;
  const cfg = halkSettings(s.settings);
  const all = pool();
  let picked = pickUnusedItems('halk', all, q => q.id, 1, { exclude: sec.used }).picked[0];
  if (!picked) picked = all[Math.floor(Math.random() * all.length)];
  if (!picked) return s;
  markUsed('halk', [picked.id]);

  // Oyuna sonradan katılanlar en küçük takıma eklenir.
  const teams = h.teams.map(t => t.filter(id => s.players.some(p => p.playerId === id)));
  for (const p of s.players) {
    if (p.online && !teams.some(t => t.includes(p.playerId))) {
      let best = 0;
      for (let i = 1; i < teams.length; i++) if (teams[i].length < teams[best].length) best = i;
      teams[best].push(p.playerId);
    }
  }
  let active = teams.map(t => t.filter(id => s.players.some(p => p.playerId === id && p.online)));
  if (!active.some(t => t.length)) active = teams;
  // Takımın tamamı çevrimdışıysa yine de tahmin hakkı kaybolmasın diye tüm üyeleri kullan.
  active = active.map((t, i) => t.length ? t : teams[i]);
  const nextPlayers = sec.nextPlayers ?? {};
  // Kayıtlı sıradaki oyuncu çevrimdışıysa ondan sonraki çevrimiçi oyuncudan başla.
  const starts: Record<string, string> = {};
  teams.forEach((t, i) => {
    const wanted = nextPlayers[i];
    if (!wanted) return;
    const at = Math.max(0, t.indexOf(wanted));
    for (let k = 0; k < t.length; k++) {
      const id = t[(at + k) % t.length];
      if (active[i].includes(id)) { starts[i] = id; break; }
    }
  });
  const turns = buildHalkTurns(active, round, starts);
  const multiplier = roundMultiplier(round, h.total, cfg.multiplier);
  sound.play('chime');
  const pub: HalkPublic = {
    stage: 'play', round, total: h.total, multiplier, question: picked.q,
    tiles: picked.answers.map(() => ({ revealed: false, text: null, points: null, team: null })),
    teams, teamScores: [...h.teamScores], roundScores: teams.map(() => 0),
    turns, turnIndex: 0, turnKey: uid(), turnId: turns[0]?.playerId ?? null,
    event: event('info', 'Takımlar sırayla cevap veriyor. Her takımın 3 tahmin hakkı var!'),
    feedback: {}, canUndo: false,
  };
  return {
    ...s, index: round - 1, roundId: uid(), startedAt: Date.now(), endsAt: 0, duration: 0,
    participants: s.players.map(p => p.playerId),
    halk: pub,
    halkSecret: { question: picked, used: [...sec.used, picked.id], nextPlayers: { ...nextPlayers }, undo: null, undoNext: null },
  };
}

export function startHalk(s: S): S {
  const players = s.players.filter(p => p.online).map(resetPlayer);
  if (players.length < 2 || !pool().length) return s;
  const cfg = halkSettings(s.settings);
  const teams = halkLobbyTeams(players, s.settings);
  if (teams.some(t => !t.length)) return s;
  const pub: HalkPublic = {
    stage: 'play', round: 1, total: cfg.rounds, multiplier: 1, question: '', tiles: [],
    teams, teamScores: teams.map(() => 0), roundScores: teams.map(() => 0),
    turns: [], turnIndex: 0, turnKey: '', turnId: null, event: null, feedback: {}, canUndo: false,
  };
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, phase: 'party', total: cfg.rounds,
    deck: [], answers: {}, answered: {}, question: null, reveal: null, participants: [], seen: [],
    party: null, partySecret: null, words: null, wordsSecret: null, family: null, familySecret: null,
    halk: pub,
    halkSecret: { question: { id: '', q: '', answers: [] }, used: [], nextPlayers: {}, undo: null, undoNext: null },
  };
  return beginRound(base, 1);
}

function endRound(h: HalkPublic, sec: HalkSecret): HalkPublic {
  return {
    ...h, stage: 'roundEnd', turnId: null,
    tiles: h.tiles.map((t, i) => t.revealed ? t : { revealed: true, text: sec.question.answers[i].text, points: sec.question.answers[i].points, team: null }),
  };
}

function available(s: S, id: string): boolean {
  return s.players.some(p => p.playerId === id && p.online);
}

function advance(s: S, h: HalkPublic, sec: HalkSecret): HalkPublic {
  if (h.tiles.every(t => t.revealed)) return endRound(h, sec);
  const turns = [...h.turns];
  for (let i = h.turnIndex + 1; i < turns.length; i++) {
    if (turns[i].status !== 'pending') continue;
    if (!available(s, turns[i].playerId)) {
      // Oyuncu ayrıldıysa aynı takımdan başka biri cevap verir; takım hakkını kaybetmez.
      const team = turns[i].team;
      const list = h.teams[team];
      const at = list.indexOf(turns[i].playerId);
      let replacement: string | undefined;
      for (let k = 1; k <= list.length; k++) {
        const id = list[(at + k) % list.length];
        if (available(s, id)) { replacement = id; break; }
      }
      if (!replacement) {
        // Kimse bağlı değilse sırayı koru; ev sahibi gerekirse yanlış sayabilir.
        return { ...h, turns, turnIndex: i, turnId: turns[i].playerId, turnKey: uid() };
      }
      turns[i] = { ...turns[i], playerId: replacement };
    }
    return { ...h, turns, turnIndex: i, turnId: turns[i].playerId, turnKey: uid() };
  }
  return endRound({ ...h, turns, turnIndex: turns.length }, sec);
}

function resolve(s: S, id: string, text: string, kind: 'answer' | 'wrong' | 'skip', forcedIndex?: number): S {
  const h = s.halk!;
  const sec = s.halkSecret!;
  if (h.stage !== 'play' || h.turnId !== id) return s;
  const turn = h.turns?.[h.turnIndex];
  if (!turn || turn.playerId !== id) return s;
  const answers = sec.question.answers;
  const index = kind === 'answer' ? (forcedIndex ?? matchHalkAnswer(text, answers)) : -1;
  const hit = index >= 0 && index < answers.length && !h.tiles[index].revealed;
  const shown = text.trim().replace(/\s+/g, ' ').slice(0, 60);
  const team = turn.team;
  const points = hit ? answers[index].points * h.multiplier : 0;

  const tiles = hit
    ? h.tiles.map((t, i) => i === index ? { revealed: true, text: answers[index].text, points: answers[index].points, team } : t)
    : h.tiles;
  const turns = h.turns.map((t, i) => i === h.turnIndex
    ? { ...t, status: (hit ? 'correct' : kind === 'skip' ? 'skip' : 'wrong') as HalkTurn['status'], text: hit ? answers[index].text : shown, points }
    : t);
  let ev: HalkEvent;
  if (hit) {
    sound.play('correct');
    ev = event('correct', nameOf(s, id) + ': “' + answers[index].text + '” doğru! ' + teamDef(team).name + ' +' + points, team);
  } else if (kind === 'skip') {
    sound.play('click');
    ev = event('info', nameOf(s, id) + ': Bilmiyorum, sırayı geçti.', team);
  } else {
    sound.play('wrong');
    ev = event('wrong', '❌ ' + nameOf(s, id) + ': “' + shown + '”' + (index >= 0 ? ' zaten açılmıştı!' : ' tahtada yok!'), team);
  }
  const nextH = advance(s, {
    ...h, tiles, turns,
    teamScores: h.teamScores.map((v, t) => t === team ? v + points : v),
    roundScores: h.roundScores.map((v, t) => t === team ? v + points : v),
    event: ev, feedback: {}, canUndo: true, turnKey: uid(),
  }, sec);
  const list = h.teams[team];
  const at = list.indexOf(id);
  const nextPlayers = { ...(sec.nextPlayers ?? {}) };
  if (list.length) nextPlayers[team] = list[(at + 1) % list.length];
  return {
    ...s, halk: nextH, players: syncPlayers(s, nextH),
    halkSecret: { ...sec, nextPlayers, undo: { ...h, feedback: {} }, undoNext: sec.nextPlayers ?? {} },
  };
}

const filler = new Set([
  'bence', 'sey', 'seey', 'eee', 'ee', 'e', 'eeee', 'ii', 'i', 'iii', 'hmm', 'hm', 'hmmm', 'himm',
  'yani', 'evet', 'acaba', 'sanirim', 'galiba', 'cevap', 'cevabim', 'tahminim', 'benim', 'bir', 'bu',
  'iste', 'halk', 'aa', 'aaa', 'aaah', 'ah', 'uh', 'um', 'umm', 'mm', 'mmm', 'bir dakika', 'dur', 'durun',
]);
const skipPhrases = new Set(['bilmiyorum', 'pas', 'pas geciyorum', 'ben pas', 'bilemiyorum', 'fikrim yok', 'bilmiyorum pas']);

export function isUsableVoice(text: string): boolean {
  const tokens = normalizeHalk(text).split(' ').filter(Boolean);
  return tokens.some(t => /[a-z0-9]/.test(t) && !filler.has(t) && !/^(e+|i+|h?m+|a+)$/.test(t));
}

function retry(s: S, id: string, text?: string): S {
  const h = s.halk!;
  const message = text
    ? 'Duyulan: “' + text.trim().slice(0, 60) + '”. Tekrar söyleyebilir veya yazabilirsin.'
    : 'Seni duyamadım. Tekrar söyle, yaz ya da “Bilmiyorum”a bas.';
  return { ...s, halk: { ...h, feedback: { ...h.feedback, [id]: { id: uid(), text: message, ok: false } } } };
}

export function halkMessage(s: S, ev: string, payload: any): S {
  if (s.phase !== 'party' || !s.halk || !s.halkSecret || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.players.some(p => p.playerId === id)) return s;
  const h = s.halk;
  if (h.stage !== 'play' || !h.turns || h.turnId !== id) return s;
  if (payload.turnKey !== undefined && payload.turnKey !== h.turnKey) return s;

  if (ev === 'halk_skip') return resolve(s, id, '', 'skip');
  if (ev === 'halk_answer') {
    const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 80) : '';
    if (!text) return s;
    if (skipPhrases.has(normalizeHalk(text))) return resolve(s, id, '', 'skip');
    return resolve(s, id, text, 'answer');
  }
  if (ev === 'halk_voice') {
    const transcripts: unknown[] = Array.isArray(payload.transcripts) ? payload.transcripts.slice(0, 3) : [];
    const texts = transcripts.filter((t): t is string => typeof t === 'string' && !!t.trim()).map(t => t.slice(0, 120));
    const answers = s.halkSecret.question.answers;
    const match = texts.find(t => { const i = matchHalkAnswer(t, answers); return i >= 0 && !h.tiles[i]?.revealed; });
    if (match) return resolve(s, id, match, 'answer');
    if (payload.final !== true) return s;
    const usable = texts.find(isUsableVoice);
    if (!usable) return retry(s, id);
    if (skipPhrases.has(normalizeHalk(usable))) return resolve(s, id, '', 'skip');
    return resolve(s, id, usable, 'answer');
  }
  return s;
}

export function halkAction(s: S, action: string): S {
  if (s.phase !== 'party' || !s.halk || !s.halkSecret) return s;
  let h = s.halk;
  const sec = s.halkSecret;
  // Eski sürümden kalan bir oyun varsa yeni kurallarla devam et.
  if (!h.turns) {
    if (action === 'next' && h.round >= h.total) return { ...s, phase: 'final', endsAt: 0, duration: 0 };
    return beginRound(s, Math.min(h.total, h.round + (h.stage === 'roundEnd' ? 1 : 0)));
  }
  if (action === 'next') {
    if (h.stage !== 'roundEnd') return s;
    if (h.round >= h.total) {
      sound.play('victory');
      return { ...s, phase: 'final', startedAt: Date.now(), endsAt: 0, duration: 0 };
    }
    return beginRound(s, h.round + 1);
  }
  if (action === 'undo') {
    if (!h.canUndo || !sec.undo) return s;
    const previous = sec.undo;
    h = { ...previous, turnKey: uid(), canUndo: false, feedback: {}, event: event('info', '↩️ Son cevap geri alındı.'), };
    sound.play('click');
    return { ...s, halk: h, players: syncPlayers(s, h), halkSecret: { ...sec, nextPlayers: sec.undoNext ?? sec.nextPlayers ?? {}, undo: null, undoNext: null } };
  }
  if (h.stage !== 'play' || !h.turnId) return s;
  if (action.startsWith('reveal:')) {
    const index = Number(action.slice(7));
    if (!Number.isInteger(index) || index < 0 || index >= h.tiles.length || h.tiles[index].revealed) return s;
    return resolve(s, h.turnId, sec.question.answers[index].text, 'answer', index);
  }
  if (action === 'wrong') {
    return resolve(s, h.turnId, '(cevap yok)', 'wrong');
  }
  return s;
}

export function halkPresenceChanged(s: S): S {
  const h = s.halk;
  if (s.phase !== 'party' || !h || !s.halkSecret || !h.turns || h.stage !== 'play' || !h.turnId) return s;
  // Odadan tamamen çıkarılan oyuncunun sırasını geç; kısa bağlantı kopmalarında bekle.
  if (!s.players.some(p => p.playerId === h.turnId)) {
    const team = h.turns[h.turnIndex].team;
    const replacement = h.teams[team].find(id => available(s, id));
    if (replacement) {
      const turns = h.turns.map((t, i) => i === h.turnIndex ? { ...t, playerId: replacement } : t);
      return { ...s, halk: { ...h, turns, turnId: replacement, turnKey: uid() } };
    }
    const turns = h.turns.map((t, i) => i === h.turnIndex ? { ...t, status: 'skip' as const, text: 'Odadan ayrıldı' } : t);
    return { ...s, halk: advance(s, { ...h, turns }, s.halkSecret) };
  }
  return s;
}
