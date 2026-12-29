import { getCachedGameData } from '../../lib/dataLoader';
import { sound } from '../../lib/sound';
import { uid } from '../../lib/utils';
import { rankOf, resetPlayer, scoreAnswer } from '../quiz/engine';
import type { HostState, Settings } from '../types';
import { buildBoard, buildDictionary, CITY_CATEGORIES, drawLetter, letterPool, toggleCell, type CityDictionary } from './cityScoring';
import { createMemoryRound, MEMORY_LEVELS } from './memory';
import { defaultFamilySettings, type CityPublic, type CitySecret, type FamilySettings, type MemoryPublic, type MemorySecret } from './types';

type S = HostState;

export const CITY_ROUND_MIN = 3;
export const CITY_ROUND_MAX = 15;
export const CITY_TIMES = [60, 90, 120, 180];
export const MEMORY_ROUNDS = [3, 5, 8];

export function familySettings(s: Settings): FamilySettings {
  const cfg = { ...defaultFamilySettings, ...(s.family ?? {}) };
  const cats = CITY_CATEGORIES.map(c => c.id).filter(id => cfg.cityCategories.includes(id));
  return {
    cityRounds: Math.max(CITY_ROUND_MIN, Math.min(CITY_ROUND_MAX, Math.round(cfg.cityRounds) || 5)),
    cityTime: CITY_TIMES.includes(cfg.cityTime) ? cfg.cityTime : 90,
    cityCategories: cats.length >= 2 ? cats : defaultFamilySettings.cityCategories,
    memoryLevel: MEMORY_LEVELS[cfg.memoryLevel] ? cfg.memoryLevel : 'orta',
    memoryRounds: MEMORY_ROUNDS.includes(cfg.memoryRounds) ? cfg.memoryRounds : 5,
  };
}

let dictCache: { source: unknown; dict: CityDictionary } | null = null;
function dictionary(): CityDictionary {
  const data = getCachedGameData('isimsehir');
  if (!data) return {};
  if (dictCache?.source !== data) dictCache = { source: data, dict: buildDictionary(data) };
  return dictCache.dict;
}

function timer(s: S, ms: number): S {
  const now = Date.now();
  return { ...s, startedAt: now, endsAt: ms ? now + ms : 0, duration: ms };
}

function ranks(s: S) {
  return Object.fromEntries(s.players.map(p => [p.playerId, rankOf(s.players, p.playerId)]));
}

function finish(s: S): S {
  sound.play('victory');
  return timer({ ...s, phase: 'final' }, 0);
}

function activePlayers(s: S) {
  return s.players.filter(p => p.online && s.participants.includes(p.playerId));
}

export function startFamily(s: S): S {
  const players = s.players.filter(p => p.online).map(resetPlayer);
  if (!players.length) return s;
  const cfg = familySettings(s.settings);
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, index: 0, phase: 'party',
    deck: [], answers: {}, answered: {}, question: null, reveal: null, participants: [],
    party: null, partySecret: null, words: null, wordsSecret: null, seen: [],
  };
  if (s.gameId === 'isimsehir') {
    const city: CityPublic = {
      kind: 'city', stage: 'letter', round: 1, total: cfg.cityRounds, letter: '', rollId: '', used: [],
      categories: cfg.cityCategories, progress: {}, done: {}, board: null, totals: {}, closeAt: 0,
    };
    const secret: CitySecret = { kind: 'city', drafts: {}, base: {}, skipped: [] };
    return nextLetter({ ...base, total: cfg.cityRounds, family: city, familySecret: secret }, 1);
  }
  const memory: MemoryPublic = {
    kind: 'memory', stage: 'ready', round: 1, total: cfg.memoryRounds, level: cfg.memoryLevel, scene: null,
    qIndex: 0, qTotal: MEMORY_LEVELS[cfg.memoryLevel].questions, question: null, answered: {}, reveal: null, roundPoints: {}, closeAt: 0,
  };
  return nextMemory({ ...base, total: cfg.memoryRounds, family: memory, familySecret: null }, 1);
}

/* ---------- İsim Şehir Hayvan ---------- */

function city(s: S) { return [s.family as CityPublic, s.familySecret as CitySecret] as const; }

