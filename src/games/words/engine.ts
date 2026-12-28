import { shuffle, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import type { HostState, Player, Settings } from '../types';
import { rankOf, resetPlayer } from '../quiz/engine';
import { normalize } from '../party/common';
import { lingoWords, TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { matchesPassa, passaClues, WHEEL_LETTERS } from './passaparolaClues';
import { defaultWordSettings, type LingoElimination, type LingoProgress, type PassaResponse, type TileMark, type WordPublic, type WordSettings } from './types';
import { matchSpokenPassa } from './speechMatch';

type S = HostState;

export function wordSettings(s: Settings): WordSettings {
  return { ...defaultWordSettings, ...(s.words ?? {}) };
}

export function lingoModeFor(settings: Settings, playerCount: number): 'elimination' | 'classic' {
  const mode = wordSettings(settings).lingoMode;
  if (mode === 'elimination' || mode === 'classic') return mode;
  return playerCount >= 3 ? 'elimination' : 'classic';
}

export function evaluateLingo(guess: string, answer: string): TileMark[] {
  const g = Array.from(turkishUpper(guess));
  const a = Array.from(turkishUpper(answer));
  const marks: TileMark[] = g.map(() => 'gray');
  const remaining = new Map<string, number>();
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) marks[i] = 'green';
    else remaining.set(a[i], (remaining.get(a[i]) ?? 0) + 1);
  }
  for (let i = 0; i < g.length; i++) {
    if (marks[i] === 'green') continue;
    const count = remaining.get(g[i]) ?? 0;
    if (count > 0) {
      marks[i] = 'yellow';
      remaining.set(g[i], count - 1);
    }
  }
  return marks;
}

export function lingoScore(attemptIndex: number, elapsed: number, duration: number) {
  const base = 1000 - attemptIndex * 120;
  const ratio = duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 1;
  const bonus = Math.round(300 * (1 - ratio));
  return { base, bonus, points: base + bonus };
}

export function passaScore(elapsed: number, duration: number) {
  const ratio = duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 1;
  return 100 + Math.round(200 * (1 - ratio));
}

function timer(s: S, ms: number): S {
  const now = Date.now();
  return { ...s, startedAt: now, endsAt: ms ? now + ms : 0, duration: ms };
}

function emptyLingo(): LingoProgress {
  return { guesses: [], status: 'playing', points: 0, base: 0, bonus: 0, elapsed: 0 };
}

function emptyResponse(): PassaResponse {
  return { status: 'thinking', points: 0, wrong: 0, feedback: '', feedbackId: '' };
}

function emptyPublic(kind: WordPublic['kind']): WordPublic {
  return {
    kind, stage: 'playing', round: 1, total: 1, answer: null, first: '',
    lingo: {}, pass: 1, letterIndex: 0,
    letters: kind === 'passaparola' ? WHEEL_LETTERS.map(() => 'pending') : [],
    clue: '', responses: {}, closeAt: 0, processed: [],
  };
}

function preferFresh<T>(items: T[], id: (item: T) => string, seen: Set<string>): T[] {
  return shuffle(items).sort((a, b) => Number(seen.has(id(a))) - Number(seen.has(id(b))));
}

function remember(seen: string[], ids: string[]): string[] {
  return [...seen.filter(x => !ids.includes(x)), ...ids].slice(-700);
}

function award(players: Player[], id: string, points: number, elapsed: number): Player[] {
  return players.map(p => {
    if (p.playerId !== id) return p;
    const streak = p.streak + 1;
    return {
      ...p,
      score: p.score + points,
      streak,
      bestStreak: Math.max(p.bestStreak, streak),
      correctCount: p.correctCount + 1,
      correctTime: p.correctTime + elapsed,
      fastest: p.fastest === null ? elapsed : Math.min(p.fastest, elapsed),
    };
  });
}

