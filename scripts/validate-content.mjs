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
const halkQuestions = readData('halk');
const { matchHalkAnswer } = await load('src/games/halk/match.ts');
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
  if (label !== 'Lingo') check(POOL_TOTALS[ids[label]] === items.length, label + ': POOL_TOTALS does not match JSON length');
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

// Kelime Avı pools and dictionaries for 4, 6 and 7 letters.
const TR_LETTERS = /^[ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ]+$/u;
for (const length of [4, 6, 7]) {
  const pool = readData('lingo' + length);
  check(pool.length >= 800, 'Lingo ' + length + ' pool too small: ' + pool.length);
  const seen = new Set();
  const letters = new Set();
  for (const w of pool) {
    const upper = String(w.word ?? '').normalize('NFC').toLocaleUpperCase('tr-TR');
    check(upper === w.word, 'Lingo ' + length + ' not upper case: ' + w.word);
    check(Array.from(upper).length === length && TR_LETTERS.test(upper), 'Lingo ' + length + ' invalid word: ' + w.word);
    check(['cocuk', 'aile', 'zor'].includes(w.tag), 'Lingo ' + length + ' invalid level: ' + w.word);
    check(!seen.has(upper), 'Lingo ' + length + ' duplicate: ' + w.word);
    seen.add(upper);
    letters.add(Array.from(upper)[0]);
  }
  check(!letters.has('Ğ'), 'Lingo ' + length + ' has a word starting with Ğ');
  check(pool.some(w => w.tag === 'zor') && pool.some(w => w.tag !== 'zor'), 'Lingo ' + length + ' missing difficulty levels');
  const dict = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'lingo-dict' + length + '.json'), 'utf8'));
  check(Array.isArray(dict) && dict.length > pool.length, 'Lingo ' + length + ' dictionary invalid');
  const dictSet = new Set(dict);
  check(dictSet.size === dict.length, 'Lingo ' + length + ' dictionary duplicates');
  for (const d of dict) {
    check(typeof d === 'string' && Array.from(d).length === length && TR_LETTERS.test(d) && d === d.toLocaleUpperCase('tr-TR'),
      'Lingo ' + length + ' dictionary invalid word: ' + d);
  }
  for (const w of pool) check(dictSet.has(w.word), 'Lingo ' + length + ' pool word missing from dictionary: ' + w.word);
  console.log('Lingo ' + length + ': ' + pool.length + ' words, dictionary ' + dict.length + ', starting letters ' + letters.size + ' (' + [...letters].sort((a, b) => a.localeCompare(b, 'tr')).join(' ') + ')');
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

