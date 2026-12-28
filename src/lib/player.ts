import { RoomConnection, type ConnectionStatus } from './connection';
import { load, save, uid } from './utils';
import type { GameState, PlayerInfo } from '../games/types';
import { applyLingoDraft } from '../games/words/engine';
import { applySegment, validSegment } from '../games/party/common';

export interface PlayerSession {
  code: string;
  player: PlayerInfo;
}

export function playerKey(code: string) {
  return 'aile-oyun:player:' + code;
}

export function createPlayerSession(code: string, name: string, avatar: string): PlayerSession {
  const previous = load<PlayerSession>(playerKey(code));
  const session: PlayerSession = {
    code,
    player: {
      playerId: previous?.player.playerId ?? uid(),
      name: name.trim().replace(/\s+/g, ' ').slice(0, 16),
      avatar,
      joinedAt: Date.now(),
    },
  };
  save(playerKey(code), session);
  save('aile-oyun:profile', { name: session.player.name, avatar });
  return session;
}

export class PlayerController {
  state: GameState | null = null;
  status: ConnectionStatus = 'connecting';
  error: string | null = null;
  hostOnline = true;
  offset = 0;
  pendingAnswer: { roundId: string; choice: number } | null = null;
  private conn: RoomConnection | null = null;
  private listeners = new Set<() => void>();
  private version = 0;
  private timer: number | undefined;
  private startedAt = Date.now();
  private lastReceived = 0;
  private lastRequest = 0;
  private tracked = false;
  private hostId = '';
  session: PlayerSession;

  constructor(session: PlayerSession) {
    this.session = session;
    this.pendingAnswer = load('aile-oyun:answer:' + session.code, 'session');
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
    this.startedAt = Date.now();
    const { code, player } = this.session;
    this.conn = new RoomConnection(code, 'player:' + player.playerId, null, {
      onMessage: (event, payload) => this.receive(event, payload),
      onPresence: entries => {
        const online = entries.some(e => e.role === 'host');
        if (online !== this.hostOnline) {
          this.hostOnline = online;
          this.emit();
        }
        if (online && !this.state && !this.error) this.join();
      },
      onStatus: status => {
        this.status = status;
        this.emit();
      },
      onSubscribed: () => {
        this.tracked = false;
        if (this.state && this.state.players.some(p => p.playerId === player.playerId)) {
          this.track();
          this.request();
        } else {
          this.join();
        }
      },
    });
    this.timer = window.setInterval(() => this.tick(), 1000);
    document.addEventListener('visibilitychange', this.resume);
    window.addEventListener('online', this.resume);
  }