export function startWords(s: S): S {
  const players = s.players.filter(p => p.online).map(resetPlayer);
  if (!players.length) return s;
  const cfg = wordSettings(s.settings);
  const seen = new Set(s.seen);
  const wantsElimination = s.gameId === 'lingo' && lingoModeFor(s.settings, players.length) === 'elimination';
  const elimination = wantsElimination && players.length >= 2;
  let deck: string[];
  let ids: string[];
  if (s.gameId === 'lingo') {
    let pool = lingoWords;
    if (cfg.lingoLevel === 'cocuk') pool = lingoWords.filter(w => w.tag === 'cocuk');
    else if (cfg.lingoLevel === 'zor') pool = lingoWords.filter(w => w.tag === 'zor');
    else pool = lingoWords.filter(w => w.tag !== 'zor');
    deck = preferFresh(pool, w => 'lingo-' + w.word, seen).slice(0, elimination ? players.length - 1 : cfg.lingoCount).map(w => w.word);
    ids = deck.map(w => 'lingo-' + w);
  } else {
    const selected = WHEEL_LETTERS.map(letter => {
      const pool = passaClues.filter(c => c.letter === letter && (cfg.passaSet === 'mixed' || c.set === cfg.passaSet));
      return preferFresh(pool, c => c.id, seen)[0];
    });
    deck = selected.map(c => c.id);
    ids = deck;
  }
  const kind = s.gameId === 'lingo' ? 'lingo' : 'passaparola';
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, index: 0, total: deck.length,
    deck: [], answers: {}, answered: {}, question: null, reveal: null, participants: [],
    party: null, partySecret: null, seen: remember(s.seen, ids),
    words: {
      ...emptyPublic(kind), total: deck.length,
      ...(elimination ? eliminationFields({
        contestants: players.map(p => p.playerId), eliminatedIds: [], eliminationOrder: [],
        lastEliminatedId: null, championId: null, tieBreak: false,
      }) : {}),
      ...(s.gameId === 'lingo' && players.length === 1 ? { soloPractice: true } : {}),
    },
    wordsSecret: { deck, answer: '', accepted: [] },
  };
  return kind === 'lingo' ? beginLingo(base, 0) : beginLetter(base, 0, 1);
}

function eliminationFields(e: LingoElimination) {
  return { elimination: e, eliminatedIds: e.eliminatedIds, eliminationOrder: e.eliminationOrder };
}

function roundBase(s: S, index: number): S {
  // Retain existing participants across temporary disconnections and add new players.
  const previous = new Set(s.participants);
  const e = s.words?.elimination;
  const participants = e
    ? s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId)).map(p => p.playerId)
    : s.players.filter(p => p.online || previous.has(p.playerId)).map(p => p.playerId);
  return {
    ...s, phase: 'party', index, roundId: uid(),
    participants: participants.length ? participants : s.players.map(p => p.playerId),
    previousRanks: Object.fromEntries(s.players.map(p => [p.playerId, rankOf(s.players, p.playerId)])),
  };
}

function beginLingo(s: S, index: number): S {
  const next = roundBase(s, index);
  const word = s.wordsSecret!.deck[index];
  sound.play('go');
  return timer({
    ...next,
    wordsSecret: { ...s.wordsSecret!, answer: word, accepted: [] },
    words: {
      ...emptyPublic('lingo'), round: index + 1, total: s.total,
      ...(s.words?.elimination ? eliminationFields({ ...s.words.elimination, lastEliminatedId: null, tieBreak: false }) : {}),
      ...(s.words?.soloPractice ? { soloPractice: true } : {}),
      first: Array.from(word)[0],
      lingo: Object.fromEntries(next.participants.map(id => [id, emptyLingo()])),
    },
  }, wordSettings(s.settings).lingoTime * 1000);
}

function beginLetter(s: S, index: number, pass: 1 | 2): S {
  const next = roundBase(s, index);
  const clue = passaClues.find(c => c.id === s.wordsSecret!.deck[index])!;
  sound.play('go');
  return timer({
    ...next,
    wordsSecret: { ...s.wordsSecret!, answer: clue.answer, accepted: clue.acceptedAnswers },
    words: {
      ...s.words!, stage: 'playing', round: index + 1, total: 26,
      pass, letterIndex: index, first: clue.letter, clue: clue.clue,
      answer: null, closeAt: 0, processed: [],
      responses: Object.fromEntries(next.participants.map(id => [id, emptyResponse()])),
    },
  }, wordSettings(s.settings).passaTime * 1000);
}

