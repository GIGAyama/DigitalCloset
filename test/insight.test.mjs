/**
 * ダッシュボードの計算（src/lib/insight.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftDays } from '../src/lib/date.js';
import { filterItems, NONE, tidyItem, wearStats } from '../src/lib/items.js';
import { bothEnds, breakdown, byCost, canTell, headline, inSeason, median, monthsKept, mostIdle, percent, ranking, rested, spending, summary, unworn } from '../src/lib/insight.js';

const DAY = 86400000;
const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 8, 0).getTime();
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, imageUrl: 'data:,', createdAt: NOW - 500 * DAY, ...more });
const log = (itemId, date) => ({ id: `${itemId}${date}`, itemId, date, createdAt: 0 });
/** itemId を、きょうから from 日前まで、every 日おきに着た記録。 */
const often = (itemId, from, every = 7) => Array.from({ length: Math.ceil(from / every) }, (_, k) => log(itemId, shiftDays(TODAY, -k * every)));
const names = (list) => list.map((x) => (x.item || x).id).join('');
const closet = (items, wearLogs, more = {}) => ({ today: TODAY, items, active: items.filter((i) => !i.disposedAt), wearLogs, wears: wearStats(wearLogs, items, TODAY), wishes: [], ...more });

test('記録のある週が半分に届かないうちは、「着ていない」と言わない', () => {
  assert.equal(canTell([], 90, TODAY), false);
  assert.equal(canTell(often('a', 90), 90, TODAY), true, '週に 1 回');
  assert.equal(canTell(often('a', 14, 1), 90, TODAY), false, 'さいきんの 2 週間だけ、毎日書いた');
  assert.equal(canTell(often('a', 90, 1), 365, TODAY), false, '書きはじめて 3 か月では、1 年のことは言えない');
  assert.equal(canTell(often('a', 365, 10), 365, TODAY), true);
  const seven = [0, 1, 2, 3, 4, 5, 6].map((w) => log('a', shiftDays(TODAY, -w * 7)));
  assert.deepEqual([canTell(seven, 90, TODAY), canTell(seven.slice(1), 90, TODAY)], [true, false], '13 週のうち、7 週から');
  assert.equal(canTell(often('a', 90).map((l) => ({ ...l, date: shiftDays(l.date, 200) })), 90, TODAY), false, '先の日付は数えない');
});

test('しばらく着ていない服は、一覧のしぼりこみと同じ数になる。1 年以上のものは、別に出す', () => {
  const items = [
    item('a'), item('b', { seasons: ['冬'] }), item('c', { seasons: ['夏'] }), item('d', { seasons: ['夏'] }), item('e', { createdAt: NOW - 100 * DAY }), item('f', { createdAt: NOW - 20 * DAY }), item('g', { disposedAt: NOW }),
  ];
  const logs = [...often('a', 365), log('b', shiftDays(TODAY, -400)), log('d', shiftDays(TODAY, -300))];
  const wears = wearStats(logs, items, TODAY);
  const active = items.filter((i) => !i.disposedAt);
  const { idle, long } = unworn(active, logs, wears, TODAY);
  assert.equal(names(idle), 'be', '長く着ていない順（1 度も着ていない服は、登録した日から数える）。夏の服と、登録したばかりの服は入らない');
  assert.deepEqual(new Set(idle), new Set(filterItems(active, { idle: true }, wears, TODAY)));
  assert.equal(names(long), 'cb', '夏の服でも、1 年着ていなければ入る。300 日前に着た d は入らない');
  assert.deepEqual(unworn(active, logs.slice(0, 5), wears, TODAY), { idle: null, long: null });
});

test('何日ぶりか', () => {
  assert.deepEqual(['', '2026-09-24', '2026-01-01', '2025-12-31', '2025-10-01', '2024-01-05'].map((d) => rested(d, TODAY)), ['', '98日ぶり', '364日ぶり', '1年ぶり', '1年2か月ぶり', '2年11か月ぶり']);
});

test('月ごとの回数は、記録を始めた月から出す', () => {
  assert.deepEqual(monthsKept([], TODAY), []);
  assert.deepEqual(monthsKept([log('a', '2026-10-05'), log('b', '2026-10-05'), log('a', '2026-12-01')], TODAY).map((m) => [m.month, m.wears, m.days]), [['2026-10', 2, 1], ['2026-11', 0, 0], ['2026-12', 1, 1]]);
  assert.equal(monthsKept([log('a', '2025-06-01'), log('a', '2026-12-01')], TODAY).length, 12, '前から書いている人の、記録の無い月は 0 回');
});

