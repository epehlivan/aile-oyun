import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { stripTypeScriptTypes } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      for (const ext of ['.ts', '.tsx']) {
        if (fs.existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.ts')) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      return { format: 'module', source: stripTypeScriptTypes(source), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const load = file => import(pathToFileURL(path.join(root, file)).href);
const readData = id => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', id + '.json'), 'utf8'));
  if (!Array.isArray(data)) throw new Error(id + ': expected a JSON array');
  data.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(id + ': invalid item at ' + i);
  });
  return data;
};
const questions = readData('quiz');
const drawWords = readData('draw');
const emojiPuzzles = readData('emoji');
const spyWords = readData('agent');
const lingoWords = readData('lingo');
const passaClues = readData('passaparola');
const { WHEEL_LETTERS } = await load('src/games/words/passaparolaClues.ts');
const { POOL_TOTALS } = await load('src/games/pools.ts');
const { categories } = await load('src/games/quiz/engine.ts');
const { emojiCategories, spyCategories } = await load('src/games/party/common.ts');

const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };
const normalize = value => String(value ?? '').normalize('NFC').toLocaleLowerCase('tr-TR')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function unique(label, items, get) {
  const seen = new Map();
  for (const item of items) {
    const key = get(item);
    check(nonempty(key), label + ': empty key');
    check(!seen.has(key), label + ': duplicate "' + key + '"');
    seen.set(key, item);
  }
}

const datasets = [
  ['Quiz', questions, 2000, q => q.text],
  ['Draw', drawWords, 2000, w => w.word],
  ['Emoji', emojiPuzzles, 2000, p => p.answer],
  ['Spy', spyWords, 2000, w => w.word],
  ['Lingo', lingoWords, 2000, w => w.word],
  ['Passaparola', passaClues, 2000, c => c.answer],
];

for (const [label, items, minimum, get] of datasets) {
  check(items.length >= minimum, label + ': expected at least ' + minimum + ', got ' + items.length);
  unique(label, items, item => normalize(get(item)));
  if (label !== 'Lingo') unique(label + ' IDs', items, item => item.id);
  console.log(label + ': ' + items.length + ' (minimum ' + minimum + ')');
}

const ids = { Quiz: 'quiz', Draw: 'draw', Emoji: 'emoji', Spy: 'agent', Lingo: 'lingo', Passaparola: 'passaparola' };
for (const [label, items] of datasets) {
  check(POOL_TOTALS[ids[label]] === items.length, label + ': POOL_TOTALS does not match JSON length');
}
console.log('Total: ' + datasets.reduce((sum, d) => sum + d[1].length, 0));

const stringArray = value => Array.isArray(value) && value.every(nonempty);
const quizCategories = new Set(categories.map(c => c.id).filter(id => id !== 'mixed'));
for (const q of questions) {
  check(Array.isArray(q.options) && q.options.length === 4 && q.options.every(nonempty), 'Quiz invalid options: ' + q.text);
  check(new Set(q.options.map(normalize)).size === 4, 'Quiz duplicate options: ' + q.text);
  check(Number.isInteger(q.correct) && q.correct >= 0 && q.correct <= 3, 'Quiz invalid correct index: ' + q.text);
  check(quizCategories.has(q.category), 'Quiz unknown category: ' + q.category);
  check(['easy', 'medium', 'hard'].includes(q.difficulty), 'Quiz invalid difficulty: ' + q.text);
  check(nonempty(q.fact), 'Quiz missing fact: ' + q.text);
}

for (const w of drawWords) {
  check(['easy', 'medium', 'hard'].includes(w.difficulty), 'Draw invalid difficulty: ' + w.word);
  check(nonempty(w.word) && nonempty(w.category) && stringArray(w.aliases), 'Draw invalid data: ' + w.word);
}

const emojiCats = new Set(emojiCategories.map(c => c.id).filter(id => id !== 'mixed'));
unique('Emoji clues', emojiPuzzles, p => p.emojis);
for (const p of emojiPuzzles) {
  check(nonempty(p.emojis) && nonempty(p.hint), 'Emoji missing clue or hint: ' + p.answer);
  check(nonempty(p.answer) && stringArray(p.acceptedAnswers), 'Emoji invalid aliases: ' + p.answer);
  check(emojiCats.has(p.category), 'Emoji unknown category: ' + p.category);
}

const spyCats = new Set(spyCategories.map(c => c.id).filter(id => id !== 'mixed'));
for (const w of spyWords) check(nonempty(w.word) && nonempty(w.category) && spyCats.has(w.category), 'Spy unknown category: ' + w.category);

for (const w of lingoWords) {
  const upper = String(w.word ?? '').normalize('NFC').toLocaleUpperCase('tr-TR');
  check(Array.from(upper).length === 5 && /^[ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ]{5}$/u.test(upper),
    'Lingo invalid word: ' + w.word);
  check(['cocuk', 'aile', 'zor'].includes(w.tag), 'Lingo invalid level: ' + w.word);
}

check(WHEEL_LETTERS.length === 26, 'Passaparola must have 26 letters');
unique('Passaparola clues', passaClues, c => normalize(String(c.clue ?? '').replace(/^.*? ile başlar: /u, '')));
for (const c of passaClues) {
  check(['genel', 'cocuk', 'gunluk'].includes(c.set) && stringArray(c.acceptedAnswers), 'Passaparola invalid data: ' + c.answer);
  check(WHEEL_LETTERS.includes(c.letter), 'Passaparola unknown letter: ' + c.letter);
  check(nonempty(c.answer) && Array.from(c.answer.normalize('NFC').toLocaleUpperCase('tr-TR'))[0] === c.letter,
    'Passaparola wrong initial letter: ' + c.letter + ' / ' + c.answer);
  check(nonempty(c.clue) && !c.clue.includes('…'), 'Passaparola invalid clue: ' + c.answer);
}
const perLetter = WHEEL_LETTERS.map(letter => {
  const count = passaClues.filter(c => c.letter === letter).length;
  check(count >= 70, 'Passaparola ' + letter + ': only ' + count + ' clues');
  return letter + ':' + count;
});
console.log('Passaparola per letter: ' + perLetter.join(' '));
const letterCounts = WHEEL_LETTERS.map(letter => passaClues.filter(c => c.letter === letter).length);
check(Math.max(...letterCounts) - Math.min(...letterCounts) <= 1, 'Passaparola letter counts are not balanced');

const distribution = (items, key) => Object.fromEntries(
  [...new Set(items.map(key))].map(k => [k, items.filter(x => key(x) === k).length]),
);
console.log('Quiz categories:', distribution(questions, q => q.category));
console.log('Draw difficulties:', distribution(drawWords, w => w.difficulty));
console.log('Lingo levels:', distribution(lingoWords, w => w.tag));

if (errors.length) {
  console.error(errors.join('\n'));
  console.error('Validation failed: ' + errors.length + ' error(s).');
  process.exit(1);
}
console.log('Validation passed.');
