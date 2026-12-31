/**
 * クローゼットの一覧の計算（src/lib/shelf.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, EMPTY_QUERY, NONE, filterItems, tidyItem, wearStats } from '../src/lib/items.js';
import { choiceText, choicesOf, cleared, clusters, conditions, ending, looksLost, moveTo, phrases, pieces, shouldBackUp, stayCount, tileNote, valuesBefore, wornOn, yearToStart, yearsIn } from '../src/lib/shelf.js';

const DAY = 86400000;
const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 8, 0).getTime();   // 日本の朝 8 時。世界標準時では、まだ 12 月 30 日
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, createdAt: NOW - 200 * DAY, ...more });
const log = (itemId, date) => ({ id: `${itemId}${date}`, itemId, date, createdAt: 0 });

test('カードの 1 行は、並べかえでくらべている値にする', () => {
  const items = [item('a', { brand: 'UNIQLO', category: 'トップス', price: 3990 }), item('b', { category: '靴' }), item('c', { price: 5000 }), item('d', { price: 6000, wornBefore: 20 })];
  const w = wearStats([log('a', '2026-12-30'), log('a', '2026-11-16'), log('a', '2026-11-01'), log('b', '2026-11-16'), log('c', '2027-01-01')], items, TODAY);
  const note = (id, sort, more) => tileNote(items.find((i) => i.id === id), { ...EMPTY_QUERY, sort, ...more }, w, TODAY);
  assert.deepEqual(['a', 'b', 'c'].map((id) => note(id, 'new')), ['UNIQLO', '靴', ''], 'ブランドが無ければカテゴリ');
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => note(id, 'worn_long_ago')), ['きのう', '6週間前', 'まだ着ていない', '着た日の記録なし'], '着る予定だけの服は、まだ着ていない');
  assert.deepEqual(['a', 'c', 'd'].map((id) => note(id, 'wears_many')), ['3回', 'まだ着ていない', '20回']);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => note(id, 'cpw_low')), ['1回 ¥1,330', '値段なし', 'まだ着ていない', '1回 ¥300']);
  assert.deepEqual(['a', 'b'].map((id) => note(id, 'price_high')), ['¥3,990', '値段なし']);
  assert.equal(note('b', 'new', { idle: true }), '6週間前', 'しばらく着ていない服では、いつから着ていないかを出す');
  assert.equal(note('a', 'price_low', { idle: true }), '¥3,990', '値段で並べているときは、値段のほう');
});

test('名前は、言葉の切れ目で折り返す', () => {
  const cut = (name) => phrases(name)?.join('｜') ?? null;
  assert.equal(cut('グリーンの長袖カットソー'), 'グリーンの｜長袖｜カットソー');
  assert.equal(cut('レッドのプリント長袖カットソー'), 'レッドの｜プリント｜長袖｜カットソー');
  assert.equal(cut('イエローのプリントTシャツ'), 'イエローの｜プリント｜Tシャツ');
  assert.equal(cut('グレーのプリントスウェット'), 'グレーの｜プリント｜スウェット');
  assert.equal(cut('黒のポロシャツ'), '黒の｜ポロ｜シャツ');
  assert.equal(cut('ユニクロで買った白いシャツ'), 'ユニクロで｜買った｜白い｜シャツ');
  assert.equal(cut('ワンピース'), 'ワンピース', '言葉そのものは切らない');
  assert.equal(cut("Levi's 501"), "Levi's 501");
  assert.equal(cut('白のオックスフォードシャツ'), null, '切れ目で切ると 3 行になる');
  assert.equal(cut('ネイビーのテーラードジャケット'), null);
  assert.equal(cut('白のノースリーブブラウス'), '白の｜ノースリーブ｜ブラウス');
  assert.equal(cut('名称未設定'), '名称｜未設定', '「名称未設／定」と、1 文字だけを残さない');
  assert.equal(cut(''), '');
  const wide = (name) => phrases(name, 10)?.join('｜') ?? null;
  assert.deepEqual([cut('カーキのマウンテンパーカー'), wide('カーキのマウンテンパーカー'), wide('ネイビーのクルーネックプルオーバーニット')], [null, 'カーキの｜マウンテン｜パーカー', null], '広いカードなら 2 行に入る');
  for (const name of ['母の服（青）', '夏用  帽子 / 紺', 'ｽｰﾂ上下・紺', '\u{1F455}の服', 'むらさき']) assert.equal(phrases(name).join(''), name, '文字が消えたり増えたりしない');
});

test('2 行に入らない長い名前は、カタカナの中でも読める所で分ける', () => {
  const cut = (name) => pieces(name).join('｜');
  assert.equal(cut('白のオックスフォードシャツ'), '白の｜オックス｜フォード｜シャツ');
  assert.equal(cut('黒のタートルネックニット'), '黒の｜タートル｜ネック｜ニット');
  assert.equal(cut('紺のウィンドブレーカー'), '紺の｜ウィンド｜ブレーカー');
  assert.equal(cut('チャコールグレーのカーディガン'), 'チャコール｜グレーの｜カーディガン');
  assert.equal(cut('エアリズムコットンオーバーサイズTシャツ'), 'エアリズム｜コットン｜オーバー｜サイズ｜Tシャツ');
  assert.equal(cut('白のハイネックセーター'), '白の｜ハイネック｜セーター', '1 行に入る短い言葉は切らない');
  assert.equal(cut('White Mountaineering GORE-TEX'), 'White ｜Mountaineering ｜GORE-TEX');
  for (const word of ['ワンピース', 'カーディガン', 'レースのスカート', 'ウールコート', 'スカート', '長袖', "Levi's 501", ' Nike  Air ', '']) assert.equal(pieces(word).join(''), word, '文字が消えたり増えたりしない');
  assert.deepEqual([cut('ストライプ'), cut('グレーディング'), cut('プリーツスカート')], ['ストライプ', 'グレーディング', 'プリーツ｜スカート'], '言葉のはじめや、べつの言葉の途中では切らない');
});

test('途中で折り返す長い言葉は、終わりのひとまとまりを離さない', () => {
  assert.deepEqual(ending('カーディガン'), ['カーディ', 'ガン']);
  assert.deepEqual(ending('ジャケット'), ['ジャ', 'ケット'], '「ット」のように、小さい字では始めない');
  assert.deepEqual(ending('ワンピース'), ['ワン', 'ピース'], '「ー」では始めない');
  assert.deepEqual(ending('イヤリング'), ['イヤ', 'リング'], '「ン」では始めない');
  assert.deepEqual(ending('オックスフォード'), ['オックス', 'フォード']);
  assert.deepEqual([ending('Mountaineering '), ending('JACKET'), ending('GORE-TEX ')], [['Mountaineer', 'ing '], ['JACKET'], ['GORE-TEX ']], '英語は、長い言葉だけ');
  assert.deepEqual(ending('手放した服：スウェットパンツ'), ['手放した服：スウェット', 'パンツ']);
  for (const word of ['スウェット', 'シャツ', 'ストライプの', '長袖', 'Tシャツ', "Levi's 501", '']) assert.deepEqual(ending(word), [word], '短い言葉と、カタカナで終わらない言葉は、そのまま');
});

test('長い言葉のどこで切れても、「ー」や小さい字が行のはじめに来ない', () => {
  assert.deepEqual(clusters('クリスマスツリーモ'), ['クリスマスツ', 'リー', 'モ']);
  assert.deepEqual(clusters('ミリタリーチェスター'), ['ミリタ', 'リー', '', 'チェ', 'ス', 'ター', '']);
  assert.deepEqual(clusters('中学校卒業記念'), ['中学校卒業記念']);
  for (const word of ['ウォッシャブルジャージー', 'ーッン', 'White', '']) assert.equal(clusters(word).join(''), word, '文字が消えたり増えたりしない');
});

test('しぼっている条件を言葉にし、1 つずつ外せる', () => {
  const query = { ...EMPTY_QUERY, text: 'ニット', sort: 'price_low', category: 'トップス', color: NONE, place: NONE, year: '2024', favorite: true, idle: true };
  const list = conditions(query);
  assert.deepEqual(list.map((c) => c.text), ['トップス', '色なし', '手元にある', '2024年', 'お気に入り', 'しばらく着ていない']);
  const after = list.reduce((q, c) => ({ ...q, ...c.off }), query);
  assert.deepEqual(after, { ...EMPTY_QUERY, text: 'ニット', sort: 'price_low' });
  assert.deepEqual(conditions(EMPTY_QUERY), []);
  assert.deepEqual(conditions({ ...EMPTY_QUERY, season: '冬', onlySeason: true }, '2026-12-31').map((c) => c.text), ['冬', '1年中着る服をのぞく']);
  assert.deepEqual(conditions({ ...EMPTY_QUERY, season: '冬', onlySeason: true }, '2027-04-10').map((c) => c.text), ['冬', '春も着る服をのぞく']);
  assert.deepEqual(conditions({ ...EMPTY_QUERY, onlySeason: true }), [], '季節を選んでいなければ、はたらかない');
  assert.deepEqual(conditions({ ...EMPTY_QUERY, season: NONE, onlySeason: true }), [{ key: 'season', text: '季節なし', off: { season: ALL } }], 'ダッシュボードの「季節の入っていない服」から来たとき');
  assert.deepEqual(cleared(query), { ...EMPTY_QUERY, sort: 'price_low' });
  assert.deepEqual(cleared(query, query.text), after);
  // 「手元にある」は、置き場所が空の服
  const items = [item('a'), item('b', { place: '洗濯中' })];
  assert.deepEqual(filterItems(items, { place: NONE }, new Map()).map((i) => i.id), ['a']);
  assert.equal(EMPTY_QUERY.place, ALL);
});

test('その日の服は、同じ服を 1 つにして、記録した順に', () => {
  const logs = [log('b', TODAY), log('a', TODAY), { ...log('b', TODAY), id: 'x' }, log('c', '2026-12-30'), log('d', '2027-01-01')];
  assert.deepEqual(wornOn(logs, TODAY), ['b', 'a']);
  assert.deepEqual(wornOn(logs, '2027-01-01'), ['d']);
  assert.deepEqual(wornOn(logs, '2026-01-01'), []);
});

test('書き出しは、服が 5 着以上で、間があいたときだけすすめる', () => {
  const some = (n, days) => Array.from({ length: n }, (_, k) => item(String(k), { createdAt: NOW - (days - k * 0.1) * DAY }));
  const ask = (more) => shouldBackUp({ items: some(5, 40), today: TODAY, ...more });
  assert.equal(ask(), true, '1 度も書き出していない');
  assert.equal(ask({ items: some(4, 40) }), false, '服が少ない');
  assert.equal(ask({ items: some(5, 13) }), false, '使いはじめたばかり');
  assert.equal(ask({ items: some(5, 14) }), true);
  assert.equal(ask({ last: '2026-12-02' }), false, '29 日前');
  assert.equal(ask({ last: '2026-12-01' }), true, '30 日前');
  assert.equal(ask({ later: '2026-12-18' }), false, '13 日前に閉じた');
  assert.equal(ask({ later: '2026-12-17' }), true, '14 日前に閉じた');
  assert.equal(ask({ last: '2026-01-01', later: '2026-12-30' }), false);
  assert.equal(ask({ last: '2027-03-01', later: '2027-03-01' }), true, '時計がずれていて、先の日付を覚えていた');
  assert.equal(ask({ items: [...some(5, 1), item('z', { createdAt: 0 })] }), true, '登録した日が分からない服は、古い服');
});

test('矢印で、ます目の中を動く', () => {
  // 0 1 2 / 3 4 5 / 6
  const go = (key, at) => moveTo(key, at, 7, 3);
  assert.deepEqual([go('ArrowRight', 0), go('ArrowRight', 2), go('ArrowRight', 6)], [1, 3, 6]);
  assert.deepEqual([go('ArrowLeft', 3), go('ArrowLeft', 0)], [2, 0]);
  assert.deepEqual([go('ArrowDown', 0), go('ArrowDown', 3), go('ArrowDown', 5), go('ArrowDown', 6)], [3, 6, 6, 6], '短い最後の行へも下りられる');
  assert.deepEqual([go('ArrowUp', 6), go('ArrowUp', 4), go('ArrowUp', 1)], [3, 1, 1]);
  assert.deepEqual([go('Home', 5), go('End', 0), go('a', 4)], [0, 6, 4]);
  assert.equal(moveTo('ArrowDown', 0, 1, 1), 0);
});

test('まとめて変える前の値を、服ごとに覚える', () => {
  const items = [item('a', { place: '洗濯中', seasons: ['春', '冬'], favorite: true }), item('b', { seasons: ['冬', '夏'] })];
  assert.deepEqual(valuesBefore(items, 'place'), [{ id: 'a', place: '洗濯中' }, { id: 'b', place: '' }]);
  assert.deepEqual(valuesBefore(items, 'seasons', 'favorite'), [{ id: 'a', seasons: ['春', '冬'], favorite: true }, { id: 'b', seasons: ['夏', '冬'], favorite: false }]);
});

test('しぼりこみの候補の数は、ほかの条件をそのままにして、それを選んだときに残る数', () => {
  const items = [
    item('a', { category: 'トップス', color: '白', seasons: ['冬'], purchaseYear: '2024' }), item('b', { category: 'トップス', color: '黒', seasons: ['夏', '冬'], purchaseYear: '2026' }),
    item('c', { category: '靴', color: '黒', seasons: ['夏'], place: '洗濯中', purchaseYear: '2024' }), item('d', { color: '黒', seasons: ['冬'], favorite: true }),
  ];
  const wears = new Map();
  const list = (key, query, order) => choicesOf(key, items, { ...EMPTY_QUERY, ...query }, wears, TODAY, order).map((c) => `${choiceText(key, c.value)} ${c.count}`);
  assert.deepEqual(list('category', {}, ['靴', 'トップス', '帽子']), ['すべて 4', '靴 1', 'トップス 2', 'カテゴリなし 1'], '候補の並びにそろえ、使っていない候補は出さない');
  assert.deepEqual(list('category', { color: '黒', season: '冬', category: '靴' }), ['すべて 2', 'トップス 1', '靴 0', 'カテゴリなし 1'], '選んでいるカテゴリは数に響かない。0 着になる候補も残す');
  assert.deepEqual(list('season', { category: 'トップス' }), ['すべて 2', '春 0', '夏 1', '秋 0', '冬 2']);
  assert.deepEqual(list('year', {}), ['すべて 4', '2026年 1', '2024年 2', '購入年なし 1'], '数の多い順ではなく、新しい順');
  assert.deepEqual(list('place', {}), ['すべて 4', '洗濯中 1', '手元にある 3']);
  // どの候補の数も、ほんとうに選んだときの件数と同じ
  for (const key of ['category', 'color', 'season', 'year', 'brand', 'place']) {
    const query = { ...EMPTY_QUERY, season: '冬', color: '黒' };
    for (const c of choicesOf(key, items, query, wears, TODAY)) assert.equal(c.count, filterItems(items, { ...query, [key]: c.value }, wears, TODAY).length, `${key} ${c.value}`);
  }
});

test('季節の入っていない服も選べて、1年中着る服は、季節でしぼるときだけのぞける', () => {
  const items = [
    item('a', { category: 'トップス', seasons: ['冬'] }), item('b', { category: 'トップス', seasons: ['春', '夏', '秋', '冬'] }), item('c', { category: '靴', seasons: ['春', '夏', '秋', '冬'] }),
    item('d', { category: 'トップス', seasons: ['夏', '秋'] }), item('e', { category: 'トップス' }),
  ];
  const wears = new Map();
  const list = (query) => choicesOf('season', items, { ...EMPTY_QUERY, ...query }, wears, TODAY).map((c) => `${choiceText('season', c.value)} ${c.count}`);
  assert.deepEqual(list({}), ['すべて 5', '春 2', '夏 3', '秋 3', '冬 3', '季節なし 1']);
  assert.deepEqual(list({ season: '冬', onlySeason: true }), ['すべて 5', '春 0', '夏 1', '秋 1', '冬 1', '季節なし 1'], 'のぞいたあとの数');
  assert.equal(choicesOf('season', items.slice(0, 4), EMPTY_QUERY, wears, TODAY).length, 5, '季節の入っていない服が無ければ、候補に出さない');
  const count = (query) => stayCount(items, { ...EMPTY_QUERY, ...query }, wears, TODAY);
  assert.deepEqual([count({}), count({ season: NONE }), count({ season: '冬' }), count({ season: '冬', onlySeason: true }), count({ season: '夏', category: '靴' })], [0, 0, 2, 2, 1]);
  // 出している数だけ、ほんとうに減る
  for (const season of ['春', '夏', '秋', '冬']) {
    const left = (onlySeason) => filterItems(items, { season, onlySeason, category: 'トップス' }, wears, TODAY).length;
    assert.equal(left(false) - left(true), count({ season, category: 'トップス' }), season);
  }
});

test('まとめて購入年を入れる窓は、空の服だけを選んでも開ける。はじめの年は、いちばん多い年か、登録した年', () => {
  const at = (y) => new Date(y, 5, 1).getTime();
  const year = (purchaseYear, made = 2026) => ({ purchaseYear, createdAt: at(made) });
  assert.deepEqual(yearsIn([year('2019'), year(''), year('')]), [['', 2], ['2019', 1]], '空の服も数える');
  assert.equal(yearToStart([year('2019'), year(''), year('')]), '2019');
  assert.equal(yearToStart([year('2019'), year('2024'), year('2024')]), '2024');
  assert.equal(yearToStart([year('', 2024)]), '2024', 'どの服も空なら、登録した年');
  assert.equal(yearToStart([year('', 2024), year('', 2025), year('', 2025)]), '2025');
  assert.equal(yearToStart([{ purchaseYear: '', createdAt: 0 }]), String(new Date().getFullYear()), '登録した日が分からない服は、ことし');
});

test('服の記録が消えたように見えるのは、控えがあるのに 1 着も無く、自分で消した印も無いとき', () => {
  const kept = { n: 43, date: '2026-12-30' };
  assert.equal(looksLost({ items: [], gone: [], kept }), true);
  assert.equal(looksLost({ items: [], gone: [{ id: 'a', at: 1 }], kept }), false, '自分で消した');
  assert.equal(looksLost({ items: [item('a')], gone: [], kept }), false);
  assert.equal(looksLost({ items: [], gone: [], kept: null }), false, 'はじめての人');
});
