export const AVATARS = ['🦁', '🚀', '🦊', '🐼', '🦄', '🦖', '⚽', '🎨', '🌟', '🍕', '🐱', '🎮'];
export const REACTIONS = ['👏', '😂', '🔥', '❤️', '🎉', '😮', '😱'];
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PUBLIC_URL = 'https://epehlivan.github.io/aile-oyun/';

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

export function makeCode(): string {
  const values = new Uint32Array(4);
  crypto.getRandomValues(values);
  return Array.from(values, v => CODE_ALPHABET[v % CODE_ALPHABET.length]).join('');
}

export function normalizeCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function isValidCode(value: string): boolean {
  return value.length === 4 && [...value].every(c => CODE_ALPHABET.includes(c));
}

export function shuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function load<T>(key: string, storage: 'local' | 'session' = 'local'): T | null {
  try {
    const s = storage === 'local' ? localStorage : sessionStorage;
    const raw = s.getItem(key);
    return raw ? JSON.parse(raw) as T : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown, storage: 'local' | 'session' = 'local') {
  try {
    const s = storage === 'local' ? localStorage : sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

export function formatScore(n: number): string {
  return n.toLocaleString('tr-TR');
}

export function joinUrl(code: string): string {
  return PUBLIC_URL + '?room=' + encodeURIComponent(code);
}
