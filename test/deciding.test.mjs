import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judgePurchase, priceInText } from '../src/ai/advice.js';
import { similarity } from '../src/ai/similarity.js';
import { alikeIn, askDay, daysLeft, noteForAi, priceInNote, readAnswer, sentences } from '../src/lib/deciding.js';
import { tidyItem, wearStats } from '../src/lib/items.js';
import { isDue, tidyWish } from '../src/lib/wishes.js';

const labels = JSON.parse(readFileSync(new URL('../src/ai/labels.json', import.meta.url), 'utf8'));
const NOW = new Date(2026, 0, 15);
const seen = (type, color) => ({
  vec: Int8Array.from({ length: 512 }, (_, i) => Math.round(100 * Math.sin(i))),
  types: Object.fromEntries(labels.types.map((t) => [t, t === type ? 0.9 : 0.1 / 39])),
  patterns: Object.fromEntries(labels.patterns.map((p) => [p, p === 'solid' ? 0.9 : 0.01])), materials: { cotton: 1 }, colors: [{ name: color, score: 1 }],
});
const item = (id, name, category, color, more = {}) => tidyItem({ id, name, category, color, seasons: ['春', '秋', '冬'], createdAt: 1, ...more });
const CLOSET = [
  item('t1', '黒のニット', 'トップス', 'ブラック', { price: 5000, size: 'M' }), item('t2', '白いシャツ', 'トップス', 'ホワイト'), item('t3', '水色のシャツ', 'トップス', 'ブルー'), item('t4', '赤いパーカー', 'トップス', 'レッド'),
  item('b1', '黒のスラックス', 'ボトムス', 'ブラック'), item('b2', 'ベージュのチノパンツ', 'ボトムス', 'ベージュ'), item('b3', 'ジーンズ', 'ボトムス', 'ブルー'),
  item('o1', 'グレーのコート', 'アウター', 'グレー'), item('s1', '革靴', '靴', 'ブラック'), item('s2', '白いスニーカー', '靴', 'ホワイト'),
];
const judge = (type, color, more = {}) => judgePurchase({ look: seen(type, color), items: CLOSET, looks: new Map(), similarity, wears: wearStats([{ id: 'l', itemId: 't1', date: '2026-01-10', createdAt: 1 }], CLOSET, '2026-01-15'), now: NOW, ...more });

test('買うか迷う服の答えを、結論・理由・よいところ・目安に分ける', () => {
  const r = judge('knit', 'ブラック', { page: { isPage: true, name: 'メリノニット', price: 4990, brand: 'UNIQLO' } });
  const a = readAnswer(r.text);
  assert.deepEqual(a.lead, ['「メリノニット」（¥4,990）のページですね。']);
  assert.equal(a.verdict[0], '見送るのがおすすめです。');
  assert.ok(a.bad.some((s) => s === '「黒のニット」と、種類や色がよく似ています。'));
  assert.ok(a.good.some((s) => s.startsWith('たとえば')));
  // 1回あたりの金額は画面で出すので、目安の文からはのぞく。ほかの目安は残る
  assert.match(r.text, /¥4,990なら、30回着て1回あたり¥166です。/);
  assert.ok(a.facts.length && !a.facts.some((s) => /1回あたり/.test(s)));
  assert.ok(a.facts.some((s) => /サイズは、Mが1着です。/.test(s)));
  // のぞいたもの以外は、1 文も落とさない
  const kept = [...a.lead, ...a.good, ...a.bad, ...a.facts, ...a.verdict];
  assert.equal(kept.length, sentences(r.text.replace(/【.+】/g, '')).length - 1);
});

test('よく似た手持ちを、答えの文から見つける', () => {
  const r = judge('knit', 'ブラック');
  assert.deepEqual(alikeIn(r.text, CLOSET).map((i) => i.id), r.alike.slice(0, 3));
  assert.deepEqual(alikeIn('「黒のニット」とよく似ています。', CLOSET).map((i) => i.id), ['t1']);
  // 名前が出てきても、似ているとは書いていない文からは拾わない
  assert.deepEqual(alikeIn('たとえば「ジーンズ」、「革靴」と合わせられます。', CLOSET), []);
  assert.deepEqual(alikeIn('「手放した服」とよく似ています。', CLOSET), []);
  assert.deepEqual(alikeIn('', CLOSET), []);
});

test('見出しの無い文も、落とさずに出す', () => {
  assert.deepEqual(readAnswer('「ネイビーのジャケット」とよく似ています。まず着てみましょう。').lead, ['「ネイビーのジャケット」とよく似ています。', 'まず着てみましょう。']);
  assert.deepEqual(readAnswer(''), { lead: [], good: [], bad: [], facts: [], verdict: [] });
  // 名前の中の句点や、閉じていない「 でも切れたり消えたりしない
  assert.deepEqual(sentences('「しろくま。の服」が合います。「閉じていない。おわり'), ['「しろくま。の服」が合います。', '「閉じていない。', 'おわり']);
});

test('ひとことに書いた値段を読む', () => {
  const cases = [['12,800円', 12800], ['¥12800 仕事用に', 12800], ['セールで９，９００円', 9900], ['1.5万円', 15000], ['1万2千円くらい', 12000], ['3千円', 3000], ['12800', 12800], ['12800 仕事用に', 12800], ['12,800、来週まで', 12800],
    ['仕事用に', null], ['', null], ['2026 春の新作', null], ['30回は着たい', null], ['綿100%', null], ['Lサイズ 175cm', null], ['25cmの靴', null],
    ['予算1万円', null], ['予算は2万円くらい', null], ['3万円以下ならほしい', null], ['1万円くらいまで', null], ['12,800円。予算は1万円', 12800], ['12,800円、春まで着たい', 12800]];
  for (const [note, want] of cases) assert.equal(priceInNote(note), want, note);
});

test('AI に渡すひとことは、AI が読める形の値段になる', () => {
  for (const [note, want] of [['1.5万円、仕事用に', 15000], ['1万2000円', 12000], ['12800', 12800], ['¥9,900', 9900]]) assert.equal(priceInText(noteForAi(note)), want, note);
  assert.equal(noteForAi('仕事用に'), '仕事用に');
});

test('聞く日は、7 日後の朝から', () => {
  const now = new Date(2026, 11, 31, 21, 30);
  const askAt = askDay(now);
  assert.equal(new Date(askAt).toString(), new Date(2027, 0, 7).toString());
  const wish = tidyWish({ id: 'w', state: 'thinking', askAt });
  assert.ok(!isDue(wish, new Date(2027, 0, 6, 23, 59).getTime()));
  assert.ok(isDue(wish, new Date(2027, 0, 7, 6, 0).getTime()), '夜に入れたものも、7 日後の朝には聞く');
  assert.equal(daysLeft(askAt, '2026-12-31'), 7);
  assert.equal(daysLeft(askAt, '2027-01-06'), 1);
});