const { buildDictionary, buildBoard, toggleCell, letterPool, judgeAnswer, CITY_CATEGORIES, CITY_LETTERS } = await load('src/games/family/cityScoring.ts');
const { createMemoryRound, MEMORY_LEVELS } = await load('src/games/family/memory.ts');
const { MEMORY_ITEMS } = await load('src/games/family/memoryItems.ts');
const cityData = readData('isimsehir');
const cityDict = buildDictionary(cityData);
const cityMin = { isim: 5000, sehir: 81, hayvan: 400, bitki: 300, esya: 600, ulke: 190, meslek: 300, yemek: 300 };
for (const cat of CITY_CATEGORIES) {
  const entry = cityData.find(e => e.id === cat.id);
  check(entry && stringArray(entry.words) && entry.words.length >= cityMin[cat.id], 'İsim Şehir ' + cat.id + ': missing or too small');
}
console.log('İsim Şehir:', cityData.map(e => e.id + ' ' + e.words.length).join(', '));
const defaultCats = ['isim', 'sehir', 'hayvan', 'bitki', 'esya', 'ulke'];
const pool = letterPool(cityDict, defaultCats, 15);
check(pool.length >= 15 && !pool.includes('Ğ') && !CITY_LETTERS.includes('Ğ'), 'İsim Şehir letter pool');
console.log('İsim Şehir letters:', pool.join(' '));
const provinces = 'Adana Adıyaman Afyonkarahisar Ağrı Aksaray Amasya Ankara Antalya Ardahan Artvin Aydın Balıkesir Bartın Batman Bayburt Bilecik Bingöl Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Düzce Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkari Hatay Iğdır Isparta İstanbul İzmir Kahramanmaraş Karabük Karaman Kars Kastamonu Kayseri Kırıkkale Kırklareli Kırşehir Kilis Kocaeli Konya Kütahya Malatya Manisa Mardin Mersin Muğla Muş Nevşehir Niğde Ordu Osmaniye Rize Sakarya Samsun Siirt Sinop Sivas Şanlıurfa Şırnak Tekirdağ Tokat Trabzon Tunceli Uşak Van Yalova Yozgat Zonguldak'.split(' ');
const sehirEntry = cityData.find(e => e.id === 'sehir');
check(provinces.length === 81 && sehirEntry.words.length === 81 && provinces.every(p => sehirEntry.words.includes(p)), 'Şehir must be exactly the 81 provinces');
for (const p of provinces) check(judgeAnswer(cityDict, 'sehir', p, p[0]).valid, 'Şehir rejected: ' + p);
for (const [alias, target] of Object.entries(sehirEntry.aliases ?? {})) {
  const a = judgeAnswer(cityDict, 'sehir', alias, alias[0]);
  check(a.valid && a.key === judgeAnswer(cityDict, 'sehir', target, target[0]).key, 'Şehir alias: ' + alias);
}
check(Object.keys(sehirEntry.aliases ?? {}).length >= 8, 'Şehir aliases missing');
const aliasBoard = buildBoard(cityDict, ['sehir'], 'A', { a: ['Afyon'], b: ['Afyonkarahisar'], c: ['Ankara'] });
check(aliasBoard.totals.a === 5 && aliasBoard.totals.b === 5 && aliasBoard.totals.c === 10, 'Şehir alias scoring');
const urfa = buildBoard(cityDict, ['sehir'], 'Ş', { a: ['Şanlıurfa'], b: ['Urfa'] });
check(urfa.totals.b === 0 && toggleCell(urfa.board, 'b', 0).totals.a === 5, 'Şehir Urfa alias');
for (const w of ['Paris', 'Londra', 'Kadıköy', 'Lefkoşa', 'Lefkoşe', 'Ankaralar', 'Yeni Ankara', 'Ankara şehri']) check(!judgeAnswer(cityDict, 'sehir', w, w[0]).valid, 'Şehir accepted non-province: ' + w);
for (const cats of [defaultCats, CITY_CATEGORIES.map(c => c.id), ['sehir', 'ulke'], ['sehir', 'yemek']]) {
  for (const n of [3, 15]) {
    const p = letterPool(cityDict, cats, n);
    check(p.length >= 15 && p.every(l => provinces.some(x => x[0] === l)), 'Şehir letter pool ' + cats.join(',') + ' ' + p.join(''));
  }
}
const samples = {
  isim: ['Ali', 'ayşe', 'SELiM', 'Eymen', 'Ömer', 'Zeynep', 'Mehmet Ali'],
  sehir: ['Ankara', 'istanbul', 'İzmir', 'Urfa', 'Antep', 'Maraş', 'İçel', 'Afyon', 'İzmit', 'Adapazarı', 'Antakya', 'Çanakkale'],
  hayvan: ['kedi', 'Köpek', 'aslan', 'fil', 'zürafa', 'köpek balığı', 'koyun', 'tavşan'],
  bitki: ['gül', 'elma', 'papatya', 'çam', 'lale', 'domates', 'elma ağacı'],
  esya: ['masa', 'sandalye', 'kalem', 'telefon', 'kitap', 'araba', 'kaşık'],
  ulke: ['Türkiye', 'Almanya', 'Fransa', 'ABD', 'Japonya', 'İtalya'],
};
for (const [cat, words] of Object.entries(samples)) {
  for (const w of words) {
    const first = w.normalize('NFC')[0].toLocaleUpperCase('tr-TR');
    check(judgeAnswer(cityDict, cat, w, first).valid, 'İsim Şehir sample rejected: ' + cat + ' ' + w);
  }
}
const scored = buildBoard(cityDict, ['isim', 'sehir', 'hayvan'], 'K', { a: ['Kemal', 'Konya', ''], b: ['kemal', 'Kars', 'kxyzq'], c: ['Ali', 'konya ', 'Kedi'] });
check(JSON.stringify([scored.totals.a, scored.totals.b, scored.totals.c]) === '[10,15,15]', 'İsim Şehir scoring ' + JSON.stringify(scored.totals));
check(scored.board.c[0].reason === 'letter' && scored.board.b[2].reason === 'unknown' && scored.board.a[2].reason === 'empty', 'İsim Şehir reasons');
const toggled = toggleCell(scored.board, 'b', 2);
check(toggled.totals.b === 25, 'İsim Şehir override');
check(judgeAnswer(cityDict, 'sehir', 'canakkale', 'Ç').valid, 'İsim Şehir ASCII fallback');
check(!judgeAnswer(cityDict, 'hayvan', 'ceylan', 'Ç').valid, 'İsim Şehir wrong letter');

