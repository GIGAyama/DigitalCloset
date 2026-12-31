/**
 * 服の一覧・日付・書き出しの計算（src/lib/）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ago, daysBetween, jpDate, shiftDays, yearOf, ymd } from '../src/lib/date.js';
import { EMPTY_QUERY, NONE, autoName, costPerWear, countFilters, daysUnworn, fillBlank, filterItems, formErrors, isIdle, moneyByYear, monthlyWears, presetYear, sortItems, tidyCoord, tidyItem, tidyLog, toDay, toPrice, toYear, valuesOf, wearStats } from '../src/lib/items.js';
import { eventChoices, isEmptyNote, lastTime, lastYear, tidyNote, wornByDay } from '../src/lib/days.js';
import { isDue, saved, tidyWish } from '../src/lib/wishes.js';
import { makeCsv, mergeBackup, readBackup } from '../src/lib/backup.js';
import { makeBackup } from '../src/lib/makeBackup.js';
import { backTo } from '../src/db.js';
import { initialJs } from '../scripts/lib/local-checks.mjs';

const DAY = 86400000;
const NOW = new Date(2026, 11, 31, 8, 0).getTime();   // 日本の朝 8 時。世界標準時では、まだ 12 月 30 日
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, imageUrl: 'data:,', createdAt: NOW - 200 * DAY, ...more });
const log = (itemId, date, id = `${itemId}${date}`) => ({ id, itemId, date, createdAt: 0 });

test('日付は、この端末の時刻で作る（朝 9 時より前でも、前の日にならない）', () => {
  assert.equal(ymd(new Date(NOW)), '2026-12-31');
  assert.equal(new Date(NOW).toISOString().slice(0, 10), '2026-12-30', 'この見本が、ずれる時刻になっていない');
  assert.equal(shiftDays('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDays('2028-03-01', -1), '2028-02-29');
  assert.equal(daysBetween('2026-12-31', '2027-01-02'), 2);
  assert.equal(jpDate('2026-12-31', '2026-01-01'), '12月31日（木）');
  assert.equal(jpDate('2025-01-01', '2026-01-01'), '2025年1月1日（水）');
  assert.deepEqual(['2026-12-31', '2026-12-30', '2026-12-20', '2026-12-10', '2026-09-01', '2024-12-01', '2027-01-01'].map((d) => ago(d, '2026-12-31')),
    ['きょう', 'きのう', '11日前', '3週間前', '3か月前', '2年前', 'あした']);
  // 言い方が変わる境目で、昔のほうが近く聞こえないこと（60日前が「1か月前」と出ていた）
  assert.deepEqual([13, 14, 60, 61, 364, 365].map((n) => ago(shiftDays('2026-12-31', -n), '2026-12-31')), ['13日前', '2週間前', '8週間前', '2か月前', '11か月前', '1年前']);
});

test('購入年のはじめの値は、登録した年。書いてある年は変えない', () => {
  assert.equal(presetYear('', NOW), '2026');
  assert.equal(presetYear(undefined, NOW), '2026');
  assert.equal(presetYear('  ', NOW), '2026');
  assert.equal(presetYear('2019', NOW), '2019');
  assert.equal(presetYear(2019, NOW), '2019');
  assert.equal(presetYear(''), String(new Date().getFullYear()));
  assert.equal(presetYear('２０１９年ごろ', NOW), '2019');
  assert.equal(presetYear('不明', NOW), '2026', '読めないものは、登録した年にする');
  // 年の変わり目も、この端末の時刻で決める（世界標準時では、まだ 2026 年）
  assert.equal(yearOf(new Date(2027, 0, 1, 0, 30).getTime()), '2027');
});

test('購入年を、4 けたの西暦にそろえる', () => {
  for (const [v, want] of [['2024', '2024'], [2024, '2024'], ['２０２４', '2024'], ['2024年', '2024'], ['2023年頃', '2023'], ['令和6年', '2024'], ['R6', '2024'], ['令和元年', '2019'], ['平成30', '2018'], ['H7', '1995'], ['昭和60年', '1985'],
    ['24', '2024'], ['98年', '1998'], ['去年', '2025'], ['おととし', '2024'], ['今年', '2026'], ['不明', ''], ['', ''], [null, ''], ['いつか', ''], ['6', ''], ['2024/05/01', '2024']]) assert.equal(toYear(v, NOW), want, String(v));
});

test('読めない値段と年は、保存する前に知らせる。空のままなら、何も言わない', () => {
  const next = Number(yearOf()) + 1;
  assert.deepEqual(formErrors({ price: '', purchaseYear: '' }), {});
  assert.deepEqual(formErrors({ price: null, purchaseYear: undefined }), {});
  assert.deepEqual(formErrors({ price: 0, purchaseYear: '令和6年' }), {});
  assert.deepEqual(Object.keys(formErrors({ price: '未定', purchaseYear: 'むかし' })), ['price', 'purchaseYear']);
  assert.deepEqual(formErrors({ price: '1万2千円', purchaseYear: String(next) }), { purchaseYear: 'まだ来ていない年です' });
});

test('値段の書き方のちがいを読む', () => {
  for (const [v, want] of [['1.2万', 12000], ['1万2000', 12000], ['1万2千円', 12000], ['2万円', 20000], ['3千円', 3000], ['約3000', 3000], ['39.99', 40], ['12 800', 12800], ['¥ 12,800 円', 12800], ['1 234 567', 1234567], ['3990 2点', 3990], ['3,990 20%OFF', 3990], ['20％OFF 3,990円', 3990], ['50%', null],
    ['4,980(税込5,478)', 5478], ['¥3,990（税込4,389）', 4389], ['5,478円（税込）', 5478], ['税抜 3,628円 税込価格：3,990円', 3990], ['3,990円〜4,990円', 3990], ['¥3,990', 3990], ['３９９０円', 3990], ['3990.00', 3990], [3990, 3990], [0, 0], ['0', 0], ['', null], [null, null], [undefined, null], ['未定', null], [NaN, null], [-5, null]]) assert.equal(toPrice(v), want, String(v));
});

test('形のくずれたデータでも、画面が使える形になる', () => {
  const i = tidyItem({ id: 1, price: '12,000', seasons: '春', purchaseYear: 2020, disposedAt: undefined, extra: 'のこす' });
  assert.deepEqual([i.name, i.price, i.seasons, i.purchaseYear, i.disposedAt, i.memo, i.favorite, i.extra, i.todo], ['名称未設定', 12000, ['春'], '2020', null, '', false, 'のこす', '']);
  assert.deepEqual([tidyItem({ id: 1, seasons: '夏,春' }).seasons, tidyItem({ id: 1, seasons: { a: 1 } }).seasons, tidyItem({ id: 1, name: { a: 1 }, todo: 'x' }).todo], [['春', '夏'], [], '']);
  assert.deepEqual(['2026-01-05', '2026/1/5', '２０２６／１／５', '2026-13-01', '1/5', '', null, '2026-01-05T00:00:00Z'].map(toDay), ['2026-01-05', '2026-01-05', '2026-01-05', '', '', '', '', '2026-01-05']);
  assert.equal(tidyLog({ id: 1, itemId: 'a', date: '2026/12/31' }).date, '2026-12-31');
  assert.deepEqual(tidyItem({ id: 1, seasons: ['冬', '春', '梅雨'] }).seasons, ['春', '冬']);
  assert.deepEqual(['Ｍ', 'M', '２３．５ｃｍ'].map((size) => tidyItem({ id: 1, size }).size), ['M', 'M', '23.5cm'], '同じサイズが、別のものとして並ばない');
  const old = tidyItem({ id: 1, purchaseYear: '10年前', memo: '結婚式で着た' });
  assert.deepEqual([old.purchaseYear, old.memo], ['', '結婚式で着た\n購入年：10年前'], '読めない購入年は、消さずにメモへ移す');
  assert.deepEqual(tidyItem(old), old, '2 度そろえても、メモは増えない');
  assert.equal(tidyItem({ id: 1, purchaseYear: '不明' }).memo, '');
  assert.deepEqual(tidyCoord({ id: 1, itemIds: ['a', 'a', 'b'], rating: 9 }).itemIds, ['a', 'b']);
  assert.equal(tidyCoord({ id: 1, itemIds: null, rating: '3' }).rating, 3);
});

test('名前が空でも登録できるよう、色とカテゴリから名前を付ける', () => {
  assert.equal(tidyItem({ id: 1, color: 'ブルー', category: 'トップス' }).name, 'ブルーのトップス');
  assert.deepEqual([autoName({ category: '靴' }), autoName({ color: 'その他', category: '帽子' }), autoName({}), autoName()], ['靴', '帽子', '名称未設定', '名称未設定']);
});

test('AI の答えは空の欄だけに入れ、書いてあるものとちがう答えは案として返す', () => {
  const form = { name: '入学式の紺シャツ', category: '', color: 'ネイビー', seasons: [], price: '', memo: '大事', purchaseYear: '2026' };
  const { next, hints } = fillBlank(form, { name: 'ブラウンのTシャツ', category: 'トップス', color: 'ネイビー', seasons: ['春', '秋'], price: 3990, material: '綿100%', brand: undefined });
  assert.deepEqual(next, { ...form, category: 'トップス', seasons: ['春', '秋'], price: 3990, material: '綿100%' });
  assert.deepEqual(hints, { name: 'ブラウンのTシャツ' });
  assert.equal(fillBlank({ name: '名称未設定' }, { name: '白いシャツ' }).next.name, '白いシャツ', '仮の名前は、空とみなす');
  assert.equal(fillBlank({ price: 0 }, { price: 100 }).next.price, 0, 'もらった服の 0 円は、書いた値');
});

const TODAY = '2026-12-31';

test('着た回数は、同じ日を 1 回と数え、先の日付（着る予定）は入れない', () => {
  const w = wearStats([log('a', '2026-12-01'), log('a', '2026-12-01', 'x'), log('a', '2026-12-20'), log('a', '2027-01-05'), log('a', '2027-01-03'), log('b', '2026-01-01'), log('p', '2027-02-01')], [], TODAY);
  assert.deepEqual(w.get('a'), { count: 2, logged: 2, last: '2026-12-20', dates: ['2026-12-20', '2026-12-01'], next: '2027-01-03' });
  assert.deepEqual(w.get('p'), { count: 0, logged: 0, last: '', dates: [], next: '2027-02-01' });
  assert.equal(costPerWear(item('a', { price: 5000 }), w), 2500);
  assert.equal(costPerWear(item('c', { price: 5000 }), w), null, 'まだ着ていない');
  assert.equal(costPerWear(item('p', { price: 5000 }), w), null, '予定だけ');
  assert.equal(costPerWear(item('a'), w), null, '値段が無い');
  assert.equal(isIdle(item('a'), w, TODAY), false);
  assert.equal(isIdle(item('b'), w, TODAY), true);
  assert.equal(isIdle(item('c'), w, TODAY), true, '登録から長く、1 度も着ていない');
  assert.equal(isIdle(item('c', { seasons: ['夏'] }), w, TODAY), false, '冬に夏服を着ていないのは当たり前');
  assert.equal(isIdle(item('c', { seasons: ['冬'] }), w, TODAY), true);
  assert.equal(isIdle(item('d', { createdAt: NOW - 3 * DAY }), w, TODAY), false, '登録したばかり');
  assert.equal(isIdle(item('b', { createdAt: NOW - 3 * DAY }), w, TODAY), false, '前の日付を記録しても、登録したばかり');
  assert.equal(daysUnworn(item('a'), w, TODAY), 11);
});

test('着る季節になったばかりの服は、1 か月は「しばらく着ていない」に入れない', () => {
  const [w, coat, tee] = [new Map(), item('c', { seasons: ['秋', '冬'] }), item('t', { seasons: ['春', '夏', '秋'] })];
  const idle = (i, day) => isIdle({ ...i, createdAt: 1 }, w, day);
  assert.deepEqual(['2027-02-28', '2027-03-01', '2027-03-29', '2027-03-30'].map((d) => idle(tee, d)), [false, false, false, true]);
  assert.deepEqual(['2027-02-28', '2027-03-01'].map((d) => idle(coat, d)), [true, false]);
  assert.equal(idle(item('n', { seasons: [] }), '2027-03-01'), true, '季節を選んでいない服は、いつでも数える');
});

test('登録する前に着た回数を足す', () => {
  const suit = item('s', { price: 30000, wornBefore: 59.6 });
  assert.equal(wearStats([], [suit], TODAY).get('s').count, 60);
  const w = wearStats([log('s', '2026-12-01')], [suit], TODAY);
  assert.deepEqual([w.get('s').count, w.get('s').logged, costPerWear(suit, w)], [61, 1, 492]);
  assert.equal(tidyItem({ id: 1, wornBefore: -3 }).wornBefore, 0);
});

test('日ごとの記録（行事・前の同じ行事・去年の今ごろ）', () => {
  const notes = [{ date: '2026-06-18', events: ['懇談会', '懇談会', ' '], feel: 'hot' }, { date: '2026-09-01', events: ['懇談会'] }, { date: '2026-12-31', events: ['懇談会', '式典'], feel: 'x', memo: 5 }].map(tidyNote);
  assert.deepEqual([notes[0].events, notes[0].feel, notes[2].feel, notes[2].memo], [['懇談会'], 'hot', '', '']);
  const byDay = wornByDay([log('a', '2026-06-18'), log('b', '2026-06-18'), log('a', '2026-06-18', 'x'), log('c', '2025-12-29'), log('d', '2026-01-02'), log('e', '2025-12-01')]);
  assert.deepEqual(lastTime('懇談会', '2026-12-31', notes, byDay), { date: '2026-06-18', itemIds: ['a', 'b'] }, '服の記録が無い 9 月は飛ばす');
  assert.equal(lastTime('式典', '2026-12-31', notes, byDay), null);
  assert.deepEqual(lastYear(byDay, TODAY).map((d) => d.date), ['2026-01-02', '2025-12-29']);
  assert.deepEqual(eventChoices(notes).slice(0, 3), ['懇談会', '式典', '仕事']);
  assert.ok(isEmptyNote(tidyNote({ date: '2026-01-01' })) && isEmptyNote(null) && !isEmptyNote(notes[0]));
});

test('考え中のもの', () => {
  const w = tidyWish({ id: 1, imageUrl: 'data:,', price: '¥3,990', state: 'x', askAt: NOW });
  assert.deepEqual([w.price, w.state, w.name], [3990, 'thinking', '気になる服']);
  assert.ok(isDue(w, NOW) && !isDue(w, NOW - 1) && !isDue({ ...w, state: 'skipped' }, NOW));
  assert.deepEqual(saved([{ ...w, state: 'skipped' }, { ...w, state: 'skipped', price: null }, w]), { count: 2, total: 3990 });
});

test('検索は、全角・半角・大文字・かなのちがいを気にしない', () => {
  const items = [item('1', { name: 'ネイビーのニット', brand: 'UNIQLO', material: 'ウール80%' }), item('2', { name: 'Ｔシャツ', color: 'ホワイト', memo: '父にもらった' })];
  const w = new Map();
  const hit = (text) => filterItems(items, { text }, w).map((i) => i.id).join();
  assert.equal(hit('ねいびー'), '1');
  assert.equal(hit('uniqlo'), '1');
  assert.equal(hit('ＵＮＩ ニット'), '1');
  assert.equal(hit('tシャツ'), '2');
  assert.equal(hit('うーる'), '1');
  assert.equal(hit('もらった'), '2');
  assert.equal(hit('uniqlo シャツ'), '');
  assert.equal(hit('白'), '2', '「白」で、色が「ホワイト」の服も出す');
  assert.equal(hit('白 シャツ'), '2');
  assert.equal(hit('  '), '1,2');
});

test('検索は、ふだんの言葉で見つかる', () => {
  const items = [
    item('紺ニット', { name: 'ネイビーのニット', category: 'トップス', color: 'ネイビー', brand: 'UNIQLO', material: 'ウール 80%、ナイロン 20%', seasons: ['秋', '冬'] }),
    item('黒パンツ', { name: 'センタープレスのスラックス', category: 'ボトムス', color: 'ブラック', brand: 'GU', material: '綿 100%', seasons: ['春', '夏', '秋', '冬'] }),
    item('黒T', { name: '黒のＴシャツ', category: 'トップス', color: 'ブラック', brand: 'ジーユー', seasons: ['夏'], memo: 'regular' }),
    item('紺パンツ', { name: 'ネイビーのチノパンツ', category: 'ボトムス', color: 'ネイビー', brand: 'THE NORTH FACE', seasons: ['春', '秋'], place: 'クリーニング中' }),
    item('白靴', { name: 'スニーカー', category: '靴', color: 'ホワイト', brand: 'NIKE', material: 'コットン' }),
    item('パーカ', { name: 'グレーのパーカ', category: 'トップス', color: 'グレー', brand: 'mont-bell' }),
  ];
  const hit = (text) => filterItems(items, { text }, new Map()).map((i) => i.id).join();
  for (const [word, want] of [
    ['にっと', '紺ニット'], ['セーター', '紺ニット'], ['冬', '紺ニット,黒パンツ'], ['紺のニット', '紺ニット'], ['ウール', '紺ニット'],
    ['ネイビー パンツ', '紺パンツ'], ['ネイビーパンツ', '紺パンツ'], ['紺パンツ', '紺パンツ'], ['クリーニング', '紺パンツ'],
    ['黒', '黒パンツ,黒T'], ['黒い', '黒パンツ,黒T'], ['くろ', '黒パンツ,黒T'], ['黒ズボン', '黒パンツ'], ['ズボン', '黒パンツ,紺パンツ'], ['綿', '黒パンツ,白靴'],
    ['ユニクロ', '紺ニット'], ['ゆにく', '紺ニット'], ['ジーユー', '黒パンツ,黒T'], ['ノースフェイス', '紺パンツ'], ['ザ・ノース・フェイス', '紺パンツ'], ['North Face', '紺パンツ'], ['モンベル', 'パーカ'], ['montbell', 'パーカ'],
    ['くつ', '白靴'], ['白い靴', '白靴'], ['白スニーカー', '白靴'], ['パーカー', 'パーカ'], ['Ｔシャツ', '黒T'], ['黒 冬', '黒パンツ'], ['赤', ''], ['赤いニット', ''], ['の', items.map((i) => i.id).join()],
    ['冬物', '紺ニット,黒パンツ'], ['冬服', '紺ニット,黒パンツ'], ['冬の服', '紺ニット,黒パンツ'], ['ふゆもの', '紺ニット,黒パンツ'], ['秋冬物', '紺ニット,黒パンツ'], ['黒いもの', '黒パンツ,黒T'], ['黒い服', '黒パンツ,黒T'], ['黒服', '黒パンツ,黒T'], ['ジーユーの黒い服', '黒パンツ,黒T'], ['半袖', '黒T'], ['服', items.map((i) => i.id).join()], ['着物', ''],
  ]) assert.equal(hit(word), want, `「${word}」`);
});

test('絞り込みと並べ替え', () => {
  const items = [
    item('a', { category: '靴', seasons: ['冬'], price: 9000, createdAt: 3 }), item('b', { category: '靴', seasons: ['夏'], favorite: true, createdAt: 2 }),
    item('c', { category: 'バッグ', price: 1000, purchaseYear: '2020', place: '洗濯中', createdAt: 1 }),
  ];
  const w = wearStats([log('a', '2026-12-30'), log('b', '2026-01-01'), log('b', '2026-01-02')], items, TODAY);
  const ids = (q) => filterItems(items, q, w, '2026-12-31').map((i) => i.id).join('');
  assert.equal(ids({ category: '靴', season: '冬' }), 'a');
  assert.equal(ids({ favorite: true }), 'b');
  assert.equal(ids({ idle: true }), 'c', '夏の服は、冬には数えない');
  assert.equal(ids({ year: '2020' }), 'c');
  assert.equal(ids({ place: '洗濯中' }), 'c');
  assert.equal(countFilters({ ...EMPTY_QUERY, category: '靴', idle: true, text: 'x', sort: 'old' }), 2);
  const order = (s) => sortItems(items, s, w).map((i) => i.id).join('');
  assert.equal(order('new'), 'abc');
  assert.equal(order('old'), 'cba');
  assert.equal(order('price_high'), 'acb', '値段の無い服は後ろ');
  assert.equal(order('price_low'), 'cab', '値段の無い服は後ろ');
  assert.equal(order('worn_long_ago'), 'cba', '1 度も着ていない服は、登録した日から数える');
  assert.equal(order('worn_recent'), 'abc');
  assert.equal(order('wears_many'), 'bac');
  assert.equal(order('cpw_low'), 'abc');
  assert.deepEqual(valuesOf(items, 'category', ['トップス', 'バッグ', '靴']), ['バッグ', '靴']);
  assert.deepEqual(valuesOf(items, 'category'), ['靴', 'バッグ']);
  // カテゴリや色が空の服も、選んで出せる
  const more = [...items, item('d'), item('e', { color: 'レッド' })];
  assert.deepEqual(valuesOf(more, 'color', [], { none: true }), ['レッド', NONE]);
  assert.deepEqual(valuesOf(items, 'category', [], { none: true }), ['靴', 'バッグ']);
  assert.deepEqual(filterItems(more, { category: NONE }, w).map((i) => i.id), ['d', 'e']);
  // 季節の入っていない服だけにも、しぼれる。
  assert.deepEqual(filterItems([...more, tidyItem({ id: 'f', name: '帽子' })], { season: NONE }, w).map((i) => i.id).includes('f'), true);
  assert.ok(filterItems(more, { season: NONE }, w).every((i) => !i.seasons.length));
});

test('季節でしぼるとき、1 年中着る服をのぞける', () => {
  const items = [item('coat', { seasons: ['秋', '冬'] }), item('jeans', { seasons: ['春', '夏', '秋', '冬'] }), item('tee', { seasons: ['夏'] }), item('bag', {})];
  const ids = (q) => filterItems(items, q, new Map(), TODAY).map((i) => i.id).join();
  assert.equal(ids({ season: '冬' }), 'coat,jeans');
  assert.equal(ids({ season: '冬', onlySeason: true }), 'coat');
  assert.equal(ids({ onlySeason: true }), 'coat,jeans,tee,bag', '季節を選んでいないときは、何もしない');
  // 春の衣がえで冬の服をしまうときは、いまも着ている「春・秋・冬」の服も残す
  const spring = [...items, item('hoodie', { seasons: ['春', '秋', '冬'] })];
  assert.equal(filterItems(spring, { season: '冬', onlySeason: true }, new Map(), '2027-04-10').map((i) => i.id).join(), 'coat');
  assert.equal(filterItems(spring, { season: '冬', onlySeason: true }, new Map(), TODAY).map((i) => i.id).join(), 'coat,hoodie');
  assert.equal(countFilters({ ...EMPTY_QUERY, season: '冬', onlySeason: true }), 1, '季節の条件の一部なので、別には数えない');
});

test('服を選ぶ窓は、この 90 日でよく着た順。前によく着ていた服は、後ろへ回る', () => {
  const items = [item('夏の服'), item('毎日の服'), item('新しい服', { createdAt: NOW }), item('たまに着る服')];
  const logs = [...[200, 201, 202, 203, 204].map((n) => log('夏の服', shiftDays('2026-12-31', -n))), ...[1, 2, 3].map((n) => log('毎日の服', shiftDays('2026-12-31', -n))), log('たまに着る服', '2026-12-01'), log('たまに着る服', '2027-01-05')];
  // 並び順を渡さなければ、渡した並びのまま（合いそうな順など、呼ぶ側で並べたものを保つ）。
  assert.deepEqual(sortItems(items, '', wearStats(logs, items, '2026-12-31')).map((i) => i.id), items.map((i) => i.id));
  assert.deepEqual(sortItems(items, 'often', wearStats(logs, items, '2026-12-31'), '2026-12-31').map((i) => i.id), ['毎日の服', 'たまに着る服', '新しい服', '夏の服']);
});

test('月ごと・年ごとのまとめ', () => {
  const m = monthlyWears([log('a', '2026-12-01'), log('a', '2026-12-01', 'x'), log('b', '2026-12-01'), log('a', '2026-11-30'), log('a', '2026-12-25')], 3, '2026-12-20');
  assert.deepEqual(m, [{ month: '2026-10', wears: 0, days: 0 }, { month: '2026-11', wears: 1, days: 1 }, { month: '2026-12', wears: 2, days: 1 }]);
  assert.deepEqual(moneyByYear([item('a', { purchaseYear: '2025', price: 100 }), item('b', { purchaseYear: '2025' }), item('c', { purchaseYear: '2026', price: 5 }), item('d', { purchaseYear: 'むかし', price: 5 })]),
    [{ year: '2026', total: 5, count: 1 }, { year: '2025', total: 100, count: 2 }]);
});

const EMPTY = { items: [], wearLogs: [], coords: [], notes: [], wishes: [], photos: [], gone: [] };

test('書き出したものを、そのまま読みこめる', () => {
  const data = {
    items: [item('a')], wearLogs: [log('a', '2026-12-01')], coords: [tidyCoord({ id: 'c', itemIds: ['a', 'b'], rating: 4 })],
    notes: [tidyNote({ date: '2026-12-01', events: ['式典'] })], wishes: [tidyWish({ id: 'w', imageUrl: 'data:,' })], photos: [{ id: 'p', itemId: 'a', imageUrl: 'data:,', createdAt: 1 }],
    gone: [{ id: 'x', at: NOW }], categories: ['靴'], colors: ['赤'],
  };
  const file = makeBackup(data, new Date(NOW));
  assert.deepEqual([JSON.parse(file).app, JSON.parse(file).counts], ['digital-wardrobe', { items: 1, wearLogs: 1, coords: 1 }]);
  const back = readBackup(file);
  assert.deepEqual(back, { ...data, skipped: 0, exportedAt: NOW });
  const { put } = mergeBackup(EMPTY, back);
  assert.deepEqual([put.items.length, put.wearLogs.length, put.notes.length, put.wishes.length, put.photos.length], [1, 1, 1, 1, 1]);
  assert.equal(put.coords.length, 0, '服が 1 着しか無いコーデは入れない');
  const again = mergeBackup({ ...EMPTY, ...data, coords: [] }, { ...back, coords: [] });
  assert.ok(Object.values(again.put).every((l) => l.length === 0), '同じ内容を読みこんでも、何も変わらない');
});

test('写真が無くても、名前があれば読みこむ。どちらも無いものは、数えて伝える', () => {
  const file = readBackup(JSON.stringify({ items: [{ id: 'a', name: '写真の無い服', price: 1200 }, { id: 'b' }, { id: 'c', name: '', imageUrl: 'https://example.com/a.jpg' }], wishes: [{ id: 'w', name: '白いスニーカー', price: 9900 }, { id: 'x' }] }));
  assert.deepEqual([file.items.map((i) => [i.id, i.name, i.imageUrl, i.price]), file.wishes.map((w) => [w.id, w.name, w.imageUrl]), file.skipped],
    [[['a', '写真の無い服', '', 1200]], [['w', '白いスニーカー', '']], 3]);
});

test('前の版の書き出しと、こわれたファイル', () => {
  const old = { items: [{ id: 'a', imageUrl: 'data:,', price: '3,990', seasons: null }, { id: 'b' }], wearLogs: [log('a', '2026-12-01'), log('a', 'きのう'), log('a', '2026/12/5')], coords: [] };
  const got = readBackup(JSON.stringify(old));
  assert.deepEqual([got.items.length, got.items[0].price, got.wearLogs.map((l) => l.date), got.skipped, got.categories, got.exportedAt], [1, 3990, ['2026-12-01', '2026-12-05'], 2, [], 0]);
  assert.deepEqual(readBackup(JSON.stringify({ items: [{ id: 'n', name: '写真の無い服', price: 500, imageUrl: 'https://example.com/a.jpg' }] })).items.map((i) => [i.name, i.imageUrl, i.price]), [['写真の無い服', '', 500]], '写真が無くても、名前と値段は残す');
  assert.equal(readBackup(JSON.stringify(old.items)).items.length, 1, '服だけを並べた古い形');
  for (const bad of ['', '{', 'null', '[]', '{"items":5}', '"文字"', '[1,2,null]']) assert.throws(() => readBackup(bad), /ファイル/, bad);
});

test('古い控えを読みこんでも、あとから直したことや消したことが昔に戻らない', () => {
  const names = (l) => l.map((i) => i.name);
  const file = {
    ...EMPTY,
    items: [item('same'), item('edited', { name: '古い名前' }), item('removed'), item('tossed'), item('other', { name: 'スマホで直した', updatedAt: NOW }), item('old1', { name: 'ファイル' })],
    wearLogs: [log('same', '2026-12-01'), log('same', '2026-12-02', 'undone'), log('same', '2026-12-03', 'another-id'), log('removed', '2026-12-04')],
    coords: [tidyCoord({ id: 'c1', itemIds: ['same', 'edited'], rating: 5, createdAt: 5 }), tidyCoord({ id: 'c2', itemIds: ['same', 'edited'], createdAt: 5 })],
    notes: [tidyNote({ date: '2026-12-01', memo: '古い', updatedAt: 1 })],
  };
  const now = {
    ...EMPTY,
    items: [item('same'), item('edited', { name: '新しい名前', updatedAt: NOW }), item('tossed', { disposedAt: NOW }), item('other'), item('old1', { name: 'いま' })],
    wearLogs: [log('same', '2026-12-03')], coords: [tidyCoord({ id: 'c1', itemIds: ['same', 'edited'], rating: 3, createdAt: 5, updatedAt: NOW })],
    notes: [tidyNote({ date: '2026-12-01', memo: '新しい', updatedAt: 2 })],
    gone: ['removed', 'c2', 'undone'].map((id) => ({ id, at: NOW })),
  };
  const { put } = mergeBackup(now, file);
  assert.deepEqual(names(put.items), ['スマホで直した']);
  assert.deepEqual(put.wearLogs.map((l) => l.date), ['2026-12-01'], '消した記録と、もうある日の記録は足さない');
  assert.deepEqual([put.coords.length, put.notes.length], [0, 0]);
  assert.deepEqual(names(mergeBackup(now, file, { preferFile: true }).put.items), ['スマホで直した', 'ファイル']);
  const all = mergeBackup(now, file, { revive: true }).put;
  assert.deepEqual([names(all.items), all.wearLogs.length, all.coords.map((c) => c.id)], [['服removed', 'スマホで直した'], 3, ['c2']]);
});

test('表（CSV）は、計算式として動かず、Excel で文字化けしない', () => {
  const csv = makeCsv([item('a', { name: '=HYPERLINK("x")', brand: 'A,B', price: 1000, memo: '1行目\n2行目' })], wearStats([log('a', '2026-12-01')]));
  assert.ok(csv.startsWith('\ufeff名前,'));
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"A,B"/);
  assert.match(csv, /,1,2026-12-01,,,"1行目\n2行目",/);
});

test('品質ゲートは、はじめに読む JavaScript だけを数える', () => {
  const dir = mkdtempSync(join(tmpdir(), 'closet-gate-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!-- <script src="./old.js"></script> --><script src="./hook.js"></script><link rel="modulepreload" crossorigin href="./assets/pre.js"><script type="module" crossorigin src="./assets/main.js"></script>');
    for (const [f, s] of Object.entries({
      'hook.js': '', 'old.js': '', 'assets/pre.js': '', 'assets/later.js': 'import"./deep.js";', 'assets/deep.js': '',
      'assets/main.js': 'import{a as b,c}from"./shared.js";import"./side.js";const x=()=>import("./later.js");export{b,c,x};', 'assets/shared.js': '', 'assets/side.js': '',
    })) writeFileSync(join(dir, f), s);
    assert.deepEqual(initialJs(dir), ['assets/main.js', 'assets/pre.js', 'assets/shared.js', 'assets/side.js', 'hook.js']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('元に戻すと、直した項目だけが前の値に戻る（そのあとに変えた項目は残る）', () => {
  const old = item('a', { price: 3990, seasons: ['冬'], memo: 'きつめ', updatedAt: 1 });
  const edited = tidyItem({ ...old, price: 7777, seasons: ['春', '冬'], updatedAt: 5 });
  const back = backTo(old, edited)({ ...edited, favorite: true, updatedAt: 9 });
  assert.deepEqual(back, { ...old, favorite: true, updatedAt: 9 });
  assert.deepEqual(backTo(old, edited)(edited), old, 'そのあとに直していなければ、直した日時も元のまま');
  assert.equal(backTo(old, edited)({ ...edited, price: 6500, updatedAt: 9 }).price, 6500, 'そのあとに打ちなおした値は、残す');
  // 直したときに初めてできた項目は、項目ごと無くなる。
  assert.deepEqual(backTo({ id: 'n' }, { id: 'n', memo: '運動会' })({ id: 'n', memo: '運動会', feel: 'hot' }), { id: 'n', feel: 'hot' });
});
