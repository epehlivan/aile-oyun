import { uid } from '../../lib/utils';
import { markUsed, pickUnusedItems } from '../../lib/usedPool';
import { sound } from '../../lib/sound';
import type { GameState, HostState, Player, Settings } from '../types';
import { rankOf, resetPlayer } from '../quiz/engine';
import { normalize } from '../party/common';
import { lingoPoolFor, lingoStageLengths, lingoUsedKey, TURKISH_ALPHABET, turkishUpper } from './lingoWords';
import { chooseStartingLetter, feasibleLetters, recordLetter } from './lingoLetters';
import { loadLingoDictionaries } from './lingoDictionary';
import { matchesPassa, passaClues, WHEEL_LETTERS } from './passaparolaClues';
import { defaultWordSettings, LINGO_STEAL_MS, LINGO_STEAL_POINTS, type LingoSteal, type LingoStealAttempt, type LingoElimination, type LingoProgress, type PassaResponse, type TileMark, type WordPublic, type WordSettings } from './types';
import { matchSpokenPassa } from './speechMatch';
import { isDictionaryWord } from './lingoVoiceParser';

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
  const wantsElimination = s.gameId === 'lingo' && lingoModeFor(s.settings, players.length) === 'elimination';
  const elimination = wantsElimination && players.length >= 2;
  let deck: string[];
  let lingoRounds = 0;
  if (s.gameId === 'lingo') {
    // Words are drawn only when a player's turn begins.
    deck = [];
    lingoRounds = elimination ? players.length - 1 : cfg.lingoCount;
  } else {
    // Each letter draws its own clue when that letter is presented.
    deck = WHEEL_LETTERS.map(() => '');
  }
  const kind = s.gameId === 'lingo' ? 'lingo' : 'passaparola';
  if (kind === 'lingo') void loadLingoDictionaries();
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, index: 0, total: s.gameId === 'lingo' ? lingoRounds : deck.length,
    deck: [], answers: {}, answered: {}, question: null, reveal: null, participants: [],
    party: null, partySecret: null, seen: [],
    words: {
      ...emptyPublic(kind), total: s.gameId === 'lingo' ? lingoRounds : deck.length,
      ...(elimination ? eliminationFields({
        contestants: players.map(p => p.playerId), eliminatedIds: [], eliminationOrder: [],
        lastEliminatedId: null, championId: null, tieBreak: false,
      }) : {}),
      ...(s.gameId === 'lingo' && players.length === 1 ? { soloPractice: true } : {}),
    },
    wordsSecret: { deck, answer: '', accepted: [] },
  };
  return kind === 'lingo' ? beginLingo(base, 0) : beginPassaGame(base);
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

/** Word length for a stage (0-based). Elimination uses the same mapping over players - 1 stages. */
export function lingoLengthForStage(s: { total: number }, stageIndex: number): number {
  const lengths = lingoStageLengths(s.total);
  return lengths[Math.max(0, Math.min(lengths.length - 1, stageIndex))];
}

function levelPool(s: S, length: number) {
  const level = wordSettings(s.settings).lingoLevel;
  const all = lingoPoolFor(length);
  const pool = all.filter(w => level === 'cocuk' ? w.tag === 'cocuk' : level === 'zor' ? w.tag === 'zor' : w.tag !== 'zor');
  return pool.length ? pool : all;
}

function drawLingoWord(s: S, length: number): { s: S; word: string } {
  const sec = s.wordsSecret!;
  const cursor = sec.cursor ?? 0;
  const pool = levelPool(s, length);
  const previous = sec.deck.slice(0, cursor);
  const usedLetters = sec.lingoLetters?.[length] ?? [];
  const choice = chooseStartingLetter(length, feasibleLetters(pool), usedLetters);
  const letterPool = choice.letter ? pool.filter(w => Array.from(w.word)[0] === choice.letter) : pool;
  const word = pickUnusedItems(lingoUsedKey(length), letterPool.length ? letterPool : pool, w => w.word, 1, { exclude: previous }).picked[0].word;
  markUsed(lingoUsedKey(length), [word]);
  recordLetter(length, Array.from(word)[0]);
  const deck = [...previous, word];
  return {
    word,
    s: {
      ...s,
      seen: remember(s.seen, ['lingo-' + word]),
      wordsSecret: {
        ...sec, deck, cursor: cursor + 1,
        lingoLetters: { ...(sec.lingoLetters ?? {}), [length]: choice.cycle },
      },
    },
  };
}

function beginLingoTurn(s: S, index: number): S {
  const w = s.words!;
  const turn = w.turn!;
  let nextIndex = index;
  while (nextIndex < turn.order.length) {
    const id = turn.order[nextIndex];
    if (s.players.some(p => p.playerId === id) && !w.elimination?.eliminatedIds.includes(id)) break;
    nextIndex++;
  }
  if (nextIndex >= turn.order.length) return endLingo(s);
  const length = w.wordLength ?? lingoLengthForStage(s, w.round - 1);
  const drawn = drawLingoWord(s, length);
  const id = turn.order[nextIndex];
  sound.play('go');
  return timer({
    ...drawn.s,
    roundId: uid(),
    wordsSecret: { ...drawn.s.wordsSecret!, answer: drawn.word, accepted: [] },
    words: {
      ...w,
      stage: 'playing',
      answer: null,
      first: Array.from(drawn.word)[0],
      wordLength: length,
      closeAt: 0,
      steal: undefined,
      lingo: { ...w.lingo, [id]: { ...emptyLingo(), ...(w.lingo[id]?.stealPoints ? { points: w.lingo[id].stealPoints, stealPoints: w.lingo[id].stealPoints } : {}) } },
      turn: { ...turn, index: nextIndex, playerId: id, draft: '', draftSeq: 0, reason: null },
    },
  }, wordSettings(s.settings).lingoTime * 1000);
}