export function finishWords(s: S): S {
  sound.play('victory');
  return timer({ ...s, phase: 'final' }, 0);
}

function endLingo(s: S): S {
  const w = s.words!;
  if (w.stage !== 'playing') return s;
  const players = s.players.map(p =>
    s.participants.includes(p.playerId) && w.lingo[p.playerId]?.status !== 'solved'
      ? { ...p, streak: 0 } : p);
  const any = Object.values(w.lingo).some(p => p.status === 'solved');
  let extra = {};
  if (w.elimination) {
    const e = w.elimination;
    const active = players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId));
    let next = { ...e };
    if (active.length > 1) {
      const time = (p: Player) => {
        const r = w.lingo[p.playerId];
        return r?.status === 'solved' ? r.elapsed : s.duration;
      };
      const attempts = (p: Player) => w.lingo[p.playerId]?.guesses.length ?? 0;
      const ranked = [...active].sort((a, b) =>
        a.score - b.score ||
        a.correctCount - b.correctCount ||
        time(b) - time(a) ||
        attempts(b) - attempts(a) ||
        b.joinedAt - a.joinedAt ||
        (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
      const out = ranked[0];
      const eliminatedIds = [...e.eliminatedIds, out.playerId];
      next = {
        ...e, eliminatedIds, eliminationOrder: [...e.eliminationOrder, out.playerId],
        lastEliminatedId: out.playerId,
        tieBreak: active.some(p => p.playerId !== out.playerId && p.score === out.score),
      };
    }
    const remaining = active.filter(p => !next.eliminatedIds.includes(p.playerId));
    if (remaining.length === 1) next.championId = remaining[0].playerId;
    extra = eliminationFields(next);
  }
  if (w.elimination) sound.play('eliminate');
  else if (!any) sound.play('wrong');
  return timer({
    ...s, players,
    words: { ...w, ...extra, stage: 'result', answer: s.wordsSecret!.answer, closeAt: 0 },
  }, 15000);
}

function endLetter(s: S, hostPass = false): S {
  const w = s.words!;
  if (w.stage !== 'playing') return s;
  const responses = Object.values(w.responses);
  const correct = responses.some(r => r.status === 'correct');
  const passed = hostPass || responses.some(r => r.status === 'passed');
  const status = correct ? 'correct' : passed && w.pass === 1 ? 'passed' : 'missed';
  const letters = [...w.letters];
  letters[w.letterIndex] = status;
  const players = s.players.map(p =>
    s.participants.includes(p.playerId) && w.responses[p.playerId]?.status !== 'correct' && status !== 'passed'
      ? { ...p, streak: 0 } : p);
  if (!correct) sound.play(status === 'passed' ? 'click' : 'wrong');
  const everyoneDone = Object.values(w.responses).length > 0 &&
    s.players.filter(p => p.online && s.participants.includes(p.playerId))
      .every(p => !!w.responses[p.playerId] && w.responses[p.playerId].status !== 'thinking');
  const duration = everyoneDone && (status === 'correct' || status === 'passed')
    ? (status === 'correct' ? 1350 : 1200)
    : status === 'passed' ? 1200 : 2300;
  return timer({
    ...s, players,
    words: {
      ...w, stage: 'result', letters, closeAt: 0,
      // Keep passed answers hidden until the second pass.
      answer: status === 'passed' ? null : s.wordsSecret!.answer,
    },
  }, duration);
}

