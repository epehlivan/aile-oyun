import { shuffle, uid } from '../../lib/utils';
import { sound } from '../../lib/sound';
import type { HostState, Player } from '../types';
import { rankOf, resetPlayer, scoreAnswer } from '../quiz/engine';
import { drawWords, emojiPuzzles, spyWords } from './content';
import {
  applySegment, categoryLabel, checkGuess, hintIndices, makeMask, normalize,
  partySettings, pickItems, validSegment,
} from './common';
import type { PartyPublic, PartySecret, PartyStage } from './types';

type S = HostState;

function online(s: S, id: string) {
  return !!s.players.find(p => p.playerId === id)?.online;
}

function timer(s: S, ms: number): S {
  const now = Date.now();
  return { ...s, startedAt: now, endsAt: ms ? now + ms : 0, duration: ms };
}

function stage(s: S, next: PartyStage, ms = 0): S {
  return timer({ ...s, phase: 'party', party: { ...s.party!, stage: next } }, ms);
}

function emptyPublic(kind: PartyPublic['kind']): PartyPublic {
  return {
    kind, stage: 'prepare', round: 1, totalRounds: 1, turn: 1, totalTurns: 1,
    drawerId: null, category: '', emojis: '', mask: [], hint: null, answer: null,
    strokes: [], drawVersion: 0, feed: [], solved: {}, gains: {}, feedback: {},
    cards: {}, ready: [], order: [], clueIndex: 0, clues: [], spyCount: 1,
    voted: [], spyResult: null, finalDone: [],
  };
}

function emptySecret(): PartySecret {
  return {
    word: '', aliases: [], choices: [], hint: '', hintOrder: [], hintLevel: 0,
    order: [], spies: [], votes: {}, finalOptions: [], finalGuesses: {}, categoryId: '',
  };
}

function remember(s: S, ids: string[], poolSize: number): string[] {
  const next = [...s.seen.filter(id => !ids.includes(id)), ...ids];
  return next.slice(-Math.max(poolSize, 200));
}

export function startParty(s: S): S {
  const players = s.players.filter(p => p.online).map(resetPlayer);
  if (!players.length) return s;
  const cfg = partySettings(s.settings);
  const kind = s.gameId === 'agent' ? 'spy' : s.gameId === 'draw' ? 'draw' : 'emoji';
  const order = shuffle(players.map(p => p.playerId));
  const total = kind === 'draw' ? order.length * cfg.drawRounds : kind === 'emoji' ? cfg.emojiCount : 1;
  const secret = { ...emptySecret(), order };
  const base: S = {
    ...s, players, gameNumber: s.gameNumber + 1, index: 0, total,
    deck: [], answers: {}, answered: {}, question: null, reveal: null,
    party: emptyPublic(kind), partySecret: secret,
  };
  if (kind === 'emoji') {
    const pool = emojiPuzzles.filter(p => cfg.emojiCategory === 'mixed' || p.category === cfg.emojiCategory);
    const seen = new Set(s.seen);
    const fresh = pool.filter(p => !seen.has(p.id));
    let selected = shuffle(fresh).slice(0, cfg.emojiCount);
    if (selected.length < cfg.emojiCount) {
      selected = [...selected, ...shuffle(pool.filter(p => seen.has(p.id))).slice(0, cfg.emojiCount - selected.length)];
    }
    secret.order = selected.map(p => p.id);
    base.partySecret = secret;
  }
  return beginPartyRound(base, 0);
}