function beginLingo(s: S, index: number): S {
  const next = roundBase(s, index);
  return beginLingoTurn({
    ...next,
    words: {
      ...emptyPublic('lingo'), round: index + 1, total: s.total,
      wordLength: lingoLengthForStage(s, index),
      ...(s.words?.elimination ? eliminationFields({ ...s.words.elimination, lastEliminatedId: null, tieBreak: false }) : {}),
      ...(s.words?.soloPractice ? { soloPractice: true } : {}),
      lingo: Object.fromEntries(next.participants.map(id => [id, emptyLingo()])),
      turn: { order: [...next.participants], index: 0, playerId: next.participants[0] ?? '', draft: '', draftSeq: 0, reason: null },
    },
  }, 0);
}

function stealPlayersLeft(s: S, steal: LingoSteal): string[] {
  const w = s.words!;
  return steal.eligible.filter(id =>
    id !== w.turn?.playerId &&
    s.players.some(p => p.playerId === id) &&
    s.participants.includes(id) &&
    !w.elimination?.eliminatedIds.includes(id) &&
    !steal.attempts.some(a => a.playerId === id));
}

function finishLingoSteal(s: S, reason?: 'removed' | 'skipped'): S {
  const w = s.words!;
  const steal = w.steal;
  if (!steal || w.stage !== 'steal') return s;
  return endLingoTurn({
    ...s,
    words: {
      ...w, stage: 'playing',
      steal: { ...steal, phase: 'done', playerId: null, feedback: null, seq: steal.seq + 1 },
    },
  }, reason ?? steal.reason, false);
}

function useLingoSteal(s: S, attempt: LingoStealAttempt): S {
  const w = s.words!;
  const steal = w.steal!;
  const nextSteal: LingoSteal = {
    ...steal, phase: 'open', playerId: null, seq: steal.seq + 1,
    attempts: [...steal.attempts, attempt], feedback: null,
  };
  sound.play('wrong');
  const next: S = { ...s, words: { ...w, steal: nextSteal } };
  const left = stealPlayersLeft(next, nextSteal);
  if (!left.some(id => next.players.some(p => p.playerId === id && p.online))) return finishLingoSteal(next);
  return timer(next, LINGO_STEAL_MS);
}

function tickLingoSteal(s: S, now: number): S {
  const w = s.words!;
  const steal = w.steal;
  if (!steal) return s;
  if (!s.endsAt || now < s.endsAt) return s;
  if (steal.phase === 'answering' && steal.playerId) {
    return useLingoSteal(s, { playerId: steal.playerId, word: '', result: 'timeout' });
  }
  return finishLingoSteal(s);
}

function lingoStealMessage(s: S, event: string, payload: any): S {
  const w = s.words!;
  const steal = w.steal;
  if (w.kind !== 'lingo' || w.stage !== 'steal' || !steal) return s;
  if (event !== 'lingo_steal_buzz' && event !== 'lingo_steal_answer' && event !== 'lingo_steal_pass') return s;
  const id = payload.playerId;
  const now = Date.now();
  if (now >= s.endsAt) return tickLingoSteal(s, now);
  if (!stealPlayersLeft(s, steal).includes(id)) return s;
  if (payload.seq !== steal.seq) return s;
  const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 100) : '';
  const processed = requestId ? [...w.processed, requestId].slice(-200) : w.processed;

  if (event === 'lingo_steal_buzz') {
    if (steal.phase !== 'open' || steal.playerId !== null) return s;
    sound.play('lock');
    return timer({
      ...s,
      words: {
        ...w, processed,
        steal: { ...steal, phase: 'answering', playerId: id, seq: steal.seq + 1, feedback: null },
      },
    }, LINGO_STEAL_MS);
  }

  // Only the player who won this buzzer may answer or pass.
  if (steal.phase !== 'answering' || steal.playerId !== id) return s;
  const recorded: S = { ...s, words: { ...w, processed } };
  if (event === 'lingo_steal_pass') {
    return useLingoSteal(recorded, { playerId: id, word: '', result: 'passed' });
  }
  if (typeof payload.text !== 'string') return s;

  const text = turkishUpper(payload.text.trim());
  const chars = Array.from(text);
  const answer = s.wordsSecret!.answer;
  let error = '';
  const length = Array.from(answer).length;
  if (chars.length !== length || chars.some(c => !TURKISH_ALPHABET.includes(c))) {
    error = 'Cevabın ' + length + ' harfli bir kelime olmalı.';
  } else if (chars[0] !== w.first) {
    error = w.first + ' harfiyle başlayan bir kelime söyle ya da yaz.';
  } else if (text !== answer && !isDictionaryWord(text, length) && !lingoPoolFor(length).some(x => x.word === text)) {
    error = '“' + text + '” kelime listesinde yok. Geçerli bir kelime dene.';
  }
  if (error) {
    return {
      ...recorded,
      words: {
        ...recorded.words!,
        steal: { ...steal, feedback: { playerId: id, text: error + ' Hakkın devam ediyor.' } },
      },
    };
  }
  if (text !== answer) return useLingoSteal(recorded, { playerId: id, word: text, result: 'wrong' });

  const progress = w.lingo[id] ?? emptyLingo();
  const points = LINGO_STEAL_POINTS;
  const players = s.players.map(p => p.playerId === id ? {
    ...p,
    score: p.score + points,
    correctCount: p.correctCount + 1,
    streak: p.streak + 1,
    bestStreak: Math.max(p.bestStreak, p.streak + 1),
  } : p);
  sound.lingoFanfare();
  return finishLingoSteal({
    ...recorded, players,
    words: {
      ...recorded.words!,
      lingo: {
        ...w.lingo,
        [id]: { ...progress, points: progress.points + points, stealPoints: (progress.stealPoints ?? 0) + points },
      },
      steal: {
        ...steal, winnerId: id,
        attempts: [...steal.attempts, { playerId: id, word: text, result: 'correct' }],
      },
    },
  });
}