function nextWords(s: S): S {
  const w = s.words!;
  if (w.stage !== 'result') return s;
  if (w.kind === 'lingo') {
    if (w.elimination) {
      const e = w.elimination;
      const remaining = s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId));
      if (e.championId || remaining.length <= 1) return finishWords(s);
    }
    return s.index + 1 < s.total ? beginLingo(s, s.index + 1) : finishWords(s);
  }
  if (w.pass === 1) {
    if (w.letterIndex + 1 < WHEEL_LETTERS.length) return beginLetter(s, w.letterIndex + 1, 1);
    const firstPassed = w.letters.findIndex(l => l === 'passed');
    return firstPassed >= 0 ? beginLetter(s, firstPassed, 2) : finishWords(s);
  }
  const nextPassed = w.letters.findIndex((l, i) => i > w.letterIndex && l === 'passed');
  return nextPassed >= 0 ? beginLetter(s, nextPassed, 2) : finishWords(s);
}

function allDone(s: S): boolean {
  const w = s.words;
  if (!w || w.stage !== 'playing') return false;
  const active = s.players.filter(p => p.online && s.participants.includes(p.playerId));
  if (!active.length) return false;
  if (w.kind === 'lingo') return active.every(p => w.lingo[p.playerId]?.status !== 'playing');
  return active.every(p => {
    const r = w.responses[p.playerId];
    return !!r && r.status !== 'thinking';
  });
}

function checkCompletion(s: S, delay: number): S {
  const w = s.words!;
  if (allDone(s)) {
    if (w.closeAt) return s;
    return { ...s, words: { ...w, closeAt: Date.now() + delay } };
  }
  if (w.closeAt) return { ...s, words: { ...w, closeAt: 0 } };
  return s;
}

export function wordsPresenceChanged(s: S): S {
  if (s.phase !== 'party' || !s.words || s.words.stage !== 'playing') return s;
  // Give a refreshing phone time to reconnect before closing the round.
  return checkCompletion(s, 4000);
}

export function wordsMessage(s: S, event: string, payload: any): S {
  const w = s.words;
  const sec = s.wordsSecret;
  if (s.phase !== 'party' || !w || !sec || w.stage !== 'playing' || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.participants.includes(id) || !s.players.some(p => p.playerId === id)) return s;
  if (w.elimination?.eliminatedIds.includes(id)) return s;
  const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 100) : '';
  if (requestId && w.processed.includes(requestId)) return s;
  const now = Date.now();

  // Voice transcripts are checked by the host without revealing the answer.
  // Unrecognized speech never counts as a wrong answer.
  if (event === 'passa_voice') {
    if (w.kind !== 'passaparola' || w.responses[id]?.status !== 'thinking') return s;
    if (s.endsAt && now > s.endsAt) return endLetter(s);
    const transcripts: unknown[] = Array.isArray(payload.transcripts) ? payload.transcripts.slice(0, 3) : [];
    for (const transcript of transcripts) {
      if (typeof transcript !== 'string') continue;
      const match = matchSpokenPassa(transcript.slice(0, 200), { answer: sec.answer, acceptedAnswers: sec.accepted });
      if (match.kind === 'correct') {
        return wordsMessage(s, 'passa_answer', { ...payload, text: match.answer });
      }
      if (match.kind === 'pass') {
        return wordsMessage(s, 'passa_pass', payload);
      }
    }
    return s;
  }
  if (s.endsAt && now > s.endsAt) {
    return w.kind === 'lingo' ? endLingo(s) : endLetter(s);
  }
  const elapsed = Math.max(0, Math.min(s.duration, now - s.startedAt));
  const processed = requestId ? [...w.processed, requestId].slice(-200) : w.processed;

  if (event === 'lingo_guess' && w.kind === 'lingo') {
    const progress = w.lingo[id];
    if (!progress || progress.status !== 'playing' || typeof payload.text !== 'string') return s;
    const text = turkishUpper(payload.text.trim());
    const chars = Array.from(text);
    if (chars.length !== 5 || chars.some(c => !TURKISH_ALPHABET.includes(c)) || chars[0] !== w.first) return s;
    if (payload.attempt !== progress.guesses.length) return s;
    const marks = evaluateLingo(text, sec.answer);
    const guesses = [...progress.guesses, { marks }];
    let updated: LingoProgress = { ...progress, guesses };
    let players = s.players;
    if (text === sec.answer) {
      const score = lingoScore(progress.guesses.length, elapsed, s.duration);
      updated = { ...updated, ...score, status: 'solved', elapsed };
      players = award(players, id, score.points, elapsed);
    } else {
      if (guesses.length >= 5) updated.status = 'exhausted';
    }
    // Leave time for the five tiles and the spoken letters to be revealed.
    return checkCompletion({
      ...s, players,
      words: { ...w, processed, lingo: { ...w.lingo, [id]: updated } },
    }, 2400);
  }

  if ((event === 'passa_answer' || event === 'passa_pass') && w.kind === 'passaparola') {
    const response = w.responses[id];
    if (!response || response.status !== 'thinking') return s;
    let updated: PassaResponse;
    let players = s.players;
    if (event === 'passa_pass') {
      updated = { ...response, status: 'passed', feedback: 'Pas dedin.', feedbackId: uid() };
      sound.play('click');
    } else {
      if (typeof payload.text !== 'string') return s;
      const text = payload.text.trim().slice(0, 80);
      if (!normalize(text)) return s;
      if (normalize(text) === 'pas') {
        updated = { ...response, status: 'passed', feedback: 'Pas dedin.', feedbackId: uid() };
        sound.play('click');
      } else if (matchesPassa(text, { answer: sec.answer, acceptedAnswers: sec.accepted })) {
        const points = passaScore(elapsed, s.duration);
        updated = { ...response, status: 'correct', points, feedback: 'Doğru bildin!', feedbackId: uid() };
        players = award(players, id, points, elapsed);
        sound.play('correct');
      } else {
        updated = {
          ...response, wrong: response.wrong + 1,
          feedback: '“' + text + '” doğru değil. Tekrar dene veya pas de.',
          feedbackId: uid(),
        };
        sound.play('wrong');
      }
    }
    const next = {
      ...s, players,
      words: { ...w, processed, responses: { ...w.responses, [id]: updated } },
    };
    // Show the celebration immediately; the short result screen advances automatically.
    return allDone(next) ? endLetter(next) : checkCompletion(next, 500);
  }
  return s;
}