export function beginPartyRound(s: S, index: number): S {
  const cfg = partySettings(s.settings);
  const prev = s.party!;
  const oldSecret = s.partySecret!;
  const p = emptyPublic(prev.kind);
  const sec = { ...emptySecret(), order: oldSecret.order };
  let participants = s.players.filter(x => x.online).map(x => x.playerId);

  let next: S = {
    ...s, index, roundId: uid(), participants,
    previousRanks: Object.fromEntries(s.players.map(x => [x.playerId, rankOf(s.players, x.playerId)])),
    party: p, partySecret: sec, phase: 'party',
  };

  if (p.kind === 'draw') {
    const order = sec.order;
    const drawerId = order[index % order.length];
    p.drawerId = drawerId;
    p.round = Math.floor(index / order.length) + 1;
    p.totalRounds = cfg.drawRounds;
    p.turn = index + 1;
    p.totalTurns = order.length * cfg.drawRounds;

    // Skip a drawer who has left, unless everyone is offline.
    if (!online(next, drawerId)) {
      if (index + 1 < p.totalTurns) return beginPartyRound(next, index + 1);
      return finishParty(next);
    }

    const pool = drawWords;
    const seen = new Set(s.seen);
    let candidates = pool;
    if (s.settings.level === 'kids') candidates = pool.filter(w => w.difficulty === 'easy');
    if (s.settings.level === 'hard') candidates = pool.filter(w => w.difficulty === 'hard' || w.difficulty === 'medium');
    let fresh = candidates.filter(w => !seen.has(w.id));
    if (fresh.length < 3) {
      fresh = candidates;
      next = { ...next, seen: next.seen.filter(id => !id.startsWith('draw-')) };
    }
    const choices = pickItems(fresh, 3, [], s.settings.level === 'hard' ? 'hard' : 'family');
    // Offer a varied set in hard mode by preferring hard words, while keeping three choices.
    sec.choices = choices.map(w => ({ word: w.word, category: w.category, aliases: w.aliases }));
    p.cards = { [drawerId]: { choices: sec.choices.map(c => c.word) } };
    sound.play('click');
    return stage(next, 'choose', 12000);
  }

  if (p.kind === 'emoji') {
    const puzzle = emojiPuzzles.find(x => x.id === sec.order[index]) ?? emojiPuzzles[0];
    sec.word = puzzle.answer;
    sec.aliases = puzzle.acceptedAnswers;
    sec.hint = puzzle.hint;
    sec.hintOrder = hintIndices(puzzle.answer);
    sec.categoryId = puzzle.category;
    p.category = categoryLabel('emoji', puzzle.category);
    p.emojis = puzzle.emojis;
    p.mask = makeMask(puzzle.answer);
    p.round = index + 1;
    p.totalRounds = cfg.emojiCount;
    p.turn = index + 1;
    p.totalTurns = cfg.emojiCount;
    next = { ...next, seen: remember(next, [puzzle.id], emojiPuzzles.length) };
    return stage(next, 'prepare', 3000);
  }

  // Spy game: include players who joined later at the beginning of a new round.
  if (!participants.length) participants = s.players.map(x => x.playerId);
  const pool = spyWords.filter(w => cfg.spyCategory === 'mixed' || w.category === cfg.spyCategory);
  let fresh = pool.filter(w => !s.seen.includes(w.id));
  if (!fresh.length) fresh = pool;
  const chosen = shuffle(fresh)[0];
  const count = Math.min(cfg.spyCount, participants.length >= 6 ? 2 : 1, Math.max(1, participants.length - 1));

  // Give players who have not recently been spies a slightly better chance.
  const previousSpies = oldSecret.spies;
  const spyPool = shuffle(participants).sort((a, b) => Number(previousSpies.includes(a)) - Number(previousSpies.includes(b)));
  sec.spies = spyPool.slice(0, count);
  sec.word = chosen.word;
  sec.categoryId = chosen.category;
  sec.order = oldSecret.order;
  const distractors = shuffle(spyWords.filter(w => w.category === chosen.category && w.word !== chosen.word)).slice(0, 3).map(w => w.word);
  sec.finalOptions = shuffle([chosen.word, ...distractors]);

  p.round = index + 1;
  p.totalRounds = 0;
  p.turn = index + 1;
  p.totalTurns = 0;
  p.category = categoryLabel('spy', chosen.category);
  p.spyCount = count;
  p.order = shuffle(participants);
  for (const id of participants) {
    const isSpy = sec.spies.includes(id);
    p.cards[id] = isSpy ? { spy: true, category: p.category } : { spy: false, category: p.category, word: chosen.word };
  }
  next = {
    ...next, participants,
    seen: remember(next, [chosen.id], spyWords.length),
  };
  sound.play('go');
  return stage(next, 'roles');
}

