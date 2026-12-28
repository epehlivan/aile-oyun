import { shuffle } from '../../lib/utils';
import { getUsedIds, pickUnusedItems } from '../../lib/usedPool';
import type { GameEngine, Player, Settings } from '../types';
import { questions, type CategoryId, type Difficulty, type Question } from './questions';

export const categories: { id: CategoryId | 'mixed'; label: string; emoji: string }[] = [
  { id: 'mixed', label: 'Karışık', emoji: '🎲' },
  { id: 'nature', label: 'Hayvanlar & Doğa', emoji: '🌿' },
  { id: 'science', label: 'Bilim & Uzay', emoji: '🚀' },
  { id: 'general', label: 'Genel Kültür', emoji: '🌍' },
  { id: 'geography', label: 'Türkiye & Coğrafya', emoji: '🗺️' },
  { id: 'history', label: 'Tarih & Kültür', emoji: '🏛️' },
  { id: 'kids', label: 'Çocuklar & Çizgi Film', emoji: '🧸' },
  { id: 'daily', label: 'Spor & Günlük Hayat', emoji: '⚽' },
];

export const levels: { id: Settings['level']; label: string; description: string; emoji: string }[] = [
  { id: 'family', label: 'Aile Karışık', description: 'Herkese göre', emoji: '👨‍👩‍👧' },
  { id: 'kids', label: 'Çocuk Dostu', description: '8+ yaş için ideal', emoji: '🎈' },
  { id: 'hard', label: 'Zorlu', description: 'Bilgi ustalarına', emoji: '🧠' },
];

export function categoryInfo(id: CategoryId | 'mixed') {
  return categories.find(c => c.id === id) ?? categories[0];
}

export function difficultyLabel(d: Difficulty) {
  return d === 'easy' ? 'Kolay' : d === 'medium' ? 'Orta' : 'Zor';
}

function priority(q: Question, level: Settings['level']): number {
  if (level === 'kids') return q.difficulty === 'easy' ? 0 : q.difficulty === 'medium' ? 1 : 2;
  if (level === 'hard') return q.difficulty === 'hard' ? 0 : q.difficulty === 'medium' ? 1 : 2;
  return 0;
}

export const quizEngine: GameEngine = {
  prepareMs: 3000,
  answerMs: 20000,
  prepare(settings, seen) {
    const pool = questions.filter(q => settings.category === 'mixed' || q.category === settings.category);
    return shuffle(selectQuiz(pool, settings, seen)).map(shuffledQuestion);
  },
};

function shuffledQuestion(q: Question): Question {
  const correctText = q.options[q.correct];
  const options = shuffle(q.options) as Question['options'];
  return { ...q, options, correct: options.indexOf(correctText) };
}

function selectQuiz(pool: Question[], settings: Settings, excluded: string[]): Question[] {
  const used = getUsedIds('quiz');
  const exclude = new Set(excluded);
  const selected: Question[] = [];
  const counts: Record<string, number> = {};
  const remaining = shuffle(pool);
  while (selected.length < settings.count && remaining.length) {
    let best = -1;
    let bestScore: number[] | null = null;
    for (let i = 0; i < remaining.length; i++) {
      const q = remaining[i];
      const score = [
        Number(exclude.has(q.id)),
        Number(used.has(q.id)),
        priority(q, settings.level),
        settings.category === 'mixed' ? (counts[q.category] ?? 0) : 0,
      ];
      if (!bestScore || compare(score, bestScore) < 0) {
        best = i;
        bestScore = score;
      }
    }
    const [q] = remaining.splice(best, 1);
    counts[q.category] = (counts[q.category] ?? 0) + 1;
    selected.push(q);
  }
  return selected;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function drawQuizQuestion(settings: Settings, excluded: string[]): Question | undefined {
  const pool = questions.filter(q => settings.category === 'mixed' || q.category === settings.category);
  const used = getUsedIds('quiz');
  const exclude = new Set(excluded);
  const available = pool.filter(q => !exclude.has(q.id));
  const candidates = available.length ? available : pool;
  const fresh = candidates.filter(q => !used.has(q.id));
  const source = fresh.length ? fresh : candidates;
  const picked = pickUnusedItems('quiz', source, q => q.id, 1, { priority: q => priority(q, settings.level) }).picked[0];
  return picked ? shuffledQuestion(picked) : undefined;
}

export function scoreAnswer(correct: boolean, elapsed: number, duration: number, previousStreak: number) {
  if (!correct) return { base: 0, bonus: 0, points: 0, streak: 0 };
  const ratio = Math.max(0, Math.min(1, elapsed / duration));
  const base = Math.round(1000 - 500 * ratio);
  const streak = previousStreak + 1;
  const bonus = streak >= 2 ? Math.min(300, (streak - 1) * 100) : 0;
  return { base, bonus, points: base + bonus, streak };
}

export function sortedPlayers(players: Player[]): Player[] {
  return [...players].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
}

export function rankOf(players: Player[], playerId: string): number {
  const p = players.find(x => x.playerId === playerId);
  if (!p) return 0;
  return 1 + players.filter(x => x.score > p.score).length;
}

export function resetPlayer(p: Player): Player {
  return { ...p, score: 0, streak: 0, bestStreak: 0, correctCount: 0, correctTime: 0, fastest: null };
}

export interface Award {
  emoji: string;
  title: string;
  player: Player;
  detail: string;
}

export function awardsFor(players: Player[]): Award[] {
  const awards: Award[] = [];
  const fast = players.filter(p => p.correctCount > 0)
    .sort((a, b) => a.correctTime / a.correctCount - b.correctTime / b.correctCount)[0];
  if (fast) awards.push({
    emoji: '⚡', title: 'En Hızlı Parmak', player: fast,
    detail: 'Ortalama ' + (fast.correctTime / fast.correctCount / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' sn',
  });
  const streak = [...players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (streak && streak.bestStreak > 0) awards.push({
    emoji: '🔥', title: 'Seri Ustası', player: streak, detail: streak.bestStreak + ' doğru cevap üst üste',
  });
  const knowledgeable = [...players].sort((a, b) => b.correctCount - a.correctCount)[0];
  if (knowledgeable && knowledgeable.correctCount > 0) awards.push({
    emoji: '🧠', title: 'Bilgi Küpü', player: knowledgeable, detail: knowledgeable.correctCount + ' doğru cevap',
  });
  return awards;
}