export function wordsPlayerRemoved(s: S, id: string): S {
  const w = s.words;
  if (s.phase !== 'party' || !w?.elimination) return wordsPresenceChanged(s);
  const e = w.elimination;
  if (!e.contestants.includes(id) || e.eliminatedIds.includes(id)) return wordsPresenceChanged(s);
  const remaining = s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId));
  const participants = s.participants.filter(p => p !== id);
  const lingo = { ...w.lingo };
  delete lingo[id];
  const nextElimination: LingoElimination = {
    ...e,
    eliminatedIds: [...e.eliminatedIds, id],
    eliminationOrder: [...e.eliminationOrder, id],
    championId: remaining.length === 1 ? remaining[0].playerId : e.championId,
  };
  const next: S = {
    ...s, participants,
    words: { ...w, lingo, ...eliminationFields(nextElimination) },
  };
  if (remaining.length <= 1) {
    if (w.stage === 'playing') {
      return timer({
        ...next,
        words: { ...next.words!, stage: 'result', answer: s.wordsSecret?.answer ?? null, closeAt: 0 },
      }, 3000);
    }
    return next;
  }
  return wordsPresenceChanged(next);
}

export function wordsAction(s: S, action: string): S {
  const w = s.words;
  if (s.phase !== 'party' || !w) return s;
  if (action === 'next') return nextWords(s);
  if (w.stage !== 'playing') return s;
  if (action === 'skip') return w.kind === 'lingo' ? endLingo(s) : endLetter(s, true);
  return s;
}

export function wordsTick(s: S, now: number): S {
  const w = s.words;
  if (s.phase !== 'party' || !w) return s;
  if (w.stage === 'result') return s.endsAt && now >= s.endsAt ? nextWords(s) : s;
  if ((w.closeAt && now >= w.closeAt) || (s.endsAt && now >= s.endsAt)) {
    if (w.closeAt && now >= w.closeAt && !allDone(s) && now < s.endsAt) {
      return { ...s, words: { ...w, closeAt: 0 } };
    }
    return w.kind === 'lingo' ? endLingo(s) : endLetter(s);
  }
  return s;
}