function nextLetter(s: S, round: number): S {
  const [c] = city(s);
  const pool = letterPool(dictionary(), c.categories, c.total);
  const letter = drawLetter(pool, c.used, []);
  sound.play('chime');
  return timer({
    ...s, index: round - 1, roundId: uid(), previousRanks: ranks(s),
    participants: s.players.filter(p => p.online).map(p => p.playerId),
    family: { ...c, stage: 'letter', round, letter, rollId: uid(), progress: {}, done: {}, board: null, totals: {}, closeAt: 0 },
    familySecret: { kind: 'city', drafts: {}, base: {}, skipped: [] },
  }, 0);
}

function reroll(s: S): S {
  const [c, sec] = city(s);
  if (c.stage !== 'letter') return s;
  const pool = letterPool(dictionary(), c.categories, c.total);
  let skipped = [...sec.skipped, c.letter];
  if (pool.every(l => c.used.includes(l) || skipped.includes(l))) skipped = [];
  const letter = drawLetter(pool, c.used, skipped, c.letter);
  sound.play('click');
  return { ...s, family: { ...c, letter, rollId: uid() }, familySecret: { ...sec, skipped } };
}

function beginWriting(s: S): S {
  const [c, sec] = city(s);
  if (c.stage !== 'letter') return s;
  sound.play('go');
  return timer({
    ...s, roundId: uid(),
    participants: s.players.filter(p => p.online).map(p => p.playerId),
    family: { ...c, stage: 'writing', used: [...c.used, c.letter], progress: {}, done: {}, closeAt: 0 },
    familySecret: { ...sec, drafts: {} },
  }, familySettings(s.settings).cityTime * 1000);
}

function collect(s: S): S {
  const [c] = city(s);
  if (c.stage !== 'writing') return s;
  sound.play('lock');
  return timer({ ...s, family: { ...c, stage: 'collecting', closeAt: 0 } }, 1200);
}

function applyCityScores(s: S, board: NonNullable<CityPublic['board']>, totals: Record<string, number>): S {
  const [c, sec] = city(s);
  const players = s.players.map(p => p.playerId in sec.base ? { ...p, score: sec.base[p.playerId] + (totals[p.playerId] ?? 0) } : p);
  return { ...s, players, family: { ...c, board, totals } };
}

function showCityResult(s: S): S {
  const [c, sec] = city(s);
  const ids = s.participants.filter(id => s.players.some(p => p.playerId === id));
  const answers = Object.fromEntries(ids.map(id => [id, sec.drafts[id]?.values ?? []]));
  const { board, totals } = buildBoard(dictionary(), c.categories, c.letter, answers);
  const base = Object.fromEntries(s.players.filter(p => ids.includes(p.playerId)).map(p => [p.playerId, p.score]));
  sound.play('correct');
  const next: S = { ...s, family: { ...c, stage: 'result', closeAt: 0 }, familySecret: { ...sec, base } };
  return timer(applyCityScores(next, board, totals), 0);
}

function cityAllDone(s: S) {
  const [c] = city(s);
  const active = activePlayers(s);
  return active.length > 0 && active.every(p => c.done[p.playerId]);
}

function cityMessage(s: S, event: string, id: string, payload: any): S {
  const [c, sec] = city(s);
  if (c.stage !== 'writing' && c.stage !== 'collecting') return s;
  if (event === 'city_draft' || event === 'city_done') {
    const seq = Number(payload.seq);
    const prev = sec.drafts[id];
    let drafts = sec.drafts;
    let progress = c.progress;
    if (Array.isArray(payload.values) && Number.isFinite(seq) && (!prev || seq > prev.seq)) {
      const values = c.categories.map((_, i) => typeof payload.values[i] === 'string' ? payload.values[i].slice(0, 40) : '');
      drafts = { ...drafts, [id]: { values, seq } };
      const filled = values.filter(v => v.trim()).length;
      if (progress[id] !== filled) progress = { ...progress, [id]: filled };
    }
    let done = c.done;
    if (event === 'city_done' && c.stage === 'writing' && (!prev || seq >= prev.seq)) {
      const value = payload.done !== false;
      if (!!done[id] !== value) {
        done = { ...done, [id]: value };
        if (value) sound.play('lock');
      }
    }
    if (drafts === sec.drafts && done === c.done) return s;
    let next: S = { ...s, family: { ...c, progress, done }, familySecret: { ...sec, drafts } };
    if (c.stage === 'writing' && event === 'city_done') {
      if (cityAllDone(next)) return showCityResult(next);
      if (c.closeAt) next = { ...next, family: { ...(next.family as CityPublic), closeAt: 0 } };
    }
    return next;
  }
  return s;
}