  dispose() {
    window.clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.resume);
    window.removeEventListener('online', this.resume);
    this.conn?.close();
    this.conn = null;
  }

  private resume = () => {
    if (document.visibilityState === 'visible' && !this.error) {
      if (this.state) this.request();
      else this.join();
    }
  };

  private join() {
    if (this.error) return;
    this.lastRequest = Date.now();
    this.conn?.send('player_join', { player: this.session.player });
  }

  request() {
    this.lastRequest = Date.now();
    this.conn?.send('request_state', { playerId: this.session.player.playerId });
  }

  private track() {
    const p = this.state?.players.find(x => x.playerId === this.session.player.playerId) ?? this.session.player;
    this.conn?.track({
      role: 'player', playerId: p.playerId, name: p.name, avatar: p.avatar, joinedAt: p.joinedAt,
    });
    this.tracked = true;
  }

  private fail(reason: string) {
    this.error = reason;
    this.conn?.untrack();
    save(playerKey(this.session.code), null);
    this.emit();
  }

  private receive(event: string, payload: any) {
    if (!payload || this.error) return;
    const id = this.session.player.playerId;
    if (event === 'join_rejected' && payload.playerId === id) {
      this.fail(String(payload.reason || 'Odaya katılamadın.'));
      return;
    }
    if (event === 'player_removed' && payload.playerId === id) {
      this.fail('Ev sahibi seni odadan çıkardı.');
      return;
    }
    if (event === 'draw_stroke' || event === 'draw_undo' || event === 'draw_clear') {
      const current = this.state;
      const p = current?.party;
      if (!current || !p || p.stage !== 'drawing' || payload.roundId !== current.roundId || payload.playerId !== p.drawerId) return;
      let strokes = p.strokes;
      if (event === 'draw_stroke' && Array.isArray(payload.segments)) {
        for (const seg of payload.segments) if (validSegment(seg)) strokes = applySegment(strokes, seg);
      } else if (event === 'draw_undo') {
        strokes = typeof payload.strokeId === 'string' ? strokes.filter(st => st.id !== payload.strokeId) : strokes.slice(0, -1);
      } else if (event === 'draw_clear') {
        strokes = [];
      }
      this.state = { ...current, party: { ...p, strokes, drawVersion: p.drawVersion + 1 } };
      this.emit();
      return;
    }

    if (event === 'lingo_draft') {
      if (this.state) {
        const next = applyLingoDraft(this.state, payload);
        if (next !== this.state) {
          this.state = next;
          this.emit();
        }
      }
      return;
    }

    if (event !== 'state_sync' || payload.code !== this.session.code) return;

    const next = payload as GameState & { hostId: string };
    if (this.state && this.hostId === next.hostId && next.seq < this.state.seq) return;
    this.hostId = next.hostId;
    this.offset = next.sentAt - Date.now();
    this.lastReceived = Date.now();
    this.hostOnline = true;

    if (next.phase === 'closed') {
      this.state = next;
      this.fail('Ev sahibi odayı kapattı. Birlikte oynamak çok güzeldi!');
      return;
    }

    const member = next.players.some(p => p.playerId === id);
    if (!member) {
      if (this.state) {
        this.fail('Odada artık yer almıyorsun. Yeniden katılabilirsin.');
      }
      return;
    }

    // Preserve a newer live draft that arrived directly before this snapshot.
    const oldTurn = this.state?.words?.turn;
    const newTurn = next.words?.turn;
    if (this.state && this.state.roundId === next.roundId && oldTurn && newTurn &&
        this.state.words?.stage === 'playing' && next.words?.stage === 'playing' &&
        oldTurn.playerId === newTurn.playerId && oldTurn.draftSeq > newTurn.draftSeq &&
        this.state.words.lingo[oldTurn.playerId]?.guesses.length === next.words.lingo[newTurn.playerId]?.guesses.length) {
      this.state = { ...next, words: { ...next.words, turn: { ...newTurn, draft: oldTurn.draft, draftSeq: oldTurn.draftSeq } } };
    } else {
      this.state = next;
    }
    if (!this.tracked) this.track();

    if (this.pendingAnswer) {
      if (this.pendingAnswer.roundId !== next.roundId) {
        this.pendingAnswer = null;
        save('aile-oyun:answer:' + this.session.code, null, 'session');
      } else if (next.phase === 'question' && next.answered[id] === undefined) {
        // Retry if the original answer was lost during a reconnect.
      }
    }
    this.emit();
  }

  private tick() {
    if (this.error) return;
    const now = Date.now();
    if (!this.state) {
      if (now - this.startedAt > 12000) {
        this.fail('Oda bulunamadı. Büyük ekrandaki kodu kontrol edip tekrar dene.');
        return;
      }
      if (now - this.lastRequest > 2000) this.join();
      return;
    }
    if (this.state.phase === 'closed') return;

    const id = this.session.player.playerId;
    if (this.pendingAnswer && this.state.phase === 'question' &&
        this.pendingAnswer.roundId === this.state.roundId &&
        this.state.answered[id] === undefined) {
      this.conn?.send('player_answer', {
        playerId: id, roundId: this.pendingAnswer.roundId, choice: this.pendingAnswer.choice,
      });
    }
    if (now - this.lastReceived > 15000 && now - this.lastRequest > 5000) {
      this.request();
    }
  }

  answer(choice: number) {
    const s = this.state;
    if (!s || s.phase !== 'question') return;
    const id = this.session.player.playerId;
    if (!s.participants.includes(id) || s.answered[id] !== undefined) return;
    if (this.pendingAnswer?.roundId === s.roundId) return;
    this.pendingAnswer = { roundId: s.roundId, choice };
    save('aile-oyun:answer:' + this.session.code, this.pendingAnswer, 'session');
    this.conn?.send('player_answer', { playerId: id, roundId: s.roundId, choice });
    try { navigator.vibrate?.(35); } catch { /* optional */ }
    this.emit();
  }

  sendGame(event: string, data: Record<string, unknown> = {}): boolean {
    if (!this.state) return false;
    return this.conn?.send(event, { ...data, playerId: this.session.player.playerId, roundId: this.state.roundId }) ?? false;
  }

  react(emoji: string) {
    this.conn?.send('reaction', { playerId: this.session.player.playerId, emoji });
  }

  leave() {
    this.conn?.send('player_leave', { playerId: this.session.player.playerId });
    this.conn?.untrack();
    save(playerKey(this.session.code), null);
    save('aile-oyun:answer:' + this.session.code, null, 'session');
  }
}