function endLingoTurn(s: S, reason: 'solved' | 'timeout' | 'exhausted' | 'skipped' | 'removed', allowSteal = true): S {
  const w = s.words!;
  const turn = w.turn!;
  if (w.stage !== 'playing') return s;
  const id = turn.playerId;
  const progress = w.lingo[id];
  if (allowSteal && (reason === 'timeout' || reason === 'exhausted') && !w.soloPractice) {
    const eligible = s.players.filter(p =>
      p.playerId !== id &&
      s.participants.includes(p.playerId) &&
      (!w.elimination || (w.elimination.contestants.includes(p.playerId) && !w.elimination.eliminatedIds.includes(p.playerId)))
    );
    if (eligible.some(p => p.online)) {
      const initial: Record<string, LingoProgress> = { ...w.lingo };
      if (progress) {
        const { answer: _hidden, ...hidden } = progress;
        void _hidden;
        initial[id] = {
          ...hidden, status: 'exhausted',
          elapsed: Math.max(0, Math.min(s.duration, Date.now() - s.startedAt)),
        };
      }
      sound.play('chime');
      return timer({
        ...s,
        players: s.players.map(p => p.playerId === id ? { ...p, streak: 0 } : p),
        words: {
          ...w, stage: 'steal', answer: null, closeAt: 0, lingo: initial,
          turn: { ...turn, draft: '', draftSeq: 0 },
          steal: {
            reason, phase: 'open', seq: 1, eligible: eligible.map(p => p.playerId),
            playerId: null, attempts: [], winnerId: null, feedback: null,
          },
        },
      }, LINGO_STEAL_MS);
    }
  }
  const progressNow = w.lingo[id];
  const lingo = { ...w.lingo };
  if (progressNow) {
    const ownPoints = progressNow.status === 'solved' ? progressNow.points : (progressNow.stealPoints ?? 0);
    lingo[id] = {
      ...progressNow,
      points: ownPoints,
      status: progressNow.status === 'playing' ? 'exhausted' : progressNow.status,
      elapsed: progressNow.status === 'solved' || w.steal ? progressNow.elapsed : Math.max(0, Math.min(s.duration, Date.now() - s.startedAt)),
      answer: s.wordsSecret!.answer,
    };
  }
  const players = s.players.map(p => p.playerId === id && progressNow?.status !== 'solved' ? { ...p, streak: 0 } : p);
  if (!w.steal && (reason === 'timeout' || reason === 'exhausted')) sound.play('wrong');
  return timer({
    ...s, players,
    words: {
      ...w, lingo, stage: 'turn', answer: s.wordsSecret!.answer, closeAt: 0,
      turn: { ...turn, draft: '', reason },
    },
  }, w.steal?.winnerId ? 4000 : 3000);
}

