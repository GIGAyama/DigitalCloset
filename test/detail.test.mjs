/**
 * 服の詳細と、手放した服の画面で使う計算（src/lib/detail.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOWS, byGoneYear, daysOf, fullDate, goneTotals, lostWith, orderOf, placeIn } from '../src/lib/detail.js';
import { EMPTY_QUERY, tidyCoord, tidyItem, wearStats } from '../src/lib/items.js';

const DAY = 86400000;
const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 8, 0).getTime();   // 日本の朝 8 時。世界標準時では、まだ 12 月 30 日
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, imageUrl: 'data:,', createdAt: NOW - 200 * DAY, ...more });
const log = (itemId, date, id = `${itemId}/${date}`) => ({ id, itemId, date, createdAt: 0 });
const coord = (id, itemIds, more = {}) => tidyCoord({ id, itemIds, createdAt: 1, ...more });

test('手放した日は、この端末の時刻で、いつも年を付けて書く', () => {
  assert.equal(fullDate(NOW), '2026年12月31日');
  assert.equal(fullDate(new Date(2025, 0, 1, 0, 30).getTime()), '2025年1月1日', '世界標準時では、まだ前の年');
});

test('手放し方は、保存する決まりを通しても、そのまま残る', () => {
  for (const how of HOWS) assert.equal(item('a', { disposedAt: NOW, disposedHow: how }).disposedHow, how);
});

test('着た記録を、着る予定（近い順）と着た日（新しい順）に分ける。きょうは、着た日', () => {
  const logs = [log('a', '2026-12-01'), log('a', TODAY), log('a', '2027-02-01'), log('a', '2027-01-02'), log('b', '2026-12-05'), log('a', '2025-12-31')];
  const { planned, worn } = daysOf('a', logs, TODAY);
  assert.deepEqual(planned.map((d) => d.date), ['2027-01-02', '2027-02-01']);
  assert.deepEqual(worn.map((d) => d.date), [TODAY, '2026-12-01', '2025-12-31']);
  assert.deepEqual(daysOf('c', logs, TODAY), { planned: [], worn: [] });
});

test('同じ日の 2 つの記録は 1 日と数え、消すときのために両方を持つ。いっしょに着た服は、自分をのぞいて 1 度ずつ', () => {
  const logs = [log('b', TODAY), log('a', TODAY, 'x1'), log('a', TODAY, 'x2'), log('c', TODAY), log('b', TODAY, 'b2'), log('b', '2026-12-30')];
  const { worn } = daysOf('a', logs, TODAY);
  assert.equal(worn.length, 1);
  assert.deepEqual(worn[0].logs.map((l) => l.id), ['x1', 'x2']);
  assert.deepEqual(worn[0].others, ['b', 'c']);
  assert.equal(worn.length, wearStats(logs, [], TODAY).get('a').count, '着た回数と、並ぶ日数が合わない');
});

test('前の服・次の服は、一覧のしぼりこみと並べかえの順に進む', () => {
  const active = [item('a', { category: 'トップス', price: 100 }), item('b', { category: 'ボトムス', price: 900 }), item('c', { category: 'トップス', price: 500 })];
  const wears = wearStats([], active, TODAY);
  const order = (query) => orderOf({ active, wears, today: TODAY, query: { ...EMPTY_QUERY, ...query } });
  assert.deepEqual(order({ sort: 'price_high' }), ['b', 'c', 'a']);
  assert.deepEqual(order({ sort: 'price_high', category: 'トップス' }), ['c', 'a']);
  assert.deepEqual(placeIn(['c', 'a', 'b'], 'a'), { at: 2, total: 3, prev: 'c', next: 'b' });
  assert.deepEqual(placeIn(['c', 'a'], 'c'), { at: 1, total: 2, prev: undefined, next: 'a' });
  assert.equal(placeIn(['c', 'a'], 'b'), null, 'しぼりこみから外れた服では、前と次を出さない');
});

test('消す前に書く数。2 着だけのコーデは無くなり、3 着からのコーデは、この服が外れる', () => {
  const wearLogs = [log('a', TODAY), log('a', TODAY, 'もう 1 つ'), log('a', '2026-12-01'), log('a', '2027-01-05'), log('b', TODAY)];
  const coords = [coord('1', ['a', 'b']), coord('2', ['a', 'b', 'c']), coord('3', ['b', 'c']), coord('4', ['c', 'a', 'd', 'b']), coord('5', ['a', 'c'], { hidden: true })];
  assert.deepEqual(lostWith('a', { wearLogs, coords, today: TODAY }), { worn: 2, planned: 1, coordsCut: 2, coordsLost: 1 });
  assert.deepEqual(lostWith('z', { wearLogs, coords, today: TODAY }), { worn: 0, planned: 0, coordsCut: 0, coordsLost: 0 });
});

test('手放した服の合計。値段の無い服は金額に入れず、着た回数には、登録前のものと 0 円の服も入る', () => {
  const items = [item('a', { price: 3000, wornBefore: 20 }), item('b', { price: null }), item('c', { price: 0 })];
  const wears = wearStats([log('a', TODAY), log('b', '2026-12-01'), log('b', '2026-12-02'), log('b', '2027-01-02')], items, TODAY);
  assert.deepEqual(goneTotals(items, wears), { count: 3, priced: 2, total: 3000, wears: 23 });
  assert.deepEqual(goneTotals([], new Map()), { count: 0, priced: 0, total: 0, wears: 0 });
});

test('手放した年ごとに分ける。年の変わり目も、この端末の時刻で決める', () => {
  const at = (...d) => new Date(...d).getTime();
  const items = [item('a', { disposedAt: at(2027, 0, 1, 0, 30) }), item('b', { disposedAt: at(2026, 11, 31, 23, 30) }), item('c', { disposedAt: at(2026, 3, 1) }), item('d', { disposedAt: at(2024, 5, 1) })];
  assert.deepEqual(byGoneYear(items).map((g) => [g.year, g.items.map((i) => i.id)]), [[2027, ['a']], [2026, ['b', 'c']], [2024, ['d']]]);
});
