import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';
export type Payload = Record<string, unknown>;

export interface PresenceEntry {
  role: 'host' | 'player';
  playerId?: string;
  name?: string;
  avatar?: string;
  joinedAt?: number;
  hostId?: string;
}

export interface ConnectionHandlers {
  onMessage: (event: string, payload: any) => void;
  onPresence: (entries: PresenceEntry[]) => void;
  onStatus: (status: ConnectionStatus) => void;
  onSubscribed: () => void;
}

const pending = new Map<string, Promise<unknown>>();

export class RoomConnection {
  private channel: RealtimeChannel | null = null;
  private disposed = false;
  private connected = false;
  private presence: PresenceEntry | null;
  private topic: string;
  private ready: Promise<void>;

  constructor(code: string, key: string, presence: PresenceEntry | null, handlers: ConnectionHandlers) {
    this.topic = 'room:' + code;
    this.presence = presence;
    const previous = pending.get(this.topic) ?? Promise.resolve();
    this.ready = previous.catch(() => undefined).then(() => {
      if (this.disposed) return;
      const ch = supabase.channel(this.topic, {
        config: { broadcast: { self: false, ack: false }, presence: { key } },
      });
      this.channel = ch;
      ch.on('broadcast', { event: '*' }, (msg: { event: string; payload: unknown }) => {
        if (!this.disposed) handlers.onMessage(msg.event, msg.payload);
      });
      ch.on('presence', { event: 'sync' }, () => {
        if (this.disposed) return;
        const state = ch.presenceState<PresenceEntry>();
        handlers.onPresence(Object.values(state).flat());
      });
      ch.subscribe((status) => {
        if (this.disposed) return;
        if (status === 'SUBSCRIBED') {
          this.connected = true;
          handlers.onStatus('connected');
          if (this.presence) void ch.track(this.presence);
          handlers.onSubscribed();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.connected = false;
          handlers.onStatus('disconnected');
        }
      });
    });
  }

  isConnected() {
    return this.connected && !this.disposed;
  }

  send(event: string, payload: unknown) {
    if (!this.channel || !this.isConnected()) return false;
    void this.channel.send({ type: 'broadcast', event, payload }).catch(() => undefined);
    return true;
  }

  track(presence: PresenceEntry) {
    this.presence = presence;
    if (this.channel && this.isConnected()) void this.channel.track(presence);
  }

  untrack() {
    this.presence = null;
    if (this.channel && this.isConnected()) void this.channel.untrack();
  }

  close() {
    if (this.disposed) return;
    this.disposed = true;
    this.connected = false;
    const removal = this.ready.catch(() => undefined).then(async () => {
      if (this.channel) {
        await supabase.removeChannel(this.channel);
        this.channel = null;
      }
    });
    pending.set(this.topic, removal);
    void removal.finally(() => {
      if (pending.get(this.topic) === removal) pending.delete(this.topic);
    }).catch(() => undefined);
  }
}