export function finishParty(s: S): S {
  sound.play('victory');
  return timer({ ...s, phase: 'final' }, 0);
}

function chooseWord(s: S, choice: number): S {
  const sec = s.partySecret!;
  const p = s.party!;
  const selected = sec.choices[choice] ?? sec.choices[0];
  if (!selected) return s;
  const cfg = partySettings(s.settings);
  const word = drawWords.find(w => w.word === selected.word);
  const nextSec: PartySecret = {
    ...sec, word: selected.word, aliases: selected.aliases,
    hintOrder: hintIndices(selected.word), hintLevel: 0,
  };
  const participants = s.players.filter(x => x.online).map(x => x.playerId);
  sound.play('go');
  return stage({
    ...s, participants,
    seen: word ? remember(s, [word.id], drawWords.length) : s.seen,
    partySecret: nextSec,
    party: {
      ...p, category: selected.category, mask: makeMask(selected.word),
      cards: { [p.drawerId!]: { word: selected.word, category: selected.category } },
    },
  }, 'drawing', cfg.drawTime * 1000);
}

function applyGains(players: Player[], gains: Record<string, number>): Player[] {
  return players.map(p => gains[p.playerId] ? { ...p, score: p.score + gains[p.playerId] } : p);
}

export function endGuessRound(s: S): S {
  const p = s.party!;
  const sec = s.partySecret!;
  if (p.stage !== 'drawing' && p.stage !== 'puzzle') return s;
  const gains = { ...p.gains };
  let players = s.players;

  if (p.kind === 'draw' && p.drawerId) {
    const guessed = Object.keys(p.solved).length;
    const drawerPoints = guessed * 300;
    if (drawerPoints) {
      gains[p.drawerId] = drawerPoints;
      players = applyGains(players, { [p.drawerId]: drawerPoints });
      players = players.map(x => x.playerId === p.drawerId
        ? { ...x, correctCount: x.correctCount + 1 }
        : x);
    }
  }

  players = players.map(x => {
    if (!s.participants.includes(x.playerId) || x.playerId === p.drawerId) return x;
    return p.solved[x.playerId] ? x : { ...x, streak: 0 };
  });

  sound.play(Object.keys(p.solved).length ? 'correct' : 'wrong');
  return stage({
    ...s, players,
    party: { ...p, hint: sec.hint || p.hint, answer: sec.word, mask: makeMask(sec.word, [...sec.word].map((_, i) => i)), gains },
  }, 'result', p.kind === 'draw' ? 12000 : 8000);
}

function checkGuessCompletion(s: S): S {
  const p = s.party;
  if (!p || (p.stage !== 'drawing' && p.stage !== 'puzzle')) return s;
  const guessers = s.players.filter(x => x.online && s.participants.includes(x.playerId) && x.playerId !== p.drawerId);
  if (guessers.length && guessers.every(x => p.solved[x.playerId])) return endGuessRound(s);
  return s;
}