test('よく着る服は、期間の中の回数で並べる', () => {
  const items = [item('a', { wornBefore: 50 }), item('b'), item('c'), item('d')];
  const logs = [log('a', '2026-12-01'), ...['2026-12-01', '2026-12-02', '2026-05-01'].map((d) => log('b', d)), ...['2026-12-03', '2026-12-04', '2025-12-31', '2025-01-01', '2027-01-05'].map((d) => log('c', d))];
  const wears = wearStats(logs, items, TODAY);
  const top = (days) => ranking(items, wears, { days, today: TODAY }).map((x) => `${x.item.id}${x.count}`).join(' ');
  assert.equal(top(90), 'c2 b2 a1', '同じ回数なら、さいきん着たほうが先');
  assert.equal(top(365), 'b3 c2 a1', 'ちょうど 1 年前の日は入らない');
  assert.equal(top(0), 'a51 c4 b3', 'ぜんぶの期間では、登録する前の回数も足す。着る予定は足さない');
});

test('1 回あたりが安い服と高い服', () => {
  const items = [item('a', { price: 1000 }), item('b', { price: 29000 }), item('c', { price: 0 }), item('d'), item('e', { price: 3000 }), item('f', { price: 5000 }), item('g', { price: 900 })];
  const logs = [...often('a', 70), log('b', TODAY), log('c', TODAY), log('d', TODAY), log('f', TODAY), log('f', '2026-12-01'), log('g', TODAY)];
  const costs = byCost(items, wearStats(logs, items, TODAY));
  assert.deepEqual(costs.map((c) => [c.item.id, c.count, c.cost, c.next]), [['a', 10, 100, 91], ['g', 1, 900, 450], ['f', 2, 2500, 1667], ['b', 1, 29000, 14500]], '0 円の服・値段の無い服・着ていない服は入らない');
  const both = (list, n) => { const { low, high } = bothEnds(list, n); return [names(low), names(high)]; };
  assert.deepEqual([both(costs, 3), both(costs, 1), both(costs.slice(0, 3), 3), both(costs.slice(0, 1), 3)], [['ag', 'bf'], ['a', 'b'], ['a', 'f'], ['', '']]);
  assert.deepEqual([median([]), median([5]), median([900, 100, 29000]), median([1, 2, 5, 100])], [null, 5, 900, 4]);
});

test('内わけは、入っている名前で数える', () => {
  const items = [item('a', { category: 'トップス', color: 'ホワイト', seasons: ['春', '夏'] }), item('b', { category: 'トップス', color: '白', seasons: ['冬'] }), item('c', { category: '靴' }), item('d'), item('e')];
  const rows = (kind, idle) => breakdown(items, kind, idle).map((r) => `${r.name}${r.count}-${r.idle}`).join(' ');
  assert.equal(rows('category', [items[1], items[2]]), `トップス2-1 靴1-1 ${NONE}2-0`, '名前の無いものは、数が多くても最後');
  assert.equal(rows('color'), `ホワイト1-0 白1-0 ${NONE}3-0`);
  assert.equal(rows('seasons'), `春1-0 夏1-0 冬1-0 ${NONE}3-0`);
  assert.deepEqual([percent(1, 3), percent(1, 240), percent(0, 5), percent(5, 5)], ['33%', '1%未満', '0%', '100%']);
  const row = (name, count, idle) => ({ name, count, idle });
  assert.equal(mostIdle([row('靴', 3, 2), row('トップス', 20, 6), row(NONE, 9, 9)]), null);
  assert.equal(mostIdle([row('トップス', 20, 7), row('アウター', 7, 4), row('靴', 5, 4)]).name, 'トップス');
  assert.equal(mostIdle([row('アウター', 7, 4), row('靴', 5, 4)]).name, '靴', '同じ数なら、割合の高いほう');
});

test('使った金額は、手放した服も入れる。内わけを足すと、合計になる', () => {
  const items = [item('a', { price: 1000, purchaseYear: '2025', category: '靴' }), item('b', { price: 500, purchaseYear: '2026', category: '靴', disposedAt: NOW }), item('c', { price: 4000, category: 'バッグ' }), item('d', { purchaseYear: '2020', category: '帽子' }), item('e', { price: 0 })];
  const m = spending(items);
  assert.deepEqual([m.total, m.kept, m.gone, m.count], [5500, 5000, 500, 4]);
  assert.deepEqual(m.years.map((r) => [r.name, r.total, r.count]), [['2026年', 500, 1], ['2025年', 1000, 1], ['買った年が分からない', 4000, 2]], '値段の無い服しか無い年は出さない');
  assert.deepEqual(m.categories.map((r) => [r.name, r.total]), [['バッグ', 4000], ['靴', 1500], [NONE, 0]]);
  for (const list of [m.years, m.categories]) assert.equal(list.reduce((n, r) => n + r.total, 0), m.total);
});