function cityAction(s: S, action: string): S {
  const [c] = city(s);
  if (action === 'reroll') return reroll(s);
  if (action === 'go') return beginWriting(s);
  if (action === 'stop') return collect(s);
  if (action.startsWith('toggle:')) {
    if (c.stage !== 'result' || !c.board) return s;
    const rest = action.slice(7);
    const cut = rest.lastIndexOf(':');
    const result = toggleCell(c.board, rest.slice(0, cut), Number(rest.slice(cut + 1)));
    if (!result) return s;
    sound.play('click');
    return applyCityScores(s, result.board, result.totals);
  }
  if (action === 'next') {
    if (c.stage === 'letter') return beginWriting(s);
    if (c.stage === 'writing') return collect(s);
    if (c.stage === 'result') return c.round >= c.total ? finish(s) : nextLetter(s, c.round + 1);
  }
  return s;
}

/* ---------- Hafıza Ustası ---------- */

function mem(s: S) { return [s.family as MemoryPublic, s.familySecret as MemorySecret] as const; }

function nextMemory(s: S, round: number): S {
  const [m, prev] = mem(s);
  const recent = prev?.recent ?? [];
  const made = createMemoryRound(m.level, recent, prev?.scene.theme ?? -1);
  return timer({
    ...s, index: round - 1, roundId: uid(), previousRanks: ranks(s),
    participants: s.players.filter(p => p.online).map(p => p.playerId),
    family: { ...m, stage: 'ready', round, scene: null, qIndex: 0, qTotal: made.questions.length, question: null, answered: {}, reveal: null, roundPoints: {}, closeAt: 0 },
    familySecret: { kind: 'memory', scene: made.scene, questions: made.questions, answers: {}, recent: [...recent, ...made.used].slice(-120) },
  }, 3000);
}

function showScene(s: S): S {
  const [m, sec] = mem(s);
  sound.play('go');
  return timer({ ...s, family: { ...m, stage: 'look', scene: sec.scene } }, MEMORY_LEVELS[m.level].look * 1000);
}

function askMemory(s: S, qIndex: number): S {
  const [m, sec] = mem(s);
  const { correct: _c, focus: _f, note: _n, ...question } = sec.questions[qIndex];
  void _c; void _f; void _n;
  sound.play('chime');
  const participants = s.participants.filter(id => s.players.some(p => p.playerId === id));
  return timer({
    ...s, roundId: uid(), participants,
    family: { ...m, stage: 'question', scene: null, qIndex, question, answered: {}, reveal: null, closeAt: 0 },
    familySecret: { ...sec, answers: {} },
  }, MEMORY_LEVELS[m.level].answer * 1000);
}

function revealMemory(s: S): S {
  const [m, sec] = mem(s);
  if (m.stage !== 'question') return s;
  const q = sec.questions[m.qIndex];
  const results: NonNullable<MemoryPublic['reveal']>['results'] = {};
  const roundPoints = { ...m.roundPoints };
  const players = s.players.map(p => {
    if (!s.participants.includes(p.playerId)) return p;
    const a = sec.answers[p.playerId];
    const correct = !!a && a.choice === q.correct;
    const scored = scoreAnswer(correct, a?.elapsed ?? s.duration, s.duration, p.streak);
    results[p.playerId] = { choice: a ? a.choice : null, correct, points: scored.points, bonus: scored.bonus };
    roundPoints[p.playerId] = (roundPoints[p.playerId] ?? 0) + scored.points;
    return {
      ...p, score: p.score + scored.points, streak: scored.streak,
      bestStreak: Math.max(p.bestStreak, scored.streak),
      correctCount: p.correctCount + (correct ? 1 : 0),
      correctTime: p.correctTime + (correct && a ? a.elapsed : 0),
      fastest: correct && a ? (p.fastest === null ? a.elapsed : Math.min(p.fastest, a.elapsed)) : p.fastest,
    };
  });
  sound.play(Object.values(results).some(r => r.correct) ? 'correct' : 'wrong');
  return timer({
    ...s, players,
    family: { ...m, stage: 'reveal', scene: sec.scene, closeAt: 0, roundPoints, reveal: { correct: q.correct, focus: q.focus, note: q.note, results } },
  }, 7000);
}

