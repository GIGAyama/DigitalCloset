/**
 * 登録しようとしている服の計算（src/lib/newItem.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankItem, coverOf, firstState, fromWish, isEnough, isUntouched, makeRoom, nameOf, newPhoto, readingOrder, toDraft, toItems, toSave, urlOf, wayOf, withShots, withoutMade } from '../src/lib/newItem.js';
import { fillBlank } from '../src/lib/items.js';
import { tidyWish } from '../src/lib/wishes.js';

const YEAR = String(new Date().getFullYear());
const shot = (id, more = {}) => ({ ...newPhoto({ image: `${id}.jpg`, source: `${id}の元` }), id, ...more });

test('購入年には、登録した年を入れておく（1着でも、まとめてでも、考え中のものからでも）', () => {
  assert.equal(blankItem().purchaseYear, YEAR);
  assert.equal(fromWish(tidyWish({ id: 'w', name: 'コート' })).purchaseYear, YEAR);
  assert.equal(firstState(null, null).value.purchaseYear, YEAR);
  assert.deepEqual(toItems([shot('a'), shot('b')]).map((i) => i.purchaseYear), [YEAR, YEAR]);
  assert.equal(toItems([shot('a')], { year: '2019' })[0].purchaseYear, '2019');
  assert.equal(toItems([shot('a')], { year: '' })[0].purchaseYear, '', '「分からない」を選んだときは、空のまま');
});

test('一覧に使う写真は、選んだもの。選んでいなければ、服の写っている最初の1枚', () => {
  const list = [shot('label', { kind: 'text' }), shot('front', { kind: 'plain' }), shot('back')];
  assert.equal(coverOf(list).id, 'front');
  assert.equal(coverOf(list, 'back').id, 'back');
  assert.equal(coverOf(list, 'もう外した写真').id, 'front');
  assert.equal(coverOf([list[0]]).id, 'label', '品質表示しか無ければ、それを使う');
  assert.equal(coverOf([]), null);
});

test('商品ページの写真は、一覧には服だけ、2枚目からは元の画面。選べば変えられる', () => {
  const page = shot('p', { kind: 'page', crop: '服だけ.jpg' });
  assert.deepEqual([urlOf(page, true), urlOf(page, false)], ['服だけ.jpg', 'p.jpg']);
  assert.deepEqual([wayOf({ ...page, use: 'image' }, true), wayOf({ ...page, use: 'crop' }, false)], ['image', 'crop']);
  assert.equal(urlOf({ ...page, own: '自分で.jpg', use: 'own' }, true), '自分で.jpg');
  assert.equal(wayOf({ ...page, use: 'own' }, true), 'image', '切り抜いたものが無いのに、空の写真にしない');
  assert.equal(wayOf(shot('n'), true), 'image');
});

test('登録する写真は、一覧の1枚と、残すと決めたもの', () => {
  const list = [shot('label', { kind: 'text' }), shot('front', { kind: 'page', crop: '服.jpg' }), shot('back', { kind: 'plain' })];
  assert.deepEqual(toSave(list, ''), { imageUrl: '服.jpg', photos: ['label.jpg', 'back.jpg'] });
  assert.deepEqual(toSave([{ ...list[0], keep: false }, list[1], list[2]], 'back'), { imageUrl: 'back.jpg', photos: ['front.jpg'] });
  assert.deepEqual(toSave([{ ...list[1], keep: false }], ''), { imageUrl: '服.jpg', photos: [] }, '一覧に使う写真は、残さない印があっても登録する');
  assert.deepEqual(toSave([], ''), { imageUrl: '', photos: [] });
});

test('AI には、一覧の写真 → まだ読んでいない写真 の順に読ませ、答えは読ませた写真に付ける', () => {
  const list = [shot('a', { kind: 'plain' }), shot('b', { kind: 'text' }), shot('c'), shot('d')];
  const order = readingOrder(list, 'b').map((p) => p.id);
  assert.deepEqual(order, ['b', 'c', 'd', 'a']);
  const seen = withShots(list, order, [{ kind: 'text', image: null }, { kind: 'page', image: '切り抜き.jpg' }]);
  assert.deepEqual(seen.map((p) => [p.id, p.kind, p.crop]), [['a', 'plain', null], ['b', 'text', null], ['c', 'page', '切り抜き.jpg'], ['d', '', null]]);
  assert.deepEqual(readingOrder([], ''), []);
});

test('何も書いていないか・何の服か分かるところまで書いたか', () => {
  assert.equal(isUntouched(blankItem()), true);
  assert.equal(isUntouched({ ...blankItem(), purchaseYear: '2019' }), true, 'はじめから入っている年を直しただけでは、書いたことにしない');
  assert.equal(isUntouched({ ...blankItem(), seasons: ['春'] }), false);
  assert.equal(isUntouched({ ...blankItem(), price: 0 }), false);
  assert.equal(isUntouched({ ...blankItem(), memo: '  ' }), true);
  assert.equal(isEnough({ name: 'シャツ', category: 'トップス', color: 'ホワイト' }), true);
  assert.equal(isEnough({ name: 'シャツ', category: 'トップス', color: '' }), false);
  assert.deepEqual([nameOf({ name: ' シャツ ' }), nameOf({ name: '', color: 'ホワイト', category: 'トップス' }), nameOf({ name: '' })], ['シャツ', 'ホワイトのトップス', '']);
  assert.equal(nameOf({ name: 'あ'.repeat(20) }), 'あ'.repeat(20));
  assert.equal(nameOf({ name: '𠮷'.repeat(21) }), `${'𠮷'.repeat(20)}…`, '2 つで 1 字になる文字を、半分に切らない');
});

test('考え中のものから、名前・値段・メモ・写真を入れる。買って登録したものは、もう入れない', () => {
  const wish = tidyWish({ id: 'w1', name: 'コート', brand: 'UNIQLO', price: 24800, note: '仕事用', imageUrl: 'coat.jpg' });
  const s = firstState(null, wish);
  assert.equal(s.value.brand, 'UNIQLO');
  assert.deepEqual([s.step, s.wish, s.value.name, s.value.price, s.value.memo, s.photos.map((p) => p.image), s.resumed], ['one', 'w1', 'コート', 24800, '仕事用', ['coat.jpg'], false]);
  assert.equal(fromWish(tidyWish({ id: 'w2' })).name, '', '名前を書かずに入れたものは、空にしておく');
  assert.equal(fromWish(tidyWish({ id: 'w2' })).price, '');
  assert.equal(firstState(null, { ...wish, state: 'bought' }).step, 'pick');
});

test('写真を足して読みなおすと、自分で直した欄だけが残り、AI が入れた欄は新しい答えになる', () => {
  const first = { name: '白いシャツ', category: 'トップス', seasons: ['春', '秋'] };
  const filled = makeRoom(blankItem(), {}, first);
  assert.deepEqual(filled.made, first);
  const value = { ...fillBlank(filled.value, first).next, category: 'アウター', memo: '自分のメモ' };   // カテゴリだけ自分で直した
  const again = makeRoom(value, filled.made, { name: 'OXFORD SHIRT', category: 'トップス', seasons: ['春', '秋'], price: 3990 });
  const { next, hints } = fillBlank(again.value, { name: 'OXFORD SHIRT', category: 'トップス', seasons: ['春', '秋'], price: 3990 });
  assert.deepEqual([next.name, next.category, next.seasons, next.price, next.memo], ['OXFORD SHIRT', 'アウター', ['春', '秋'], 3990, '自分のメモ']);
  assert.deepEqual(hints, { category: 'トップス' });
  assert.deepEqual([again.made.name, again.made.price], ['OXFORD SHIRT', 3990]);
});

test('写真を選びなおすと、前の写真の答えだけが消える', () => {
  const made = { name: '白いシャツ', color: 'ホワイト', seasons: ['夏'], price: 3990 };
  const mine = withoutMade({ ...blankItem(), ...made, color: 'グレー', memo: 'メモ' }, made);
  assert.deepEqual([mine.name, mine.color, mine.seasons, mine.price, mine.memo, mine.purchaseYear], ['', 'グレー', [], '', 'メモ', YEAR]);
});

test('控えから続きを始める。写真は、一覧に使うものから、入るだけ残す', () => {
  const value = { ...blankItem(), name: '書きかけ' };
  const draft = JSON.parse(JSON.stringify(toDraft({ step: 'one', value, photos: [shot('a', { kind: 'text' }), shot('b')], chosen: '', wish: 'w1' })));
  assert.deepEqual(draft.photos, ['b.jpg', 'a.jpg']);
  const s = firstState(draft, null);
  assert.deepEqual([s.step, s.value.name, s.photos.length, s.list.length, s.wish, s.resumed], ['one', '書きかけ', 2, 0, 'w1', true]);

  const many = firstState({ ...draft, step: 'many', value: blankItem() }, null);
  assert.deepEqual([many.step, many.photos.length, many.list.length], ['many', 0, 2]);
  assert.deepEqual(many.batch, { year: YEAR, read: true });
  assert.deepEqual(firstState({ ...draft, step: 'many', batch: { year: '2020', read: false } }, null).batch, { year: '2020', read: false }, 'まとめて登録で選んだ年と、AIに頼むかも残す');

  assert.deepEqual([draft.lost, s.lost, many.lost], [0, 0, 0]);

  const big = 'x'.repeat(1_000_000);
  const full = toDraft({ step: 'one', value, photos: [1, 2, 3].map((n) => shot(`${n}`, { image: `${n}${big}` })), chosen: '3' });
  assert.equal(full.photos.map((p) => p[0]).join(), '3,1', '置き場所に入らないぶんは、一覧に使う写真を先に残す');
  assert.deepEqual([full.lost, firstState(full, null).lost, firstState({ ...full, step: 'many' }, null).lost], [1, 1, 1], '入らなかった写真があることを、だまっていない');
  assert.ok(JSON.stringify(full).length * 2 < 5 * 1024 * 1024, '1 字を 2 バイトと数える端末でも、書いた文字ごと無くさない');
});

test('こわれた控えや、空の控えでは、はじめの画面から', () => {
  for (const draft of [null, {}, { value: {}, photos: [] }, { value: blankItem(), photos: [], step: 'one' }, { value: null, photos: ['a'] }, { value: {}, photos: 'a' }, 'x', 3]) assert.equal(firstState(draft, null).step, 'pick', JSON.stringify(draft));
  assert.equal(firstState({ value: { name: 'あ' }, photos: [] }, null).step, 'one');
  assert.equal(firstState({ value: {}, photos: [] }, tidyWish({ id: 'w', name: 'コート' })).wish, 'w');
});

test('まとめて登録した服は、AI に読んでもらうか、自分で入れる画面に並ぶ', () => {
  assert.deepEqual(toItems([shot('a')], { year: '2024' }), [{ imageUrl: 'a.jpg', purchaseYear: '2024', todo: 'read' }]);
  assert.deepEqual(toItems([shot('a')], { year: '2024', read: false }), [{ imageUrl: 'a.jpg', purchaseYear: '2024', todo: 'check' }]);
});
