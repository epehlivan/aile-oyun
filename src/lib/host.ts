import { isDataGame, isGameDataLoaded, loadGameData, subscribeGameData } from './dataLoader';
import { RoomConnection, type ConnectionStatus, type PresenceEntry } from './connection';
import { AVATARS, REACTIONS, load, save, uid } from './utils';
import { sound } from './sound';
import { defaultSettings, type GameState, type HostState, type Player, type Settings } from '../games/types';
import { getGame } from '../games/registry';
import { drawQuizQuestion, rankOf, resetPlayer, scoreAnswer } from '../games/quiz/engine';
import { getUsedIds, markUsed } from './usedPool';
import { isPartyGame } from '../games/party/common';
import { defaultPartySettings } from '../games/party/types';
import { drawModeOf, teamStartProblem } from '../games/party/teams';
import { partyAction, partyMessage, partyPresenceChanged, partyTick, startParty } from '../games/party/engine';
import { isWordGame } from '../games/words/types';
import { isFamilyGame } from '../games/family/types';
import { FAMILY_EVENTS, familyAction, familyMessage, familyPresenceChanged, familyTick, familyTicking, startFamily } from '../games/family/engine';
import { HALK_EVENTS, halkAction, halkMessage, halkPresenceChanged, startHalk } from '../games/halk/engine';
import { isHalkGame } from '../games/halk/types';
import { halkStartProblem } from '../games/halk/teams';
import { defaultHalkSettings } from '../games/halk/types';
import { applyLingoDraft, startWords, wordsAction, wordsMessage, wordsPlayerRemoved, wordsPresenceChanged, wordsTick } from '../games/words/engine';

export const MAX_PLAYERS = 16;
export interface FloatingReaction {
  id: string;
  emoji: string;
  name: string;
  x: number;
}

export function hostKey(code: string) {
  return 'aile-oyun:host:' + code;
}

interface SavedHost {
  hostId: string;
  state: HostState;
}

export function createHostState(code: string, gameId: string) {
  const state: HostState = {
    code, gameId, phase: 'lobby', settings: { ...defaultSettings },
    players: [], gameNumber: 0, roundId: '', index: 0, total: 0,
    question: null, startedAt: 0, endsAt: 0, duration: 0,
    answered: {}, participants: [], reveal: null, previousRanks: {},
    seq: 0, sentAt: Date.now(), deck: [], answers: {}, seen: [],
  };
  save(hostKey(code), { hostId: uid(), state }, 'session');
}

export function publicState(s: HostState): GameState {
  const { deck: _deck, answers: _answers, seen: _seen, partySecret: _secret, wordsSecret: _wordsSecret, familySecret: _familySecret, halkSecret: _halkSecret, ...rest } = s;
  void _deck; void _answers; void _seen; void _secret; void _wordsSecret; void _familySecret; void _halkSecret;
  return rest;
}

export class HostController {
  state: HostState;
  status: ConnectionStatus = 'connecting';
  reactions: FloatingReaction[] = [];
  conflict = false;
  private hostId: string;
  private conn: RoomConnection | null = null;
  private listeners = new Set<() => void>();
  private timer: number | undefined;
  private lastHeartbeat = 0;
  private lastSyncResponse = 0;
  private syncTimer: number | undefined;
  private reactionTimes = new Map<string, number>();
  private presenceSeen = false;
  private checkConflict = false;
  private version = 0;
  private unsubscribeData: (() => void) | undefined;
  private disposed = false;
  snapshotVersion = 0;