function advanceMemory(s: S): S {
  const [m] = mem(s);
  switch (m.stage) {
    case 'ready': return showScene(s);
    case 'look': return askMemory(s, 0);
    case 'question': return revealMemory(s);
    case 'reveal':
      if (m.qIndex + 1 < m.qTotal) return askMemory(s, m.qIndex + 1);
      if (m.round >= m.total) return finish(s);
      return timer({ ...s, family: { ...m, stage: 'scoreboard', scene: null, question: null, reveal: null } }, 0);
    case 'scoreboard': return nextMemory(s, m.round + 1);
  }
}

function memoryAllDone(s: S) {
  const [, sec] = mem(s);
  const active = activePlayers(s);
  return active.length > 0 && active.every(p => sec.answers[p.playerId]);
}

function memoryMessage(s: S, event: string, id: string, payload: any): S {
  const [m, sec] = mem(s);
  if (event !== 'memory_answer' || m.stage !== 'question' || !m.question || sec.answers[id]) return s;
  const choice = payload.choice;
  if (!Number.isInteger(choice) || choice < 0 || choice >= m.question.options.length) return s;
  const elapsed = Date.now() - s.startedAt;
  if (elapsed > s.duration + 500) return revealMemory(s);
  sound.play('lock');
  const next: S = {
    ...s,
    family: { ...m, answered: { ...m.answered, [id]: choice } },
    familySecret: { ...sec, answers: { ...sec.answers, [id]: { choice, elapsed: Math.max(0, Math.min(s.duration, elapsed)) } } },
  };
  return memoryAllDone(next) ? revealMemory(next) : next;
}

/* ---------- shared ---------- */

export const FAMILY_EVENTS = ['city_draft', 'city_done', 'memory_answer'];

export function familyMessage(s: S, event: string, payload: any): S {
  if (s.phase !== 'party' || !s.family || !s.familySecret || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.participants.includes(id) || !s.players.some(p => p.playerId === id)) return s;
  return s.family.kind === 'city' ? cityMessage(s, event, id, payload) : memoryMessage(s, event, id, payload);
}

export function familyAction(s: S, action: string): S {
  if (s.phase !== 'party' || !s.family || !s.familySecret) return s;
  if (s.family.kind === 'city') return cityAction(s, action);
  return action === 'next' ? advanceMemory(s) : s;
}

export function familyPresenceChanged(s: S): S {
  const f = s.family;
  if (s.phase !== 'party' || !f || !s.familySecret) return s;
  const waiting = f.kind === 'city' ? f.stage === 'writing' : f.stage === 'question';
  if (!waiting) return s;
  const done = f.kind === 'city' ? cityAllDone(s) : memoryAllDone(s);
  const closeAt = done ? (f.closeAt || Date.now() + 4000) : 0;
  return closeAt === f.closeAt ? s : { ...s, family: { ...f, closeAt } };
}

export function familyTick(s: S, now: number): S {
  const f = s.family;
  if (s.phase !== 'party' || !f || !s.familySecret) return s;
  const expired = !!s.endsAt && now >= s.endsAt;
  const closed = !!f.closeAt && now >= f.closeAt;
  if (f.kind === 'city') {
    if (f.stage === 'writing') {
      if (expired) return collect(s);
      if (closed) return cityAllDone(s) ? showCityResult(s) : { ...s, family: { ...f, closeAt: 0 } };
    }
    if (f.stage === 'collecting' && expired) return showCityResult(s);
    return s;
  }
  if (f.stage === 'question' && closed && !expired) return memoryAllDone(s) ? revealMemory(s) : { ...s, family: { ...f, closeAt: 0 } };
  return expired ? advanceMemory(s) : s;
}

export function familyTicking(s: S): boolean {
  const f = s.family;
  if (s.phase !== 'party' || !f || !s.endsAt) return false;
  return f.stage === 'writing' || f.stage === 'question' || f.stage === 'look';
}