function handleGuess(s: S, id: string, raw: unknown): S {
  const p = s.party!;
  const sec = s.partySecret!;
  if (p.stage !== 'drawing' && p.stage !== 'puzzle') return s;
  if (id === p.drawerId || !s.participants.includes(id) || p.solved[id]) return s;
  if (typeof raw !== 'string') return s;
  const text = raw.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!text) return s;
  if (s.endsAt && Date.now() > s.endsAt + 300) return endGuessRound(s);

  const result = checkGuess(text, sec.word, sec.aliases);
  const now = Date.now();
  if (result === 'correct') {
    const elapsed = Math.max(0, Math.min(s.duration, now - s.startedAt));
    const player = s.players.find(x => x.playerId === id)!;
    let base: number;
    let bonus = 0;
    let streak = player.streak + 1;
    if (p.kind === 'emoji') {
      const scored = scoreAnswer(true, elapsed, s.duration, player.streak);
      base = scored.base; bonus = scored.bonus; streak = scored.streak;
    } else {
      base = Math.round(1000 - 500 * (elapsed / s.duration));
    }
    const points = base + bonus;
    sound.play('correct');
    const next: S = {
      ...s,
      players: s.players.map(x => x.playerId === id ? {
        ...x, score: x.score + points, streak,
        bestStreak: Math.max(x.bestStreak, streak),
        correctCount: x.correctCount + 1,
        correctTime: x.correctTime + elapsed,
        fastest: x.fastest === null ? elapsed : Math.min(x.fastest, elapsed),
      } : x),
      party: {
        ...p,
        solved: { ...p.solved, [id]: { points, base, bonus, elapsed } },
        gains: { ...p.gains, [id]: points },
        feed: [...p.feed.slice(-11), { id: uid(), playerId: id, text: '', correct: true, at: now }],
        feedback: { ...p.feedback, [id]: { id: uid(), text: 'Doğru bildin!', kind: 'correct' } },
      },
    };
    return checkGuessCompletion(next);
  }

  sound.play('lock');
  // Never forward a correct answer; wrong guesses are safe to display.
  return {
    ...s,
    party: {
      ...p,
      feed: [...p.feed.slice(-11), { id: uid(), playerId: id, text, correct: false, at: now }],
      feedback: {
        ...p.feedback,
        [id]: { id: uid(), text: result === 'close' ? 'Çok yaklaştın! 🔥' : '“' + text + '” olmadı, tekrar dene!', kind: result === 'close' ? 'close' : 'wrong' },
      },
    },
  };
}

function beginClues(s: S): S {
  if (s.party?.stage !== 'roles') return s;
  sound.play('go');
  let next = stage({ ...s, party: { ...s.party, clueIndex: 0 } }, 'clues');
  next = skipOfflineClues(next);
  return next;
}

function skipOfflineClues(s: S): S {
  const p = s.party!;
  const total = p.order.length * partySettings(s.settings).clueRounds;
  let i = p.clueIndex;
  while (i < total && !online(s, p.order[i % p.order.length])) i++;
  if (i >= total) return beginVoting(s);
  return i === p.clueIndex ? s : { ...s, party: { ...p, clueIndex: i } };
}

function nextClue(s: S, text = ''): S {
  const p = s.party!;
  if (p.stage !== 'clues') return s;
  const id = p.order[p.clueIndex % p.order.length];
  const clue = { playerId: id, text, round: Math.floor(p.clueIndex / p.order.length) + 1 };
  sound.play('click');
  return skipOfflineClues({ ...s, party: { ...p, clues: [...p.clues, clue], clueIndex: p.clueIndex + 1 } });
}

function beginVoting(s: S): S {
  sound.play('go');
  return stage({ ...s, party: { ...s.party!, voted: [] } }, 'voting', 60000);
}

