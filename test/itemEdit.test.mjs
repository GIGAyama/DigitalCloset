/**
 * 登録した服を直すときの計算（src/lib/itemEdit.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changes, closest, follow, lacks, refit, toForm, toValue, typed } from '../src/lib/itemEdit.js';
import { tidyItem } from '../src/lib/items.js';
import { describe, reading } from '../src/ai/advice.js';

const CATEGORIES = ['トップス', 'ボトムス', '靴', 'その他'];
const COLORS = ['ホワイト', 'ネイビー', 'グレー', 'レッド'];
const item = (more = {}) => tidyItem({ id: 'a', name: '白いシャツ', category: 'トップス', color: 'ホワイト', seasons: ['春', '夏'], price: 3990, purchaseYear: '2024', imageUrl: 'data:,', createdAt: new Date(2024, 5, 1).getTime(), ...more });

test('変えた項目だけを保存する', () => {
  const a = item({ memo: '大事' });
  assert.deepEqual(changes(a, toForm(a)), {}, '何も変えていない');
  assert.deepEqual(typed(toForm(a), toForm(a)), {});
  assert.deepEqual(changes(a, { ...toForm(a), color: 'グレー', price: '5,500円' }), { color: 'グレー', price: 5500 });
  assert.deepEqual(changes(a, { ...toForm(a), price: '3,990', purchaseYear: '令和6年' }), {}, '書き方だけのちがいは、保存しない');
  assert.deepEqual(changes(item({ size: '26.5' }), { size: '２６.５' }), {}, '全角で打ったサイズも、同じサイズ');
  assert.deepEqual(typed(toForm(a), { ...toForm(a), price: '3,990' }), { price: '3,990' }, '打ちかけは、打ったまま残す');
  assert.deepEqual(changes(a, { ...toForm(a), seasons: [], price: '', memo: '' }), { seasons: [], price: null, memo: '' }, '消したことも、変えたこと');
  assert.deepEqual(changes(item({ price: null }), { price: '0' }), { price: 0 }, '0 円は、空とはちがう');
  // 入力欄に無い項目（写真・手放した日など）は、値がまざっていても出さない。
  assert.deepEqual(changes(a, { ...toForm(a), imageUrl: 'data:x', disposedAt: 1, createdAt: 5 }), {});
});

test('名前を空にしたら、色とカテゴリの名前になる', () => {
  assert.deepEqual(changes(item(), { ...toForm(item()), name: '  ' }), { name: 'ホワイトのトップス' });
  const blank = item({ name: '', color: '', category: '' });
  assert.equal(blank.name, '名称未設定');
  assert.equal(toForm(blank).name, '', '仮の名前は、打ち直さずに書けるよう空で出す');
  assert.deepEqual(changes(blank, toForm(blank)), {});
  assert.deepEqual(changes(blank, { ...toForm(blank), color: 'グレー' }), { name: 'グレー', color: 'グレー' });
});

test('直している間に服が変わったら、触っていない欄だけを合わせる', () => {
  const was = toForm(item({ name: '', category: '', color: '', seasons: [] }));
  const typed = { ...was, name: '入学式のシャツ', price: '' };
  const now = toForm(item({ name: 'ホワイトのシャツ', memo: 'ほかのタブで書いた' }));
  const next = follow(was, typed, now);
  assert.deepEqual([next.name, next.category, next.color, next.seasons, next.memo], ['入学式のシャツ', 'トップス', 'ホワイト', ['春', '夏'], 'ほかのタブで書いた']);
  assert.equal(next.price, '', '自分で消した欄は、消したまま');
});

test('種類や色を選び直すと、自分で書いた所のほかが、いっしょに直る', () => {
  const look = { types: { tshirt: 0.5, shirt: 0.4, knit: 0.1 }, colors: [{ name: 'ネイビー' }, { name: 'グレー' }], patterns: { solid: 1 }, materials: { cotton: 1 } };
  const seen = reading([look]);
  assert.equal(seen.sure, false);
  const was = describe({ ...seen, type: 'tshirt', color: 'ネイビー' }, CATEGORIES, COLORS);
  assert.equal(was.name, 'ネイビーのTシャツ');
  const made = describe({ ...seen, type: 'shirt', color: 'グレー' }, CATEGORIES, COLORS);
  assert.equal(refit({ ...was }, was, made).name, 'グレーのシャツ');
  const mine = { ...was, name: '体育の日の服', seasons: ['夏'], advice: '' };
  const next = refit(mine, was, made);
  assert.deepEqual(['name' in next, 'seasons' in next, next.color, next.advice], [false, false, 'グレー', made.advice], '書いた名前と季節は残し、空の欄は埋める');
});

test('開き直した服は、選び直したところから', () => {
  const list = ['Tシャツ', 'ポロシャツ'].flatMap((type) => ['オレンジ', '水色'].map((color) => ({ type, color, made: { name: `${color}の${type}`, category: 'トップス', color, seasons: ['夏'], advice: '' } })));
  const at = (more) => { const { type, color } = closest(item({ seasons: ['夏'], ...more }), list); return [type, color]; };
  assert.deepEqual(at({ name: '水色のポロシャツ', color: '水色' }), ['ポロシャツ', '水色'], '選んだとおり');
  assert.deepEqual(at({ name: '運動会の服', color: '水色' }), ['Tシャツ', '水色'], '名前を自分で書いた服は、色から');
  assert.deepEqual(at({ name: '', category: '', color: '' }), ['Tシャツ', 'オレンジ'], 'まだ空の服は、AI の見立ての順');
});

test('まとめて入れる: まだ入っていないかの見分けと、打った文字の読み方', () => {
  assert.deepEqual([lacks(item({ price: null }), 'price'), lacks(item({ price: 0 }), 'price'), lacks(item(), 'price')], [true, false, false]);
  assert.deepEqual([lacks(item({ purchaseYear: '' }), 'purchaseYear'), lacks(item(), 'purchaseYear'), lacks(item(), 'size'), lacks(item({ size: 'M' }), 'size')], [true, false, true, false]);
  assert.deepEqual(['1万2000', '３９９０', '0', '', '  ', 'あとで'].map((s) => toValue('price', s, item())), [12000, 3990, 0, null, null, null]);
  assert.deepEqual(['24', '令和元年', '去年', '', 'ずっと前'].map((s) => toValue('purchaseYear', s, item())), ['2024', '2019', '2023', '', '']);
  assert.deepEqual([' M ', '', '26.5'].map((s) => toValue('size', s, item())), ['M', '', '26.5']);
});