  constructor(code: string) {
    const saved = load<SavedHost>(hostKey(code), 'session');
    if (!saved) throw new Error('Oda bulunamadı');
    this.hostId = saved.hostId;
    this.checkConflict = saved.state.seq === 0;
    this.state = saved.state;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  getVersion = () => this.version;

  private emit() {
    this.version++;
    this.listeners.forEach(fn => fn());
  }

  connect() {
    const s = this.state;
    this.disposed = false;
    this.unsubscribeData = subscribeGameData(() => {
      if (this.pendingPresence && isGameDataLoaded(this.state.gameId) && !this.disposed) {
        const pending = this.pendingPresence;
        this.pendingPresence = null;
        this.presence(pending);
      }
      this.emit();
    });
    this.ensureData();
    this.conn = new RoomConnection(s.code, 'host:' + this.hostId,
      { role: 'host', hostId: this.hostId }, {
        onMessage: (event, payload) => this.receive(event, payload),
        onPresence: entries => this.presence(entries),
        onStatus: status => { this.status = status; this.emit(); },
        onSubscribed: () => this.broadcast(),
      });
    this.timer = window.setInterval(() => this.tick(), 200);
    window.addEventListener('online', this.resume);
    document.addEventListener('visibilitychange', this.resume);
  }

  dispose() {
    this.disposed = true;
    this.unsubscribeData?.();
    this.unsubscribeData = undefined;
    window.clearInterval(this.timer);
    window.clearTimeout(this.syncTimer);
    if (this.drawingSaveTimer) {
      window.clearTimeout(this.drawingSaveTimer);
      this.drawingSaveTimer = undefined;
      if (this.state.phase !== 'closed') save(hostKey(this.state.code), { hostId: this.hostId, state: this.state }, 'session');
    }
    window.removeEventListener('online', this.resume);
    document.removeEventListener('visibilitychange', this.resume);
    this.conn?.close();
    this.conn = null;
  }

  private resume = () => {
    if (document.visibilityState === 'visible') {
      this.tick();
      this.broadcast();
    }
  };

  private guessTimes = new Map<string, number>();
  private drawingSaveTimer: number | undefined;

  private persistDrawing() {
    if (this.drawingSaveTimer) return;
    this.drawingSaveTimer = window.setTimeout(() => {
      this.drawingSaveTimer = undefined;
      if (this.state.phase !== 'closed') {
        save(hostKey(this.state.code), { hostId: this.hostId, state: this.state }, 'session');
      }
    }, 300);
  }

  ensureData(): void {
    const id = this.state.gameId;
    if (isDataGame(id) && !isGameDataLoaded(id)) void loadGameData(id).catch(() => {});
  }

  private dataReady(): boolean {
    if (isGameDataLoaded(this.state.gameId)) return true;
    this.ensureData();
    return false;
  }

  partyAction(action: string) {
    if (!this.dataReady()) return;
    const next = isHalkGame(this.state.gameId) ? halkAction(this.state, action) : isFamilyGame(this.state.gameId) ? familyAction(this.state, action) : isWordGame(this.state.gameId) ? wordsAction(this.state, action) : partyAction(this.state, action);
    if (next !== this.state) this.commit(next);
  }

  private commit(next: HostState, sync = true) {
    this.state = { ...next, seq: this.state.seq + 1, sentAt: Date.now() };
    save(hostKey(this.state.code), { hostId: this.hostId, state: this.state }, 'session');
    this.emit();
    if (sync) this.broadcast();
  }

  private broadcast() {
    this.lastHeartbeat = Date.now();
    this.conn?.send('state_sync', { ...publicState(this.state), sentAt: Date.now(), hostId: this.hostId });
  }

  private pendingPresence: PresenceEntry[] | null = null;

  private presence(entries: PresenceEntry[]) {
    if (this.state.phase === 'closed') return;
    if (!isGameDataLoaded(this.state.gameId)) {
      this.pendingPresence = entries;
      const id = this.state.gameId;
      if (isDataGame(id)) void loadGameData(id).then(() => {
        const pending = this.pendingPresence;
        this.pendingPresence = null;
        if (pending && !this.disposed) this.presence(pending);
      }).catch(() => {});
      return;
    }
    const otherHost = entries.some(e => e.role === 'host' && e.hostId && e.hostId !== this.hostId);
    if (otherHost && this.checkConflict && !this.presenceSeen && this.state.players.length === 0 && this.state.gameNumber === 0) {
      this.conflict = true;
      this.emit();
      return;
    }
    this.presenceSeen = true;
    const online = new Set(entries.filter(e => e.role === 'player').map(e => e.playerId));
    let changed = false;
    const players = this.state.players.map(p => {
      const isOnline = online.has(p.playerId);
      if (p.online !== isOnline) changed = true;
      return p.online === isOnline ? p : { ...p, online: isOnline };
    });
    if (changed) {
      const next = { ...this.state, players };
      this.commit(isHalkGame(next.gameId) ? halkPresenceChanged(next) : isFamilyGame(next.gameId) ? familyPresenceChanged(next) : isWordGame(next.gameId) ? wordsPresenceChanged(next) : isPartyGame(next.gameId) ? partyPresenceChanged(next) : next);
      this.checkAllAnswered();
    }
  }

  private receive(event: string, payload: any) {
    if (!payload || typeof payload !== 'object' || this.conflict) return;
    if (!isGameDataLoaded(this.state.gameId) && !['player_join', 'request_state', 'reaction', 'player_leave'].includes(event)) {
      this.ensureData();
      return;
    }
    const s = this.state;
    if (s.phase === 'closed') {
      if (event === 'request_state' || event === 'player_join') this.broadcast();
      return;
    }

    if (isPartyGame(s.gameId) && ['draw_choose', 'draw_stroke', 'draw_undo', 'draw_clear', 'player_guess', 'party_voice', 'spy_ready', 'spy_clue', 'spy_vote', 'spy_final'].includes(event)) {
      if (event === 'player_guess' && typeof payload.playerId === 'string') {
        const now = Date.now();
        if (now - (this.guessTimes.get(payload.playerId) ?? 0) < 350) return;
        this.guessTimes.set(payload.playerId, now);
      }
      const next = partyMessage(s, event, payload);
      if (next !== s) {
        if (event === 'draw_stroke' || event === 'draw_undo' || event === 'draw_clear') {
          // Other clients receive drawing events directly; persist without a full broadcast.
          this.state = { ...next, seq: this.state.seq + 1, sentAt: Date.now() };
          this.persistDrawing();
          this.emit();
        } else {
          this.commit(next);
        }
      }
      return;
    }

    if (event === 'lingo_draft' && s.gameId === 'lingo') {
      const next = applyLingoDraft(s, payload) as HostState;
      if (next !== s) {
        // Other phones receive the player's broadcast directly.
        this.state = { ...next, seq: this.state.seq + 1, sentAt: Date.now() };
        this.persistDrawing();
        this.emit();
      }
      return;
    }

    if (isWordGame(s.gameId) && ['lingo_guess', 'lingo_steal_buzz', 'lingo_steal_answer', 'lingo_steal_pass', 'passa_answer', 'passa_pass', 'passa_voice'].includes(event)) {
      const next = wordsMessage(s, event, payload);
      if (next !== s) this.commit(next);
      return;
    }

    if (isHalkGame(s.gameId) && HALK_EVENTS.includes(event)) {
      const next = halkMessage(s, event, payload);
      if (next !== s) this.commit(next);
      return;
    }

    if (isFamilyGame(s.gameId) && FAMILY_EVENTS.includes(event)) {
      const next = familyMessage(s, event, payload);
      if (next !== s) {
        const a = s.family, b = next.family;
        const quiet = a?.kind === 'city' && b?.kind === 'city' && a.stage === b.stage && a.progress === b.progress && a.done === b.done && a.closeAt === b.closeAt;
        if (quiet) {
          this.state = { ...next, seq: this.state.seq + 1, sentAt: Date.now() };
          this.persistDrawing();
        } else this.commit(next);
      }
      return;
    }

    switch (event) {
      case 'player_join': {
        const info = payload.player;
        if (!info || typeof info.playerId !== 'string' || info.playerId.length > 100) return;
        const name = typeof info.name === 'string' ? info.name.trim().replace(/\s+/g, ' ').slice(0, 16) : '';
        if (!name) {
          this.conn?.send('join_rejected', { playerId: info.playerId, reason: 'Lütfen bir takma ad yaz.' });
          return;
        }
        const avatar = AVATARS.includes(info.avatar) ? info.avatar : AVATARS[0];
        const existing = s.players.find(p => p.playerId === info.playerId);
        if (existing) {
          this.commit({
            ...s,
            players: s.players.map(p => p.playerId === existing.playerId
              ? { ...p, online: true, ...(s.phase === 'lobby' ? { avatar } : {}) }
              : p),
          });
          return;
        }
        let players = s.players;
        if (s.phase === 'lobby') {
          // Keep disconnected lobby players briefly so a refresh does not lose their place.
          players = players.filter(p => p.online || Date.now() - p.joinedAt < 15000);
        }
        const duplicate = players.some(p => p.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
        if (duplicate) {
          this.conn?.send('join_rejected', { playerId: info.playerId, reason: 'Bu takma ad kullanılıyor. Kendine başka bir ad seçer misin?' });
          return;
        }
        if (players.length >= MAX_PLAYERS) {
          this.conn?.send('join_rejected', { playerId: info.playerId, reason: 'Bu oda dolu. En fazla 16 oyuncu katılabilir.' });
          return;
        }
        const player: Player = {
          playerId: info.playerId, name, avatar, joinedAt: Date.now(),
          score: 0, streak: 0, bestStreak: 0, correctCount: 0, correctTime: 0,
          fastest: null, online: true,
        };
        sound.play('join');
        this.commit({ ...s, players: [...players, player] });
        break;
      }
      case 'request_state': {
        const now = Date.now();
        if (now - this.lastSyncResponse > 150) {
          this.lastSyncResponse = now;
          this.broadcast();
        } else if (!this.syncTimer) {
          this.syncTimer = window.setTimeout(() => {
            this.syncTimer = undefined;
            this.lastSyncResponse = Date.now();
            this.broadcast();
          }, 180);
        }
        break;
      }
      case 'player_answer': {
        if (s.phase !== 'question' || payload.roundId !== s.roundId) return;
        const id = payload.playerId;
        const choice = payload.choice;
        if (typeof id !== 'string' || !s.participants.includes(id)) return;
        if (!Number.isInteger(choice) || choice < 0 || choice > 3 || s.answers[id]) return;
        const elapsed = Date.now() - s.startedAt;
        if (elapsed > s.duration + 500) {
          this.reveal();
          return;
        }
        const answer = { choice: choice as number, elapsed: Math.max(0, Math.min(s.duration, elapsed)) };
        sound.play('lock');
        this.commit({
          ...s,
          answers: { ...s.answers, [id]: answer },
          answered: { ...s.answered, [id]: choice },
        });
        this.checkAllAnswered();
        break;
      }
      case 'reaction': {
        const p = s.players.find(x => x.playerId === payload.playerId);
        if (!p || !REACTIONS.includes(payload.emoji)) return;
        const now = Date.now();
        if (now - (this.reactionTimes.get(p.playerId) ?? 0) < 600) return;
        this.reactionTimes.set(p.playerId, now);
        const reaction = { id: uid(), emoji: payload.emoji as string, name: p.name, x: 8 + Math.random() * 84 };
        this.reactions = [...this.reactions.slice(-18), reaction];
        this.emit();
        window.setTimeout(() => {
          this.reactions = this.reactions.filter(r => r.id !== reaction.id);
          this.emit();
        }, 2600);
        break;
      }
      case 'player_leave': {
        const id = payload.playerId;
        if (typeof id !== 'string') return;
        if (s.phase === 'lobby') {
          this.commit({ ...s, players: s.players.filter(p => p.playerId !== id) });
        } else {
          const next = { ...s, players: s.players.map(p => p.playerId === id ? { ...p, online: false } : p) };
          this.commit(isHalkGame(s.gameId) ? halkPresenceChanged(next) : isFamilyGame(s.gameId) ? familyPresenceChanged(next) : isWordGame(s.gameId) ? wordsPresenceChanged(next) : isPartyGame(s.gameId) ? partyPresenceChanged(next) : next);
          this.checkAllAnswered();
        }
        break;
      }
    }
  }

  private engine() {
    const engine = getGame(this.state.gameId).engine;
    if (!engine) throw new Error('Bu oyun henüz hazır değil.');
    return engine;
  }

  updateSettings(settings: Partial<Settings>) {
    if (this.state.phase !== 'lobby') return;
    this.commit({ ...this.state, settings: { ...this.state.settings, ...settings } });
  }

  /** Lobby-only team setup for Çiz ve Tahmin Et team mode. */
  /** Lobby-only team setup for Halk Ne Diyor? */
  setHalkTeams(teams: Record<string, number> | undefined) {
    const s = this.state;
    if (s.phase !== 'lobby' || s.gameId !== 'halk') return;
    const halk = { ...(s.settings.halk ?? defaultHalkSettings), teams };
    this.commit({ ...s, settings: { ...s.settings, halk } });
  }

  setDrawTeams(teams: Record<string, number> | undefined) {
    const s = this.state;
    if (s.phase !== 'lobby' || s.gameId !== 'draw') return;
    const party = { ...(s.settings.party ?? defaultPartySettings), drawTeams: teams };
    this.commit({ ...s, settings: { ...s.settings, party } });
  }

    removePlayer(id: string) {
    const s = this.state;
    this.conn?.send('player_removed', { playerId: id });
    const next = { ...s, players: s.players.filter(p => p.playerId !== id) };
    this.commit(isHalkGame(s.gameId) ? halkPresenceChanged(next) : isFamilyGame(s.gameId) ? familyPresenceChanged(next) : isWordGame(s.gameId) ? wordsPlayerRemoved(next, id) : isPartyGame(s.gameId) ? partyPresenceChanged(next) : next);
    this.checkAllAnswered();
  }

  private pendingStart = false;

  start() {
    const s = this.state;
    if (s.phase !== 'lobby') return;
    if (!isGameDataLoaded(s.gameId)) {
      const id = s.gameId;
      if (isDataGame(id) && !this.pendingStart) {
        this.pendingStart = true;
        void loadGameData(id).then(() => {
          this.pendingStart = false;
          if (!this.disposed && this.state.phase === 'lobby') this.start();
        }).catch(() => { this.pendingStart = false; });
      }
      return;
    }
    if (isHalkGame(s.gameId)) {
      if (halkStartProblem(s.players, s.settings)) return;
      const next = startHalk(s);
      if (next !== s) this.commit(next);
      return;
    }
    if (isFamilyGame(s.gameId)) {
      const next = startFamily(s);
      if (next !== s) this.commit(next);
      return;
    }
    if (isWordGame(s.gameId)) {
      const next = startWords(s);
      if (next !== s) this.commit(next);
      return;
    }
    if (isPartyGame(s.gameId)) {
      if (s.gameId === 'draw' && drawModeOf(s.settings, s.players.length) === 'team' && teamStartProblem(s.players.filter(p => p.online), s.settings)) return;
      const next = startParty(s);
      if (next !== s) this.commit(next);
      return;
    }
    const players = s.players.filter(p => p.online).map(resetPlayer);
    if (!players.length) return;
    const deck = this.engine().prepare(s.settings, []);
    this.state = {
      ...s, players, deck, gameNumber: s.gameNumber + 1,
      total: deck.length, seen: [],
    };
    this.beginRound(0);
  }

  private beginRound(index: number) {
    let s = this.state;
    let q = s.deck[index];
    const used = getUsedIds('quiz');
    if (used.has(q.id)) {
      const previous = s.deck.slice(0, index).map(item => item.id);
      const replacement = drawQuizQuestion(s.settings, [...previous, ...s.deck.slice(index + 1).map(item => item.id)]);
      if (replacement && !used.has(replacement.id)) {
        const deck = [...s.deck];
        deck[index] = replacement;
        s = { ...s, deck };
        q = replacement;
      }
    }
    const now = Date.now();
    const duration = this.engine().prepareMs;
    this.commit({
      ...s,
      phase: 'prepare',
      index,
      roundId: uid(),
      question: { id: q.id, category: q.category, difficulty: q.difficulty, text: '', options: [] },
      startedAt: now,
      endsAt: now + duration,
      duration,
      answers: {},
      answered: {},
      participants: s.players.filter(p => p.online).map(p => p.playerId),
      reveal: null,
      previousRanks: Object.fromEntries(s.players.map(p => [p.playerId, rankOf(s.players, p.playerId)])),
    });
  }

  private openQuestion() {
    const s = this.state;
    const q = s.deck[s.index];
    const now = Date.now();
    const duration = this.engine().answerMs;
    sound.play('go');
    markUsed('quiz', [q.id]);
    this.commit({
      ...s,
      phase: 'question',
      question: { id: q.id, category: q.category, difficulty: q.difficulty, text: q.text, options: [...q.options] },
      startedAt: now,
      endsAt: now + duration,
      duration,
      participants: s.players.filter(p => p.online).map(p => p.playerId),
    });
  }

  private checkAllAnswered() {
    const s = this.state;
    if (s.phase !== 'question') return;
    const active = s.players.filter(p => p.online && s.participants.includes(p.playerId));
    if (active.length > 0 && active.every(p => s.answers[p.playerId])) {
      this.reveal();
    }
  }

  reveal() {
    const s = this.state;
    if (s.phase !== 'question') return;
    const q = s.deck[s.index];
    const distribution = [0, 0, 0, 0];
    const results: NonNullable<GameState['reveal']>['results'] = {};
    const players = s.players.map(p => {
      if (!s.participants.includes(p.playerId)) return p;
      const a = s.answers[p.playerId];
      if (a) distribution[a.choice]++;
      const correct = !!a && a.choice === q.correct;
      const scored = scoreAnswer(correct, a?.elapsed ?? s.duration, s.duration, p.streak);
      results[p.playerId] = {
        choice: a ? a.choice : null,
        correct,
        base: scored.base,
        bonus: scored.bonus,
        points: scored.points,
      };
      return {
        ...p,
        score: p.score + scored.points,
        streak: scored.streak,
        bestStreak: Math.max(p.bestStreak, scored.streak),
        correctCount: p.correctCount + (correct ? 1 : 0),
        correctTime: p.correctTime + (correct && a ? a.elapsed : 0),
        fastest: correct && a ? (p.fastest === null ? a.elapsed : Math.min(p.fastest, a.elapsed)) : p.fastest,
      };
    });
    const anyCorrect = Object.values(results).some(r => r.correct);
    sound.play(anyCorrect ? 'correct' : 'wrong');
    const now = Date.now();
    this.commit({
      ...s, phase: 'reveal', players,
      reveal: { correct: q.correct, fact: q.fact, distribution, results },
      startedAt: now, endsAt: now + 6500, duration: 6500,
    });
  }

  next() {
    if (!this.dataReady()) return;
    const s = this.state;
    if (isPartyGame(s.gameId) || isWordGame(s.gameId) || isFamilyGame(s.gameId) || isHalkGame(s.gameId)) {
      this.partyAction('next');
      return;
    }
    if (s.phase === 'reveal') {
      if (s.index + 1 >= s.total) this.finish();
      else this.commit({ ...s, phase: 'scoreboard', startedAt: Date.now(), endsAt: 0, duration: 0 });
    } else if (s.phase === 'scoreboard') {
      if (s.index + 1 >= s.total) this.finish();
      else this.beginRound(s.index + 1);
    }
  }

  private finish() {
    sound.play('victory');
    this.commit({ ...this.state, phase: 'final', startedAt: Date.now(), endsAt: 0, duration: 0 });
  }

  endGame() {
    if (['prepare', 'question', 'reveal', 'scoreboard', 'party'].includes(this.state.phase)) this.finish();
  }

  replay() {
    const s = this.state;
    if (s.phase !== 'final') return;
    this.commit({
      ...s, phase: 'lobby', players: s.players.map(resetPlayer),
      party: null, partySecret: null, words: null, wordsSecret: null, family: null, familySecret: null, halk: null, halkSecret: null,
      deck: [], answers: {}, answered: {}, participants: [],
      question: null, reveal: null, index: 0, total: 0, roundId: '',
      startedAt: 0, endsAt: 0, duration: 0, previousRanks: {},
    });
  }

  close() {
    this.commit({ ...this.state, phase: 'closed' });
    save(hostKey(this.state.code), null, 'session');
  }

  private lastTick = '';
  private tick() {
    const s = this.state;
    if (s.phase === 'closed' || this.conflict) return;
    if (!isGameDataLoaded(s.gameId)) {
      if (Date.now() - this.lastHeartbeat > 10000) this.broadcast();
      return;
    }
    const now = Date.now();

    if (isFamilyGame(s.gameId)) {
      const next = familyTick(s, now);
      if (next !== s) {
        this.commit(next);
        return;
      }
      if (familyTicking(s)) {
        const sec = Math.ceil((s.endsAt - now) / 1000);
        const key = s.roundId + ':' + s.family?.stage + ':' + sec;
        if (sec <= 5 && sec > 0 && key !== this.lastTick) {
          this.lastTick = key;
          sound.play('tick');
        }
      }
      if (now - this.lastHeartbeat > 10000) this.broadcast();
      return;
    }

    if (isWordGame(s.gameId)) {
      const next = wordsTick(s, now);
      if (next !== s) {
        this.commit(next);
        return;
      }
      if (s.phase === 'party' && s.endsAt && (s.words?.stage === 'playing' || s.words?.stage === 'steal')) {
        const sec = Math.ceil((s.endsAt - now) / 1000);
        const key = s.roundId + ':w:' + sec;
        if (sec <= 5 && sec > 0 && key !== this.lastTick) {
          this.lastTick = key;
          sound.play('tick');
        }
      }
      if (now - this.lastHeartbeat > 10000) this.broadcast();
      return;
    }

    if (isPartyGame(s.gameId)) {
      const next = partyTick(s, now);
      if (next !== s) {
        this.commit(next);
        return;
      }
      if (s.phase === 'party' && s.endsAt && s.party && ['choose', 'drawing', 'puzzle', 'voting', 'lastChance'].includes(s.party.stage)) {
        const sec = Math.ceil((s.endsAt - now) / 1000);
        const key = s.roundId + ':' + s.party.stage + ':' + sec;
        if (sec <= 5 && sec > 0 && key !== this.lastTick) {
          this.lastTick = key;
          sound.play('tick');
        }
      }
      if (now - this.lastHeartbeat > 10000) this.broadcast();
      return;
    }

    if (s.phase === 'prepare') {
      if (now >= s.endsAt) {
        this.openQuestion();
        return;
      }
      const sec = Math.ceil((s.endsAt - now) / 1000);
      const key = s.roundId + ':p:' + sec;
      if (key !== this.lastTick) {
        this.lastTick = key;
        sound.play('tick');
      }
    } else if (s.phase === 'question') {
      if (now >= s.endsAt) {
        this.reveal();
        return;
      }
      const sec = Math.ceil((s.endsAt - now) / 1000);
      if (sec <= 5 && sec > 0) {
        const key = s.roundId + ':q:' + sec;
        if (key !== this.lastTick) {
          this.lastTick = key;
          sound.play('tick');
        }
      }
    } else if (s.phase === 'reveal' && now >= s.endsAt) {
      this.next();
      return;
    }

    // Low-frequency heartbeat lets phones recover from a missed message.
    if (now - this.lastHeartbeat > 10000) this.broadcast();
  }
}
