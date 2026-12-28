import type { GameEngine } from './types';
import { quizEngine } from './quiz/engine';
import { questions } from './quiz/questions';
import { drawWords, emojiPuzzles, spyWords } from './party/content';

export interface GameDefinition {
  id: string;
  title: string;
  description: string;
  emoji: string;
  decorations: string[];
  theme: 'violet' | 'pink' | 'cyan' | 'orange';
  available: boolean;
  players: string;
  duration: string;
  engine?: GameEngine;
}

// Yeni oyunlar aynı oda ve lobi sistemine bu kayıt üzerinden eklenir.
export const games: GameDefinition[] = [
  {
    id: 'quiz',
    title: 'Hızlı Bilgi Yarışması',
    description: 'Bilgini konuştur, hızlı cevapla, puanları topla! Küçük büyük herkes için rengârenk bir yarış.',
    emoji: '🧠',
    decorations: ['⚡', '🏆', '💡'],
    theme: 'violet',
    available: true,
    players: '1–16 oyuncu',
    duration: questions.length + ' eğlenceli soru',
    engine: quizEngine,
  },
  {
    id: 'draw',
    title: 'Çiz ve Tahmin Et',
    description: 'Telefonunda çiz, büyük ekranda herkes tahmin etsin. Sanat yeteneği şart değil!',
    emoji: '🎨',
    decorations: ['🖌️', '🌈'],
    theme: 'pink',
    available: true,
    players: '2–16 oyuncu',
    duration: drawWords.length + ' çizilecek kelime',
  },
  {
    id: 'emoji',
    title: 'Kelime & Emoji Tahmin',
    description: 'Emojilerin anlattığı kelimeyi çöz. İlk bilen puanı kapar!',
    emoji: '🧩',
    decorations: ['🎬', '💬'],
    theme: 'cyan',
    available: true,
    players: '1+ oyuncu',
    duration: emojiPuzzles.length + ' emoji bulmacası',
  },
  {
    id: 'agent',
    title: 'Ajan Kim?',
    description: 'Herkes gizli kelimeyi biliyor, biri hariç. Aranızdaki ajanı bulabilecek misiniz?',
    emoji: '🕵️',
    decorations: ['🔍', '🎭'],
    theme: 'orange',
    available: true,
    players: '3+ oyuncu',
    duration: spyWords.length + ' gizli kelime',
  },
];

export function getGame(id: string): GameDefinition {
  return games.find(g => g.id === id) ?? games[0];
}