function resolveVotes(s: S): S {
  const p = s.party!;
  const sec = s.partySecret!;
  if (p.stage !== 'voting') return s;
  const counts: Record<string, number> = {};
  for (const target of Object.values(sec.votes)) counts[target] = (counts[target] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  const accused = max > 0 ? Object.keys(counts).filter(id => counts[id] === max) : [];

  // With two spies, the top two vote recipients are accused.
  let selected = accused;
  if (sec.spies.length > 1) {
    const ranking = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    if (ranking.length > 2) {
      const cutoff = counts[ranking[1]];
      selected = ranking.filter(id => counts[id] >= cutoff);
    } else {
      selected = ranking;
    }
  }
  // A tie between a spy and an innocent player lets the spy escape.
  const caught = selected.length > 0 && selected.every(id => sec.spies.includes(id))
    ? selected.filter(id => sec.spies.includes(id))
    : sec.spies.length > 1
      ? selected.filter(id => sec.spies.includes(id) && selected.filter(x => counts[x] === counts[id]).every(x => sec.spies.includes(x)))
      : [];

  const gains: Record<string, number> = {};
  for (const [voter, target] of Object.entries(sec.votes)) {
    if (sec.spies.includes(target) && !sec.spies.includes(voter)) gains[voter] = (gains[voter] ?? 0) + 500;
  }
  for (const spy of sec.spies) {
    if (!caught.includes(spy)) gains[spy] = (gains[spy] ?? 0) + 1000;
  }

  const cards = { ...p.cards };
  for (const spy of caught) {
    cards[spy] = { ...cards[spy], finalOptions: sec.finalOptions };
  }
  sound.play('wrong');
  const next: S = {
    ...s,
    players: applyGains(s.players, gains),
    party: {
      ...p, gains, cards,
      spyResult: {
        spies: sec.spies, accused: selected, caught, word: '',
        votes: { ...sec.votes }, finalGuesses: {}, outcome: '',
      },
    },
  };
  return stage(next, 'spyReveal', 4500);
}

function afterSpyReveal(s: S): S {
  const p = s.party!;
  const caught = p.spyResult?.caught ?? [];
  if (caught.length) {
    sound.play('tick');
    return stage(s, 'lastChance', 25000);
  }
  return finishSpy(s);
}

function finishSpy(s: S): S {
  const p = s.party!;
  const sec = s.partySecret!;
  const r = p.spyResult!;
  const gains = { ...p.gains };
  const bonus: Record<string, number> = {};
  let stolen = false;
  for (const spy of r.caught) {
    if (sec.finalGuesses[spy] === sec.word) {
      bonus[spy] = 600;
      gains[spy] = (gains[spy] ?? 0) + 600;
      stolen = true;
    }
  }
  const escaped = r.spies.filter(id => !r.caught.includes(id));
  let outcome: string;
  if (!escaped.length && !stolen) outcome = 'Dedektifler ajanı yakaladı! 🕵️';
  else if (!escaped.length && stolen) outcome = 'Ajan yakalandı ama kelimeyi bilerek puan çaldı! 😱';
  else if (escaped.length === r.spies.length) outcome = r.spies.length > 1 ? 'Ajanlar yakalanmadan kaçtı! 🕶️' : 'Ajan yakalanmadan kaçtı! 🕶️';
  else outcome = 'Ajanlardan biri yakalandı, diğeri kaçtı! 🎭';

  let players = applyGains(s.players, bonus);
  players = players.map(x => {
    if (!s.participants.includes(x.playerId)) return x;
    const success = r.spies.includes(x.playerId)
      ? !r.caught.includes(x.playerId) || sec.finalGuesses[x.playerId] === sec.word
      : r.spies.includes(sec.votes[x.playerId]);
    const streak = success ? x.streak + 1 : 0;
    return { ...x, streak, bestStreak: Math.max(x.bestStreak, streak), correctCount: x.correctCount + (success ? 1 : 0) };
  });
  sound.play('correct');
  return stage({
    ...s, players,
    party: {
      ...p, gains, answer: sec.word,
      spyResult: { ...r, word: sec.word, finalGuesses: { ...sec.finalGuesses }, outcome },
    },
  }, 'result');
}

function checkSpyCompletion(s: S): S {
  const p = s.party;
  const sec = s.partySecret;
  if (!p || !sec) return s;
  if (p.stage === 'roles') {
    const active = s.participants.filter(id => online(s, id));
    if (active.length && active.every(id => p.ready.includes(id))) return beginClues(s);
  } else if (p.stage === 'clues') {
    return skipOfflineClues(s);
  } else if (p.stage === 'voting') {
    const active = s.participants.filter(id => online(s, id));
    if (active.length && active.every(id => sec.votes[id])) return resolveVotes(s);
  } else if (p.stage === 'lastChance') {
    const caught = p.spyResult?.caught ?? [];
    if (caught.every(id => p.finalDone.includes(id))) return finishSpy(s);
  }
  return s;
}

export function partyPresenceChanged(s: S): S {
  if (s.phase !== 'party' || !s.party) return s;
  if (s.party.kind === 'spy') return checkSpyCompletion(s);
  return checkGuessCompletion(s);
}

export function partyMessage(s: S, event: string, payload: any): S {
  const p = s.party;
  const sec = s.partySecret;
  if (s.phase !== 'party' || !p || !sec || payload.roundId !== s.roundId) return s;
  const id = payload.playerId;
  if (typeof id !== 'string' || !s.players.some(x => x.playerId === id)) return s;

  switch (event) {
    case 'draw_choose':
      if (p.stage === 'choose' && id === p.drawerId && Number.isInteger(payload.choice) && payload.choice >= 0 && payload.choice < sec.choices.length) {
        return chooseWord(s, payload.choice);
      }
      return s;

    case 'draw_stroke': {
      if (p.stage !== 'drawing' || id !== p.drawerId || !Array.isArray(payload.segments)) return s;
      let strokes = p.strokes;
      let total = strokes.reduce((n, st) => n + st.points.length, 0);
      for (const seg of payload.segments.slice(0, 50)) {
        if (!validSegment(seg)) continue;
        if (total + seg.points.length > 16000) break;
        strokes = applySegment(strokes, seg);
        total += seg.points.length;
      }
      if (strokes === p.strokes) return s;
      return { ...s, party: { ...p, strokes, drawVersion: p.drawVersion + 1 } };
    }

    case 'draw_undo':
      if (p.stage !== 'drawing' || id !== p.drawerId) return s;
      return {
        ...s,
        party: {
          ...p,
          strokes: typeof payload.strokeId === 'string'
            ? p.strokes.filter(st => st.id !== payload.strokeId)
            : p.strokes.slice(0, -1),
          drawVersion: p.drawVersion + 1,
        },
      };

    case 'draw_clear':
      if (p.stage !== 'drawing' || id !== p.drawerId) return s;
      return { ...s, party: { ...p, strokes: [], drawVersion: p.drawVersion + 1 } };

    case 'player_guess':
      return handleGuess(s, id, payload.text);

    case 'spy_ready':
      if (p.stage !== 'roles' || !s.participants.includes(id) || p.ready.includes(id)) return s;
      sound.play('lock');
      return checkSpyCompletion({ ...s, party: { ...p, ready: [...p.ready, id] } });

    case 'spy_clue': {
      if (p.stage !== 'clues' || payload.clueIndex !== p.clueIndex) return s;
      if (p.order[p.clueIndex % p.order.length] !== id) return s;
      const text = typeof payload.text === 'string' ? payload.text.trim().replace(/\s+/g, ' ').slice(0, 30) : '';
      if (text && normalize(text).replace(/ /g, '').includes(normalize(sec.word).replace(/ /g, ''))) {
        return {
          ...s,
          party: {
            ...p,
            feedback: { ...p.feedback, [id]: { id: uid(), text: 'Gizli kelimenin kendisini ipucu olarak yazamazsın!', kind: 'wrong' } },
          },
        };
      }
      return nextClue(s, text);
    }

    case 'spy_vote': {
      if (p.stage !== 'voting' || !s.participants.includes(id) || sec.votes[id]) return s;
      const target = payload.target;
      if (typeof target !== 'string' || target === id || !s.participants.includes(target)) return s;
      sound.play('lock');
      return checkSpyCompletion({
        ...s,
        partySecret: { ...sec, votes: { ...sec.votes, [id]: target } },
        party: { ...p, voted: [...p.voted, id] },
      });
    }

    case 'spy_final': {
      if (p.stage !== 'lastChance' || !p.spyResult?.caught.includes(id) || p.finalDone.includes(id)) return s;
      if (typeof payload.choice !== 'string' || !sec.finalOptions.includes(payload.choice)) return s;
      return checkSpyCompletion({
        ...s,
        partySecret: { ...sec, finalGuesses: { ...sec.finalGuesses, [id]: payload.choice } },
        party: { ...p, finalDone: [...p.finalDone, id] },
      });
    }
  }
  return s;
}

export function partyAction(s: S, action: string): S {
  const p = s.party;
  if (!p) return s;
  switch (action) {
    case 'next':
      if (s.phase === 'party' && p.stage === 'result') {
        if (p.kind === 'emoji') return timer({ ...s, phase: 'scoreboard' }, 0);
        if (p.kind === 'spy') return beginPartyRound(s, s.index + 1);
        if (s.index + 1 < p.totalTurns) return beginPartyRound(s, s.index + 1);
        return finishParty(s);
      }
      if (s.phase === 'scoreboard') {
        if (s.index + 1 < s.total) return beginPartyRound(s, s.index + 1);
        return finishParty(s);
      }
      return s;
    case 'skip':
      if (p.stage === 'choose') return chooseWord(s, 0);
      if (p.stage === 'drawing' || p.stage === 'puzzle') return endGuessRound(s);
      if (p.stage === 'voting') return resolveVotes(s);
      if (p.stage === 'lastChance') return finishSpy(s);
      return s;
    case 'clues':
      return beginClues(s);
    case 'nextClue':
      return nextClue(s);
    case 'vote':
      if (p.stage === 'clues') return beginVoting(s);
      return s;
    case 'finish':
      return finishParty(s);
  }
  return s;
}

export function partyTick(s: S, now: number): S {
  const p = s.party;
  const sec = s.partySecret;
  if (s.phase !== 'party' || !p || !sec) return s;

  if ((p.stage === 'drawing' || p.stage === 'puzzle') && s.endsAt > now) {
    const elapsed = now - s.startedAt;
    const ratio = elapsed / s.duration;
    let level = sec.hintLevel;
    if (p.kind === 'draw') {
      if (ratio >= 0.75) level = 2;
      else if (ratio >= 0.5) level = 1;
    } else if (ratio >= 0.5) {
      level = 1;
    }
    if (level > sec.hintLevel) {
      const letters = sec.hintOrder.length;
      let count: number;
      if (p.kind === 'draw') count = level;
      else count = letters >= 8 ? 2 : 1;
      count = Math.min(count, Math.max(0, letters - 1));
      return {
        ...s,
        partySecret: { ...sec, hintLevel: level },
        party: {
          ...p,
          mask: makeMask(sec.word, sec.hintOrder.slice(0, count)),
          hint: p.kind === 'emoji' ? sec.hint : null,
        },
      };
    }
    return s;
  }

  if (!s.endsAt || now < s.endsAt) return s;
  switch (p.stage) {
    case 'choose':
      return chooseWord(s, Math.floor(Math.random() * sec.choices.length));
    case 'drawing':
    case 'puzzle':
      return endGuessRound(s);
    case 'prepare': {
      sound.play('go');
      const participants = s.players.filter(x => x.online).map(x => x.playerId);
      return stage({ ...s, participants }, 'puzzle', partySettings(s.settings).emojiTime * 1000);
    }
    case 'result':
      if (p.kind === 'spy') return s;
      return partyAction(s, 'next');
    case 'voting':
      return resolveVotes(s);
    case 'spyReveal':
      return afterSpyReveal(s);
    case 'lastChance':
      return finishSpy(s);
  }
  return s;
}
