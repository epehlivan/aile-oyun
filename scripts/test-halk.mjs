import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const storage = () => {
  const data = new Map();
  return {
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
    clear: () => data.clear(),
  };
};
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window = { dispatchEvent() { return true; }, localStorage, sessionStorage, addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const questions = JSON.parse(fs.readFileSync(new URL('../public/data/halk.json', import.meta.url), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => questions });

const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const engine = await server.ssrLoadModule('/src/games/halk/engine.ts');
  const teams = await server.ssrLoadModule('/src/games/halk/teams.ts');
  const matcher = await server.ssrLoadModule('/src/games/halk/match.ts');
  const loader = await server.ssrLoadModule('/src/lib/dataLoader.ts');
  await loader.loadGameData('halk');
  const { startHalk, halkMessage, halkAction, halkPresenceChanged } = engine;

  const answers = [
    { text: 'Peynir', points: 32, accepted: ['beyaz peynir', 'kaşar'] },
    { text: 'Zeytin', points: 22, accepted: [] },
    { text: 'Yumurta', points: 18, accepted: ['omlet'] },
    { text: 'Domates', points: 12, accepted: [] },
    { text: 'Reçel', points: 8, accepted: ['bal'] },
  ];
  for (const [g, want] of [['peynir', 0], ['PEYNİR', 0], ['bence peynir', 0], ['şey, peynirler', 0], ['kasar', 0], ['zeytinler', 1], ['omlet', 2], ['recel', 4], ['bal', 4], ['araba', -1], ['', -1], ['peynr', 0]]) {
    assert.equal(matcher.matchHalkAnswer(g, answers), want, 'matching: ' + g);
  }

  function fixed(s) {
    s = structuredClone(s);
    s.halkSecret.question = { id: 'test', q: 'Kahvaltıda ne yenir?', answers };
    s.halk.question = s.halkSecret.question.q;
    return s;
  }
  function game(count = 7, teamCount = 2, rounds = 3, multiplier = true) {
    const players = Array.from({ length: count }, (_, i) => ({ playerId: 'p' + i, name: 'Oyuncu ' + i, joinedAt: i, online: true, score: 0 }));
    return fixed(startHalk({ players, settings: { halk: { teamCount, rounds, multiplier } }, gameNumber: 0, phase: 'lobby' }));
  }
  const send = (s, ev, data = {}, id = s.halk.turnId) => halkMessage(s, ev, { ...data, playerId: id, roundId: s.roundId, turnKey: s.halk.turnKey });
  const left = (s, t) => s.halk.turns.filter(x => x.team === t && x.status === 'pending').length;

  // Three guesses for every team, alternating between all teams, across player counts.
  for (const teamCount of [2, 3, 4]) {
    for (const count of [teamCount, 7, 16]) {
      let s = game(count, teamCount);
      const base = [1, 0, 2, 3].slice(0, teamCount);
      const history = Array.from({ length: teamCount }, () => []);
      for (let round = 1; round <= 3; round++) {
        assert.equal(s.halk.round, round);
        assert.equal(s.halk.turns.length, teamCount * 3);
        const expected = Array.from({ length: teamCount * 3 }, (_, i) => base[(i + round - 1) % teamCount]);
        assert.deepEqual(s.halk.turns.map(t => t.team), expected);
        assert.ok(s.halk.tiles.every(t => !t.revealed && t.text === null && t.points === null));
        for (let i = 0; i < teamCount * 3; i++) {
          const turn = s.halk.turns[i];
          assert.equal(s.halk.stage, 'play');
          assert.equal(s.halk.turnId, turn.playerId);
          assert.equal(teams.halkTeamOf(s.halk.teams, turn.playerId), turn.team);
          history[turn.team].push(turn.playerId);
          s = send(s, 'halk_skip');
          assert.equal(left(s, turn.team), 2 - Math.floor(i / teamCount));
        }
        assert.equal(s.halk.stage, 'roundEnd');
        assert.ok(s.halk.tiles.every(t => t.revealed && t.text && t.team === null));
        assert.deepEqual(s.halk.teamScores, Array(teamCount).fill(0));
        s = halkAction(s, 'next');
        if (round < 3) s = fixed(s);
      }
      assert.equal(s.phase, 'final');
      history.forEach((list, t) => {
        const members = s.halk.teams[t];
        assert.deepEqual(list, list.map((_, i) => members[i % members.length]), 'rotation carries across questions');
      });
    }
  }

  let s = game();
  assert.deepEqual(s.halk.teams.map(t => t.length), [4, 3]);
  const first = s.halk.turnId;
  const other = s.halk.teams[0][0];
  // Out-of-turn players, empty text, and old buzzer events cannot consume a guess.
  for (const ev of ['halk_answer', 'halk_voice', 'halk_skip']) {
    assert.equal(send(s, ev, { text: 'Peynir', transcripts: ['Peynir'], final: true }, other), s);
  }
  assert.equal(send(s, 'halk_answer', { text: '   ' }), s);
  assert.equal(send(s, 'halk_buzz'), s);
  assert.equal(halkMessage(s, 'halk_skip', { playerId: first, roundId: 'old' }), s);

  // Unusable speech may be retried.
  for (const transcripts of [[], ['ee'], ['hmm'], ['...']]) {
    const before = s.halk.turnKey;
    s = send(s, 'halk_voice', { transcripts, final: true });
    assert.equal(s.halk.turnKey, before);
    assert.equal(s.halk.turnId, first);
    assert.equal(left(s, 1), 3);
    assert.ok(s.halk.feedback[first]);
  }
  s = send(s, 'halk_voice', { transcripts: ['anlamsiz'], final: false });
  assert.equal(left(s, 1), 3);

  const oldKey = s.halk.turnKey;
  s = send(s, 'halk_voice', { transcripts: ['peynir'], final: true });
  assert.deepEqual(s.halk.teamScores, [0, 32]);
  assert.equal(s.halk.tiles[0].team, 1);
  assert.equal(left(s, 1), 2);
  assert.equal(halkMessage(s, 'halk_skip', { playerId: s.halk.turnId, roundId: s.roundId, turnKey: oldKey }), s);

  s = send(s, 'halk_answer', { text: 'peynir' }); // already revealed
  assert.deepEqual(s.halk.teamScores, [0, 32]);
  assert.equal(left(s, 0), 2);
  assert.equal(s.halk.turns[1].status, 'wrong');

  s = halkAction(s, 'reveal:1');
  assert.deepEqual(s.halk.teamScores, [0, 54]);
  assert.equal(s.halk.tiles[1].team, 1);
  const beforeUndo = s;
  s = halkAction(s, 'wrong');
  assert.equal(left(s, 0), 1);
  s = halkAction(s, 'undo');
  assert.equal(s.halk.turnId, beforeUndo.halk.turnId);
  assert.deepEqual(s.halk.teamScores, beforeUndo.halk.teamScores);
  assert.equal(left(s, 0), 2);

  s = send(s, 'halk_answer', { text: 'bilmiyorum' });
  assert.equal(left(s, 0), 1);
  s = send(s, 'halk_voice', { transcripts: ['uçak'], final: true });
  assert.equal(left(s, 1), 0);
  assert.equal(s.halk.stage, 'play');
  assert.equal(s.halk.turns[s.halk.turnIndex].team, 0);
  s = send(s, 'halk_skip');
  assert.equal(s.halk.stage, 'roundEnd');
  assert.deepEqual(s.halk.roundScores, [0, 54]);
  const ended = s;
  s = halkAction(s, 'undo');
  assert.equal(s.halk.stage, 'play');
  assert.equal(left(s, 0), 1);
  s = send(s, 'halk_skip');
  assert.deepEqual(s.halkSecret.nextPlayers, ended.halkSecret.nextPlayers);

  // Early finish: all five answers revealed. Multipliers and accumulation.
  s = fixed(halkAction(s, 'next'));
  assert.equal(s.halk.round, 2);
  assert.equal(s.halk.multiplier, 2);
  for (let i = 0; i < 5; i++) s = send(s, 'halk_answer', { text: answers[i].text });
  assert.equal(s.halk.stage, 'roundEnd');
  assert.deepEqual(s.halk.roundScores, [116, 68]);
  assert.deepEqual(s.halk.teamScores, [116, 122]);

  s = fixed(halkAction(s, 'next'));
  assert.equal(s.halk.multiplier, 3);
  s = send(s, 'halk_answer', { text: 'zeytin' });
  assert.equal(s.halk.roundScores[1], 66);

  // Early completion carries the actual next player into the following question.
  let early = game(7, 2);
  for (let i = 0; i < 5; i++) early = halkAction(early, 'reveal:' + i);
  early = fixed(halkAction(early, 'next'));
  assert.equal(early.halk.turns.find(t => t.team === 1).playerId, early.halk.teams[1][0]);
  assert.equal(early.halk.turns.find(t => t.team === 0).playerId, early.halk.teams[0][2]);
  // Removed active player: a teammate takes over without losing the team's guess.
  let removed = game();
  const gone = removed.halk.turnId;
  const goneTurn = removed.halk.turns[0];
  removed = halkPresenceChanged({ ...removed, players: removed.players.filter(p => p.playerId !== gone) });
  assert.equal(removed.halk.turnIndex, 0);
  assert.notEqual(removed.halk.turnId, gone);
  assert.ok(removed.halk.teams[goneTurn.team].includes(removed.halk.turnId));
  assert.equal(left(removed, goneTurn.team), 3);

  assert.equal(game(2, 2, 3, false).halk.multiplier, 1);
  assert.equal(teams.roundMultiplier(5, 5, false), 1);
  assert.equal(teams.roundMultiplier(4, 5, true), 2);
  assert.equal(teams.roundMultiplier(5, 5, true), 3);
  console.log('Halk Ne Diyor?: all tests passed');
} finally {
  await server.close();
}