function beginLetter(s: S, index: number, pass: 1 | 2): S {
  const next = roundBase(s, index);
  const deck = [...s.wordsSecret!.deck];
  let clue = passaClues.find(c => c.id === deck[index]);
  if (!clue) {
    const letter = WHEEL_LETTERS[index];
    const selectedSet = wordSettings(s.settings).passaSet;
    const pool = passaClues.filter(c => c.letter === letter);
    clue = pickUnusedItems('passaparola', pool, c => c.id, 1, {
      priority: c => selectedSet === 'mixed' || c.set === selectedSet ? 0 : 1,
    }).picked[0];
    deck[index] = clue.id;
  }
  markUsed('passaparola', [clue.id]);
  sound.play('go');
  return timer({
    ...next,
    wordsSecret: { ...s.wordsSecret!, deck, answer: clue.answer, accepted: clue.acceptedAnswers },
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
  if (w.stage !== 'playing' && w.stage !== 'turn') return s;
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
        return r?.status === 'solved' ? r.elapsed : w.turn ? wordSettings(s.settings).lingoTime * 1000 : s.duration;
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
  if (w.kind === 'lingo' && w.stage === 'turn' && w.turn) {
    return beginLingoTurn(s, w.turn.index + 1);
  }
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
  // A spotlight turn keeps its own timer so a refreshing player can reconnect.
  if (s.words.kind === 'lingo' && s.words.turn) return s;
  // Give a refreshing phone time to reconnect before closing the round.
  return checkCompletion(s, 4000);
}

export function wordsMessage(s: S, event: string, payload: any): S {
  const w = s.words;
  const sec = s.wordsSecret;
  if (s.phase !== 'party' || !w || !sec || (w.stage !== 'playing' && w.stage !== 'steal') || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.participants.includes(id) || !s.players.some(p => p.playerId === id)) return s;
  if (w.elimination?.eliminatedIds.includes(id)) return s;
  const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 100) : '';
  if (requestId && w.processed.includes(requestId)) return s;
  if (w.stage === 'steal') return lingoStealMessage(s, event, payload);
  if (event.startsWith('lingo_steal_')) return s;
  if (w.kind === 'passaparola' && w.passaTurn && ['passa_answer', 'passa_pass', 'passa_voice'].includes(event)) {
    const turn = w.passaTurn;
    if (turn.playerId !== id || turn.handover || w.passaRuns?.[id]?.paused) return s;
    if (typeof payload.turn === 'number' && payload.turn !== turn.number) return s;
  }
  const now = Date.now();

  // Voice transcripts are checked by the host without revealing the answer.
  // Empty or filler-only speech does not count as a wrong answer.
  if (event === 'passa_voice' && w.passaRuns) {
    if (w.kind !== 'passaparola') return s;
    const run = w.passaRuns[id];
    if (!run || run.done) return s;
    if (Date.now() >= run.endsAt) {
      const expired = finishPassaPlayer(s, id, 'timeout');
      return w.passaTurn ? switchPassaTurn(expired, id) : maybeFinishPassa(expired);
    }
    if (payload.final !== true) return s;
    if (typeof payload.seq === 'number' && payload.seq !== run.seq) return s;
    const secret = sec.passaRuns?.[id];
    if (!secret) return s;
    const transcripts: unknown[] = Array.isArray(payload.transcripts) ? payload.transcripts.slice(0, 6) : [];
    const texts = transcripts.filter((t): t is string => typeof t === 'string').map(t => t.slice(0, 200));
    if (!texts.length) return s;
    let sawPass = false;
    for (const transcript of texts) {
      const match = matchSpokenPassa(transcript, { answer: secret.answer, acceptedAnswers: secret.accepted });
      if (match.kind === 'correct') return maybeFinishPassa(applyPassaOutcome(s, id, 'correct', transcript, requestId));
      if (match.kind === 'pass') sawPass = true;
    }
    if (sawPass) return maybeFinishPassa(applyPassaOutcome(s, id, 'pass', texts[0], requestId));
    if (texts.every(t => isPassaNoise(t))) return s;
    return maybeFinishPassa(applyPassaOutcome(s, id, 'wrong', texts[0], requestId));
  }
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
    if (w.kind === 'lingo') return w.turn ? endLingoTurn(s, 'timeout') : endLingo(s);
    return endLetter(s);
  }
  const elapsed = Math.max(0, Math.min(s.duration, now - s.startedAt));
  const processed = requestId ? [...w.processed, requestId].slice(-200) : w.processed;

  if (event === 'lingo_guess' && w.kind === 'lingo') {
    if (w.turn && w.turn.playerId !== id) return s;
    const progress = w.lingo[id];
    if (!progress || progress.status !== 'playing' || typeof payload.text !== 'string') return s;
    const text = turkishUpper(payload.text.trim());
    const chars = Array.from(text);
    if (chars.length !== Array.from(sec.answer).length || chars.some(c => !TURKISH_ALPHABET.includes(c)) || chars[0] !== w.first) return s;
    if (payload.attempt !== progress.guesses.length) return s;
    if (progress.guesses.some(g => g.word === text)) return s;
    const marks = evaluateLingo(text, sec.answer);
    const guesses = [...progress.guesses, { marks, word: text }];
    let updated: LingoProgress = { ...progress, guesses };
    let players = s.players;
    if (text === sec.answer) {
      const score = lingoScore(progress.guesses.length, elapsed, s.duration);
      updated = { ...updated, ...score, points: score.points + (progress.stealPoints ?? 0), status: 'solved', elapsed };
      players = award(players, id, score.points, elapsed);
    } else {
      if (guesses.length >= 5) updated.status = 'exhausted';
    }
    if (w.turn) {
      const next: S = {
        ...s, players,
        words: {
          ...w, processed, lingo: { ...w.lingo, [id]: updated },
          turn: { ...w.turn, draft: '', draftSeq: 0 },
        },
      };
      if (updated.status === 'solved') return endLingoTurn(next, 'solved');
      if (updated.status === 'exhausted') return endLingoTurn(next, 'exhausted');
      return next;
    }
    // Leave time for the five tiles to be revealed.
    return checkCompletion({
      ...s, players,
      words: { ...w, processed, lingo: { ...w.lingo, [id]: updated } },
    }, 2400);
  }

  if ((event === 'passa_answer' || event === 'passa_pass') && w.kind === 'passaparola' && w.passaRuns) {
    const run = w.passaRuns[id];
    if (!run || run.done) return s;
    if (Date.now() >= run.endsAt) {
      const expired = finishPassaPlayer(s, id, 'timeout');
      return w.passaTurn ? switchPassaTurn(expired, id) : maybeFinishPassa(expired);
    }
    if (typeof payload.seq === 'number' && payload.seq !== run.seq) return s;
    if (event === 'passa_pass') return maybeFinishPassa(applyPassaOutcome(s, id, 'pass', '', requestId));
    if (typeof payload.text !== 'string') return s;
    const text = payload.text.trim().slice(0, 80);
    if (!normalize(text)) return s;
    if (normalize(text) === 'pas') return maybeFinishPassa(applyPassaOutcome(s, id, 'pass', text, requestId));
    const secret = sec.passaRuns?.[id];
    if (!secret) return s;
    const ok = matchesPassa(text, { answer: secret.answer, acceptedAnswers: secret.accepted });
    return maybeFinishPassa(applyPassaOutcome(s, id, ok ? 'correct' : 'wrong', text, requestId));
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

export function applyLingoDraft(s: GameState, payload: any): GameState {
  const w = s.words;
  const turn = w?.turn;
  if (s.phase !== 'party' || !w || w.kind !== 'lingo' || w.stage !== 'playing' || !turn || !payload) return s;
  if (payload.roundId !== s.roundId || payload.playerId !== turn.playerId) return s;
  const progress = w.lingo[turn.playerId];
  if (!progress || progress.status !== 'playing' || payload.attempt !== progress.guesses.length) return s;
  if (typeof payload.text !== 'string' || typeof payload.seq !== 'number' || !Number.isFinite(payload.seq)) return s;
  if (payload.seq <= turn.draftSeq) return s;
  const text = turkishUpper(payload.text);
  const chars = Array.from(text);
  if (chars.length > (w.wordLength ?? 5) || chars.some(c => !TURKISH_ALPHABET.includes(c))) return s;
  if (chars.length && chars[0] !== w.first) return s;
  if (text === turn.draft && turn.draftSeq === payload.seq) return s;
  return { ...s, words: { ...w, turn: { ...turn, draft: text, draftSeq: payload.seq } } };
}

export function wordsPlayerRemoved(s: S, id: string): S {
  const w = s.words;
  if (s.phase === 'party' && w?.kind === 'lingo' && w.stage === 'steal' && w.steal) {
    if (w.turn?.playerId === id) {
      const revealed = finishLingoSteal(s, w.steal.winnerId ? undefined : 'removed');
      return wordsPlayerRemoved(revealed, id);
    }
    let current = s;
    if (w.elimination?.contestants.includes(id) && !w.elimination.eliminatedIds.includes(id)) {
      const e = w.elimination;
      const remaining = s.players.filter(p => e.contestants.includes(p.playerId) && !e.eliminatedIds.includes(p.playerId));
      const eliminatedIds = [...e.eliminatedIds, id];
      current = {
        ...s,
        participants: s.participants.filter(p => p !== id),
        words: {
          ...w,
          ...eliminationFields({
            ...e, eliminatedIds, eliminationOrder: [...e.eliminationOrder, id],
            championId: remaining.length === 1 ? remaining[0].playerId : e.championId,
          }),
        },
      };
      if (remaining.length <= 1) return finishLingoSteal(current);
    }
    const cw = current.words!;
    const steal = cw.steal!;
    const updated: LingoSteal = {
      ...steal,
      eligible: steal.eligible.filter(p => p !== id),
      attempts: steal.playerId === id ? [...steal.attempts, { playerId: id, word: '', result: 'removed' }] : steal.attempts,
      phase: steal.playerId === id ? 'open' : steal.phase,
      playerId: steal.playerId === id ? null : steal.playerId,
      seq: steal.playerId === id ? steal.seq + 1 : steal.seq,
    };
    const next: S = { ...current, words: { ...cw, steal: updated } };
    if (!stealPlayersLeft(next, updated).length) return finishLingoSteal(next);
    return steal.playerId === id ? timer(next, LINGO_STEAL_MS) : next;
  }
  if (s.phase === 'party' && w?.kind === 'passaparola' && w.passaTurn && w.passaRuns?.[id]) {
    const next = maybeFinishPassa(finishPassaPlayer(s, id, 'done'));
    if (next.phase === 'party' && next.words?.passaTurn?.playerId === id) return switchPassaTurn(next, id);
    return next;
  }
  if (s.phase === 'party' && w?.kind === 'lingo' && w.turn && !w.elimination) {
    if (w.turn.playerId !== id || w.stage === 'result') return s;
    if (w.stage === 'playing') return endLingoTurn(s, 'removed');
    return s;
  }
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
    if (w.stage === 'playing' || w.stage === 'turn') {
      return timer({
        ...next,
        words: { ...next.words!, stage: 'result', answer: s.wordsSecret?.answer ?? null, closeAt: 0 },
      }, 3000);
    }
    return next;
  }
  if (w.turn && w.turn.playerId === id && w.stage === 'playing') return endLingoTurn(next, 'removed');
  return wordsPresenceChanged(next);
}

export function wordsAction(s: S, action: string): S {
  const w = s.words;
  if (s.phase !== 'party' || !w) return s;
  if (action === 'next') return nextWords(s);
  if (w.kind === 'lingo' && w.stage === 'steal' && action === 'skip') return finishLingoSteal(s);
  if (w.stage !== 'playing') return s;
  if (action === 'skip') {
    if (w.kind === 'lingo') return w.turn ? endLingoTurn(s, 'skipped') : endLingo(s);
    if (w.passaRuns && w.passaTurn) {
      const turn = w.passaTurn;
      if (turn.handover) return s;
      const run = w.passaRuns[turn.playerId];
      if (run && !run.done && Date.now() >= run.endsAt) return switchPassaTurn(finishPassaPlayer(s, turn.playerId, 'timeout'), turn.playerId);
      return maybeFinishPassa(applyPassaOutcome(s, turn.playerId, 'pass', '', ''));
    }
    if (w.passaRuns) {
      let next = s;
      for (const id of s.participants) {
        const run = next.words?.passaRuns?.[id];
        if (run && !run.done) next = applyPassaOutcome(next, id, 'pass', '', '');
      }
      return maybeFinishPassa(next);
    }
    return endLetter(s, true);
  }
  return s;
}

export function wordsTick(s: S, now: number): S {
  const w = s.words;
  if (s.phase !== 'party' || !w) return s;
  if (w.kind === 'passaparola' && w.passaRuns) return tickPassa(s, now);
  if (w.kind === 'lingo') {
    // Move a game saved by the previous simultaneous version into the spotlight flow.
    if (!w.turn && w.stage === 'playing') {
      const order = s.participants.filter(id => w.lingo[id]?.status === 'playing');
      const migrated: S = {
        ...s,
        words: { ...w, turn: { order, index: 0, playerId: order[0] ?? '', draft: '', draftSeq: 0, reason: null } },
      };
      return beginLingoTurn(migrated, 0);
    }
    if (w.turn) {
      if (w.stage === 'steal') return tickLingoSteal(s, now);
      if (!s.endsAt || now < s.endsAt) return s;
      if (w.stage === 'playing') return endLingoTurn(s, 'timeout');
      return nextWords(s);
    }
  }
  if (w.stage === 'result') return s.endsAt && now >= s.endsAt ? nextWords(s) : s;
  if ((w.closeAt && now >= w.closeAt) || (s.endsAt && now >= s.endsAt)) {
    if (w.closeAt && now >= w.closeAt && !allDone(s) && now < s.endsAt) {
      return { ...s, words: { ...w, closeAt: 0 } };
    }
    return w.kind === 'lingo' ? endLingo(s) : endLetter(s);
  }
  return s;
}

// ---- Harf Çemberi: each player has their own wheel and a shared-length total clock. ----

export function passaDurationMs(s: { settings: Settings }): number {
  const t = wordSettings(s.settings).passaTime;
  const seconds = t === 90 || t === 180 ? t : 120;
  return seconds * 1000;
}

function emptyRun(now: number, duration: number): import('./types').PassaRun {
  return {
    letters: WHEEL_LETTERS.map(() => 'pending'),
    letterIndex: 0,
    pass: 1,
    clue: '',
    first: WHEEL_LETTERS[0],
    done: false,
    startedAt: now,
    endsAt: now + duration,
    remainingMs: duration,
    correct: 0,
    seq: 0,
    feedback: '',
    feedbackKind: '',
    feedbackId: '',
    shownAnswer: null,
  };
}

function drawPassaClue(s: S, deck: string[], index: number): { clue: typeof passaClues[number]; deck: string[] } {
  const nextDeck = [...deck];
  let clue = passaClues.find(c => c.id === nextDeck[index]);
  if (!clue) {
    const letter = WHEEL_LETTERS[index];
    const selectedSet = wordSettings(s.settings).passaSet;
    const pool = passaClues.filter(c => c.letter === letter);
    clue = pickUnusedItems('passaparola', pool, c => c.id, 1, {
      priority: c => selectedSet === 'mixed' || c.set === selectedSet ? 0 : 1,
    }).picked[0];
    nextDeck[index] = clue.id;
  }
  markUsed('passaparola', [clue.id]);
  return { clue, deck: nextDeck };
}

function presentPassa(s: S, id: string, index: number, pass: 1 | 2): S {
  const w = s.words!;
  const runs = { ...(w.passaRuns ?? {}) };
  const run = runs[id];
  const secrets = { ...(s.wordsSecret?.passaRuns ?? {}) };
  const secret = secrets[id] ?? { deck: WHEEL_LETTERS.map(() => ''), answer: '', accepted: [] };
  const drawn = drawPassaClue(s, secret.deck, index);
  secrets[id] = { deck: drawn.deck, answer: drawn.clue.answer, accepted: drawn.clue.acceptedAnswers };
  runs[id] = {
    ...run,
    letterIndex: index,
    pass,
    clue: drawn.clue.clue,
    first: drawn.clue.letter,
    seq: run.seq + 1,
  };
  return {
    ...s,
    wordsSecret: { ...s.wordsSecret!, passaRuns: secrets },
    words: { ...w, passaRuns: runs },
  };
}

function beginPassaGame(s: S): S {
  const base = roundBase(s, 0);
  const now = Date.now();
  const duration = passaDurationMs(base);
  const runs: Record<string, import('./types').PassaRun> = {};
  const secrets: Record<string, { deck: string[]; answer: string; accepted: string[] }> = {};
  for (const id of base.participants) {
    runs[id] = emptyRun(now, duration);
    secrets[id] = { deck: WHEEL_LETTERS.map(() => ''), answer: '', accepted: [] };
  }
  let next: S = {
    ...base,
    startedAt: now,
    endsAt: 0,
    duration,
    wordsSecret: { deck: [], answer: '', accepted: [], passaRuns: secrets },
    words: {
      ...emptyPublic('passaparola'),
      total: WHEEL_LETTERS.length,
      passaRuns: runs,
      responses: {},
    },
  };
  for (const id of base.participants) next = presentPassa(next, id, 0, 1);
  if (base.participants.length > 1) {
    const pausedRuns = Object.fromEntries(Object.entries(next.words!.passaRuns!).map(([id, run]) =>
      [id, { ...run, paused: true, remainingMs: duration, totalMs: duration }]));
    next = {
      ...next,
      words: {
        ...next.words!, passaRuns: pausedRuns,
        passaTurn: {
          order: [...base.participants], playerId: base.participants[0], number: 1,
          handover: true, readyAt: Date.now() + PASSA_HANDOVER_MS,
        },
      },
    };
  }
  sound.play('go');
  return next;
}

function nextPassaIndex(run: import('./types').PassaRun): { index: number; pass: 1 | 2 } | null {
  if (run.pass === 1) {
    if (run.letterIndex + 1 < WHEEL_LETTERS.length) return { index: run.letterIndex + 1, pass: 1 };
    const firstPassed = run.letters.findIndex(l => l === 'passed');
    return firstPassed >= 0 ? { index: firstPassed, pass: 2 } : null;
  }
  const nextPassed = run.letters.findIndex((l, i) => i > run.letterIndex && l === 'passed');
  return nextPassed >= 0 ? { index: nextPassed, pass: 2 } : null;
}

function finishPassaPlayer(s: S, id: string, reason: 'done' | 'timeout'): S {
  const w = s.words!;
  const runs = { ...(w.passaRuns ?? {}) };
  const run = runs[id];
  if (!run || run.done) return s;
  const now = Date.now();
  const remainingMs = reason === 'timeout' ? 0 : run.paused ? run.remainingMs : Math.max(0, run.endsAt - now);
  const letters = run.letters.map(l => l === 'pending' || l === 'passed' ? 'missed' : l) as typeof run.letters;
  // Passed letters that never came back are simply unfinished; leave them yellow if time remains and wheel completed? 
  // If the wheel is complete, passed letters were already resolved on pass 2.
  const kept = reason === 'done' ? run.letters : letters;
  runs[id] = {
    ...run,
    letters: kept,
    done: true,
    remainingMs,
    feedbackKind: reason === 'timeout' ? 'done' : run.feedbackKind,
    feedback: reason === 'timeout' ? 'Süre doldu!' : run.feedback,
    feedbackId: reason === 'timeout' ? uid() : run.feedbackId,
  };
  const durationSec = Math.max(1, Math.round((run.endsAt - run.startedAt) / 1000));
  const bonus = Math.round((remainingMs / 1000) * 99 / durationSec);
  const players = bonus > 0
    ? s.players.map(p => p.playerId === id ? { ...p, score: p.score + bonus } : p)
    : s.players;
  return { ...s, players, words: { ...w, passaRuns: runs } };
}

const PASSA_HANDOVER_MS = 1800;

function eligiblePassa(s: S, id: string): boolean {
  const run = s.words?.passaRuns?.[id];
  return !!run && !run.done && s.participants.includes(id) && s.players.some(p => p.playerId === id);
}

function resumePassa(run: import('./types').PassaRun, now: number): import('./types').PassaRun {
  const total = run.totalMs ?? (run.endsAt - run.startedAt);
  const endsAt = now + run.remainingMs;
  return { ...run, paused: false, endsAt, startedAt: endsAt - total, totalMs: total };
}

function recordPassaLatest(s: S, id: string): S {
  const w = s.words!;
  const turn = w.passaTurn;
  const run = w.passaRuns?.[id];
  if (!turn || !run) return s;
  return {
    ...s,
    words: {
      ...w,
      passaTurn: {
        ...turn,
        latest: {
          playerId: id,
          name: s.players.find(p => p.playerId === id)?.name ?? 'Oyuncu',
          feedback: run.feedback,
          feedbackKind: run.feedbackKind,
        },
      },
    },
  };
}

function switchPassaTurn(s: S, from: string): S {
  s = maybeFinishPassa(s);
  if (s.phase !== 'party') return s;
  s = recordPassaLatest(s, from);
  const w = s.words!;
  const turn = w.passaTurn!;
  const now = Date.now();
  const runs = { ...w.passaRuns! };
  const index = turn.order.indexOf(from);
  let chosen = '';
  for (let step = 1; step <= turn.order.length; step++) {
    const id = turn.order[(index + step) % turn.order.length];
    if (eligiblePassa(s, id)) { chosen = id; break; }
  }
  if (!chosen) return finishWords(s);
  if (chosen === from) {
    // The last remaining player continues without an unnecessary handover.
    if (runs[chosen].paused) runs[chosen] = resumePassa(runs[chosen], now);
    return { ...s, words: { ...w, passaRuns: runs, passaTurn: { ...turn, handover: false, readyAt: 0 } } };
  }
  const current = runs[from];
  if (current && !current.done && !current.paused) {
    runs[from] = { ...current, paused: true, remainingMs: Math.max(0, current.endsAt - now) };
  }
  const previous = runs[from];
  runs[chosen] = { ...runs[chosen], paused: true };
  return {
    ...s,
    words: {
      ...w, passaRuns: runs,
      passaTurn: {
        order: turn.order, playerId: chosen, number: turn.number + 1,
        handover: true, readyAt: now + PASSA_HANDOVER_MS,
        latest: turn.latest,
        previous: previous ? {
          playerId: from,
          name: s.players.find(p => p.playerId === from)?.name ?? 'Oyuncu',
          feedback: previous.feedback,
          feedbackKind: previous.feedbackKind,
        } : undefined,
      },
    },
  };
}

function maybeFinishPassa(s: S): S {
  const runs = s.words?.passaRuns ?? {};
  const ids = s.participants.filter(id => runs[id]);
  if (!ids.length) return s;
  if (ids.every(id => runs[id].done)) return finishWords(s);
  return s;
}

function advancePassa(s: S, id: string, kind: 'correct' | 'wrong' | 'pass'): S {
  const run = s.words?.passaRuns?.[id];
  if (!run || run.done) return s;
  const next = nextPassaIndex(run);
  const turn = s.words!.passaTurn;
  if (!next) {
    const finished = finishPassaPlayer(s, id, 'done');
    return turn ? switchPassaTurn(finished, id) : maybeFinishPassa(finished);
  }
  const presented = recordPassaLatest(presentPassa(s, id, next.index, next.pass), id);
  if (turn && kind !== 'correct') return switchPassaTurn(presented, id);
  return presented;
}

function tickPassa(s: S, now: number): S {
  const w = s.words;
  if (!w || w.kind !== 'passaparola' || s.phase !== 'party') return s;
  if (w.passaTurn) {
    const turn = w.passaTurn;
    const id = turn.playerId;
    if (!eligiblePassa(s, id)) return switchPassaTurn(s, id);
    const run = w.passaRuns![id];
    if (turn.handover) {
      if (now < turn.readyAt) return s;
      return {
        ...s,
        words: {
          ...w,
          passaRuns: { ...w.passaRuns!, [id]: resumePassa(run, now) },
          passaTurn: { ...turn, handover: false, readyAt: 0 },
        },
      };
    }
    if (now >= run.endsAt) return switchPassaTurn(finishPassaPlayer(s, id, 'timeout'), id);
    return s;
  }
  let next = s;
  for (const id of s.participants) {
    const run = next.words?.passaRuns?.[id];
    if (run && !run.done && now >= run.endsAt) next = finishPassaPlayer(next, id, 'timeout');
  }
  return maybeFinishPassa(next);
}

const passaFillers = new Set([
  'ee', 'eee', 'eeee', 'ii', 'iii', 'iii', 'hmm', 'hm', 'himm', 'sey', 'yani', 'iste', 'hı', 'hi', 'mmm', 'mm', 'eh', 'ah', 'of', 'ya',
]);

export function isPassaNoise(text: string): boolean {
  const n = normalize(text);
  if (!n) return true;
  const tokens = n.split(' ').filter(Boolean);
  if (!tokens.length) return true;
  if (tokens.every(t => passaFillers.has(t) || /^(e+|i+|h+m*|m+)$/.test(t))) return true;
  if (n.replace(/ /g, '').length < 2) return true;
  return false;
}

function applyPassaOutcome(s: S, id: string, kind: 'correct' | 'wrong' | 'pass', _heard: string, requestId: string): S {
  const w = s.words!;
  const run = w.passaRuns?.[id];
  if (!run || run.done) return s;
  const secret = s.wordsSecret?.passaRuns?.[id];
  const answer = secret?.answer ?? '';
  const letters = [...run.letters];
  let players = s.players;
  let feedback = '';
  let feedbackKind: import('./types').PassaRun['feedbackKind'] = '';
  let shownAnswer: string | null = null;
  let correct = run.correct;
  if (kind === 'pass') {
    letters[run.letterIndex] = run.pass === 1 ? 'passed' : 'missed';
    feedback = run.pass === 1 ? 'Pas! Bu harf sonra tekrar gelecek.' : 'Pas geçildi.';
    feedbackKind = 'pass';
    sound.play('click');
  } else if (kind === 'correct') {
    letters[run.letterIndex] = 'correct';
    correct += 1;
    feedback = 'Doğru!';
    feedbackKind = 'correct';
    shownAnswer = answer;
    players = award(players, id, 100, Math.max(0, Date.now() - run.startedAt));
    sound.play('correct');
  } else {
    letters[run.letterIndex] = 'missed';
    feedback = 'Yanlış! Doğru cevap: ' + answer;
    feedbackKind = 'wrong';
    shownAnswer = answer;
    players = players.map(p => p.playerId === id ? { ...p, streak: 0 } : p);
    sound.play('wrong');
  }
  const processed = requestId ? [...w.processed, requestId].slice(-200) : w.processed;
  let next: S = {
    ...s,
    players,
    words: {
      ...w,
      processed,
      passaRuns: {
        ...w.passaRuns,
        [id]: { ...run, letters, correct, feedback, feedbackKind, feedbackId: uid(), shownAnswer },
      },
    },
  };
  return advancePassa(next, id, kind);
}