unique('Hafıza items', MEMORY_ITEMS, i => i.id);
unique('Hafıza emoji', MEMORY_ITEMS, i => i.emoji);
unique('Hafıza names', MEMORY_ITEMS, i => normalize(i.name));
for (const level of Object.keys(MEMORY_LEVELS)) {
  for (let n = 0; n < 200; n++) {
    const r = createMemoryRound(level, []);
    const tiles = r.scene.tiles.filter(Boolean);
    check(tiles.length === MEMORY_LEVELS[level].items, 'Hafıza item count ' + level);
    check(r.questions.length === MEMORY_LEVELS[level].questions, 'Hafıza question count ' + level);
    for (const q of r.questions) {
      check(q.options.length === 4 && new Set(q.options.map(o => o.label)).size === 4 && q.correct >= 0 && q.correct < 4, 'Hafıza invalid question ' + q.kind);
    }
  }
}
console.log('Hafıza Ustası: ' + MEMORY_ITEMS.length + ' resim');

// Halk Ne Diyor?
check(halkQuestions.length >= 500, 'Halk Ne Diyor?: expected at least 500, got ' + halkQuestions.length);
unique('Halk IDs', halkQuestions, q => q.id);
unique('Halk questions', halkQuestions, q => normalize(q.q));
for (const q of halkQuestions) {
  check(nonempty(q.q), 'Halk empty question: ' + q.id);
  check(Array.isArray(q.answers) && q.answers.length === 5, 'Halk needs 5 answers: ' + q.id);
  if (!Array.isArray(q.answers)) continue;
  let prev = Infinity, sum = 0;
  const keys = [];
  for (const a of q.answers) {
    check(nonempty(a.text), 'Halk empty answer: ' + q.id);
    check(Number.isInteger(a.points) && a.points > 0, 'Halk invalid points: ' + q.id);
    check(a.points <= prev, 'Halk points not descending: ' + q.id);
    prev = a.points; sum += a.points;
    check(Array.isArray(a.accepted) && a.accepted.every(nonempty), 'Halk invalid accepted list: ' + q.id + ' ' + a.text);
    keys.push(normalize(a.text), ...(Array.isArray(a.accepted) ? a.accepted.map(normalize) : []));
  }
  check(sum <= 100, 'Halk points sum over 100: ' + q.id);
  check(new Set(q.answers.map(a => normalize(a.text))).size === q.answers.length, 'Halk duplicate answers: ' + q.id);
  check(new Set(keys).size === keys.length, 'Halk variant shared between answers: ' + q.id);
  q.answers.forEach((a, i) => {
    check(matchHalkAnswer(a.text, q.answers) === i, 'Halk answer does not match itself: ' + q.id + ' ' + a.text);
    for (const v of a.accepted ?? []) check(matchHalkAnswer(v, q.answers) === i, 'Halk variant mismatch: ' + q.id + ' ' + v + ' -> ' + matchHalkAnswer(v, q.answers));
  });
}
console.log('Halk Ne Diyor?: ' + halkQuestions.length + ' soru');

if (errors.length) {
  console.error(errors.join('\n'));
  console.error('Validation failed: ' + errors.length + ' error(s).');
  process.exit(1);
}
console.log('Validation passed.');