test('きょうの一言は、記録から言えることだけにする', () => {
  const line = (items, logs, more) => { const c = closet(items, logs, more); const { idle } = unworn(c.active, logs, c.wears, TODAY); return headline({ ...c, logs, idle, costs: byCost(c.active, c.wears) }); };
  const plan = { tab: 'calendar', view: 'main', pick: true };
  assert.deepEqual(line([item('a')], []).route, plan);
  assert.match(line([item('a')], []).text, /記録すると/);
  assert.match(line([item('a')], [log('a', '2026-12-24')]).text, /1日前|7日前で止まっています/);
  assert.doesNotMatch(line([item('a')], [log('a', '2026-12-25')]).text, /止まって/);
  assert.match(line([item('a')], [log('a', '2026-12-25')]).text, /1日ぶん/, '1 日しか記録が無いときに、着ていない服の話をしない');
  assert.deepEqual(line([item('a')], [log('a', '2026-12-30')]).route, plan, 'きょうの分がまだなら、記録をすすめる');
  assert.deepEqual(line([item('a')], [log('a', TODAY)]).route, { tab: 'calendar', view: 'main' });
  assert.match(line([item('a'), item('b')], often('a', 90)).text, /しばらく着ていない服が1着/);
  assert.match(line([item('a'), item('b', { price: 9000, createdAt: NOW })], [...often('a', 21), log('b', TODAY)]).text, /「服b」は、次に着ると1回あたりが¥9,000から¥4,500/);
  assert.match(line([item('b', { price: 9000, createdAt: NOW, place: '洗濯中' })], [log('b', TODAY)]).text, /日ぶん/, '手元に無い服は、すすめない');
  assert.match(line([item('b', { price: 9000, createdAt: NOW, seasons: ['夏'] })], [log('b', TODAY)]).text, /日ぶん/, 'いまの季節でない服も、すすめない');
  assert.match(line([item('b', { price: 9000, createdAt: NOW, wornBefore: 2 })], [log('b', TODAY)]).note, /これまでに約3回/, '登録する前の回数は、だいたいの数');
  assert.match(line([item('a')], often('a', 90)).text, /着ていないものはありません|今月は\d+日/);
});

test('いまの季節に着られる服', () => {
  const at = (day) => [[], ['冬'], ['夏', '秋']].map((seasons) => inSeason(item('a', { seasons }), day));
  assert.deepEqual([at(TODAY), at('2026-07-01'), at('2026-10-01')], [[true, true, false], [true, false, true], [true, false, true]], '季節の入っていない服は、いつでも');
});

test('きょうの一言は、日替わりで、どれも一度は出る', () => {
  const items = [item('a', { price: 990 }), ...['b', 'c', 'd'].map((id) => item(id, { category: '靴' })), item('e', { price: 9000, createdAt: NOW })];
  const wishes = [{ state: 'skipped', price: 5000 }];
  const seen = new Set();
  for (let n = 0; n < 5; n++) {
    const today = shiftDays(TODAY, n);
    const logs = [...often('a', 90), log('a', '2026-12-30'), log('e', '2026-12-31')];
    const wears = wearStats(logs, items, today);
    const { idle } = unworn(items, logs, wears, today);
    seen.add(headline({ today, active: items, logs, wears, wishes, idle, costs: byCost(items, wears) }).text.replace(/[\d,¥]+/g, 'N'));
  }
  assert.equal(seen.size, 4, [...seen].join(' / '));
});

test('1 回あたりが、この 1 週間で区切りの金額を下回った服を知らせる', () => {
  const items = [item('a', { price: 1000, createdAt: NOW })];
  const text = (logs) => { const wears = wearStats(logs, items, TODAY); return headline({ today: TODAY, active: items, logs, wears, wishes: [], idle: null, costs: byCost(items, wears) }).text; };
  const old = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => log('a', d));
  assert.match(text([...old, log('a', TODAY), log('a', '2026-12-28')]), /「服a」は、1回あたり¥200まで下がりました/);
  assert.doesNotMatch(text([...old, log('a', '2026-12-04'), log('a', TODAY), log('a', '2026-12-05')]), /下がりました/, '¥200 を下回ったのは、前のこと');
});

test('ひとまとめにしても、手放した服と先の日付の数え方が変わらない', () => {
  const items = [item('a', { price: 2000 }), item('b', { price: 3000, disposedAt: NOW }), item('c'), item('d', { price: 600 }), item('e', { price: 9000 })];
  const s = summary(closet(items, [log('a', TODAY), log('a', '2026-12-01'), log('b', '2026-11-02'), log('d', '2026-12-01'), log('e', '2026-11-30'), log('c', '2027-01-02')]));
  assert.deepEqual([s.thisMonth, s.lastMonth, s.unpriced, s.middle, s.money.total, s.idle, s.long, s.months.map((m) => m.wears)], [2, 2, 1, 1000, 14600, null, null, [2, 3]]);
  assert.equal(names(s.costs), 'dae', '手放した服は、1 回あたりの一覧に入れない');
  assert.deepEqual([s.wearable, s.often, s.skipped.total], [4, true, 0]);
});

test('「よく着る服」は、3 着を着て、どれかを 2 回着てから出す', () => {
  const items = ['a', 'b', 'c'].map((id) => item(id));
  const shows = (...logs) => summary(closet(items, logs)).often;
  assert.equal(shows(log('a', TODAY), log('b', TODAY), log('c', TODAY)), false, '1 日めは、どれも 1 回');
  assert.equal(shows(log('a', TODAY), log('a', '2026-12-30'), log('b', TODAY)), false, '2 着だけ');
  assert.equal(shows(log('a', TODAY), log('a', '2026-12-30'), log('b', TODAY), log('c', TODAY)), true);
});
