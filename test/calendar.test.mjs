/**
 * カレンダーの計算（src/lib/calendar.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byWeek, coordOrder, dayByKey, dayIn, dressed, isMain, jpMonth, lastTimes, monthDays, monthSummary, pickOrder, quickSets, sameSet, shiftMonth, weekName } from '../src/lib/calendar.js';
import { tidyNote, wornByDay } from '../src/lib/days.js';
import { tidyCoord, tidyItem, wearStats } from '../src/lib/items.js';

const TODAY = '2026-12-31';
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, imageUrl: 'data:,', createdAt: 1, ...more });
const log = (itemId, date) => ({ id: `${itemId}${date}`, itemId, date, createdAt: 0 });
const mapOf = (items) => new Map(items.map((i) => [i.id, i]));

test('月の表は日曜から始まり、4 週から 6 週まで、すきまなく並ぶ', () => {
  const dec = monthDays('2026-12');   // 12 月 1 日は火曜
  assert.deepEqual([dec.blanks, dec.days.length, dec.rest, dec.days[0], dec.days[30]], [2, 31, 2, '2026-12-01', '2026-12-31']);
  assert.deepEqual(['2026-02', '2026-12', '2026-08', '2028-02'].map((m) => monthDays(m).weeks), [4, 5, 6, 5], '2026年2月は 4 週、8月は 6 週');
  assert.equal(monthDays('2028-02').days.length, 29, 'うるう年');
  // 10 年ぶん、曜日が 1 つずつ進んでいるか
  for (let n = 0; n < 120; n++) {
    const { blanks, days, rest, weeks } = monthDays(shiftMonth('2020-01', n));
    assert.equal(blanks + days.length + rest, weeks * 7);
    assert.ok(blanks < 7 && rest < 7);
    assert.equal(new Date(`${days[0]}T12:00:00+09:00`).getUTCDay(), blanks, days[0]);
  }
});

test('月を変えると、その月の同じ日。無ければ月の終わり。今月なら、きょう', () => {
  assert.equal(dayIn('2026-11', '2026-12-14', TODAY), '2026-11-14');
  assert.equal(dayIn('2026-11', '2026-12-31', TODAY), '2026-11-30');
  assert.equal(dayIn('2027-02', '2027-01-31', TODAY), '2027-02-28');
  assert.equal(dayIn('2026-12', '2026-11-14', TODAY), '2026-12-31', '今月に戻ったら、きょう');
  assert.deepEqual([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1), shiftMonth('2026-12', -12)], ['2027-01', '2025-12', '2025-12']);
  assert.equal(jpMonth('2026-02'), '2026年2月');
});

test('矢印・Home・End・PageUp・PageDown で日が動く', () => {
  const go = (key, date) => dayByKey(key, date, TODAY);
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((k) => go(k, '2026-12-01')), ['2026-11-30', '2026-12-02', '2026-11-24', '2026-12-08'], '端まで行くと月が変わる');
  assert.equal(go('ArrowRight', '2026-12-31'), '2027-01-01');
  assert.deepEqual([go('Home', '2026-12-16'), go('End', '2026-12-16')], ['2026-12-13', '2026-12-19'], '水曜から、週の日曜と土曜へ');
  assert.deepEqual([go('Home', '2026-12-03'), go('End', '2026-12-30')], ['2026-12-01', '2026-12-31'], '月の外へは出ない');
  assert.deepEqual([go('Home', '2026-12-13'), go('End', '2026-12-19')], ['2026-12-13', '2026-12-19']);
  assert.deepEqual([go('PageUp', '2026-12-31'), go('PageDown', '2026-11-05')], ['2026-11-30', '2026-12-31']);
  assert.equal(go('Enter', '2026-12-31'), null);
  assert.equal(go('toString', '2026-12-31'), null);
});

test('月のまとめは、着る予定を「着た」に数えない', () => {
  const byDay = wornByDay([log('a', '2026-12-01'), log('b', '2026-12-01'), log('a', '2026-12-01'), log('a', '2026-12-31'), log('a', '2026-11-30'), log('a', '2027-01-02'), log('b', '2027-01-02')]);
  assert.deepEqual(monthSummary('2026-12', byDay, TODAY), { days: 2, wears: 3, planDays: 0 });
  assert.deepEqual(monthSummary('2027-01', byDay, TODAY), { days: 0, wears: 0, planDays: 1 });
  assert.deepEqual(monthSummary('2026-12', byDay, '2026-12-15'), { days: 1, wears: 2, planDays: 1 }, '月の途中では、先の日を分ける');
});

test('その日の服は、上に着るものから並べ、消した服は飛ばす', () => {
  const list = [item('shoes', { category: '靴' }), item('low', { category: 'ボトムス' }), item('bag', { category: 'バッグ' }), item('up', { category: 'トップス' }), item('coat', { category: 'アウター' }), item('one', { category: 'その他', name: '紺のワンピース' }), item('?', { category: 'なぞ', name: 'なにか' }), item('up2', { category: 'トップス', createdAt: 9 })];
  assert.deepEqual(dressed([...list.map((i) => i.id), 'gone'], mapOf(list)).map((i) => i.id), ['one', 'up2', 'up', 'coat', 'low', 'shoes', 'bag', '?']);
  assert.deepEqual(dressed(undefined, mapOf(list)), []);
  assert.deepEqual(list.filter(isMain).map((i) => i.id), ['low', 'up', 'coat', 'one', 'up2']);
  assert.ok(sameSet(['a', 'b'], ['b', 'a']) && !sameSet(['a'], ['a', 'b']) && !sameSet(['a', 'c'], ['a', 'b']));
});

test('前の同じ行事は、同じ日なら 1 つにまとめ、先の予定は数えない', () => {
  const notes = [['2026-06-12', ['授業参観', '懇談会']], ['2026-09-01', ['懇談会']], ['2026-11-20', ['授業参観']], ['2027-01-05', ['懇談会']]].map(([date, events]) => tidyNote({ date, events }));
  const worn = wornByDay([log('a', '2026-06-12'), log('b', '2026-06-12'), log('c', '2026-11-20')]);
  assert.deepEqual(lastTimes(['懇談会', '授業参観'], TODAY, notes, worn), [{ date: '2026-11-20', itemIds: ['c'], events: ['授業参観'] }, { date: '2026-06-12', itemIds: ['a', 'b'], events: ['懇談会'] }]);
  assert.deepEqual(lastTimes(['懇談会', '授業参観'], '2026-10-01', notes, worn), [{ date: '2026-06-12', itemIds: ['a', 'b'], events: ['懇談会', '授業参観'] }]);
  assert.deepEqual(lastTimes(['式典'], TODAY, notes, worn), []);
});

test('すぐ入れられる組は、前の行事・前の日・1年前の順。手放した服は入れない', () => {
  const notes = [tidyNote({ date: '2026-12-17', events: ['懇談会'] })];
  const worn = wornByDay([log('a', '2026-12-17'), log('x', '2026-12-17'), log('b', '2026-12-30'), log('c', '2025-12-29'), log('d', '2026-01-01')]);
  const sets = (more) => quickSets({ date: TODAY, today: TODAY, events: ['懇談会'], notes, worn, can: (id) => id !== 'x', ...more });
  assert.deepEqual(sets(), [{ name: '前の懇談会', date: '2026-12-17', itemIds: ['a'] }, { name: 'きのうの服', date: '2026-12-30', itemIds: ['b'] }, { name: '去年の今ごろ', date: '2026-01-01', itemIds: ['d'] }]);
  assert.deepEqual(sets({ events: [], can: (id) => id === 'c' }), [], '去年の今ごろは、いちばん近い日だけ');
  assert.deepEqual(sets({ date: '2026-12-24' }).map((s) => s.name), ['前の懇談会', '去年の今ごろ'], '前の行事と前の日が同じ日なら、1 つだけ出す');
  assert.deepEqual(sets({ date: '2026-12-24', events: [] }).map((s) => s.name), ['前に着た服', '去年の今ごろ']);
  assert.deepEqual(sets({ date: '2026-12-18', events: [] }).map((s) => s.name)[0], '前の日の服');
  assert.deepEqual(sets({ date: '2026-12-25', events: [] }).map((s) => s.name), ['去年の今ごろ'], '8 日より前は、前の日として出さない');
  assert.deepEqual(sets({ date: '2026-06-01', events: [] }), [], '近い日に何も無い');
  const more = wornByDay([log('b', TODAY)]);
  assert.deepEqual(quickSets({ date: '2027-01-01', today: TODAY, events: [], notes, worn: more, can: () => true }).map((s) => s.name), ['きょうの服']);
  const again = wornByDay([log('b', '2026-12-30'), log('a', '2026-12-30'), log('a', '2025-12-31'), log('b', '2025-12-31')]);
  assert.deepEqual(quickSets({ date: TODAY, today: TODAY, events: [], notes, worn: again, can: () => true }).map((s) => s.name), ['きのうの服'], '同じ服の組は、1 つだけ出す');
});

test('選ぶ一覧は、その日の季節によく着る服が先', () => {
  const items = [item('summer', { seasons: ['夏'] }), item('coat', { seasons: ['冬'] }), item('knit', { seasons: ['冬', '秋'] }), item('new', { createdAt: 9 }), item('jeans'), item('wash', { place: '洗濯中' })];
  const logs = [...['01', '02', '03'].map((d) => log('summer', `2026-07-${d}`)), log('knit', '2026-12-01'), log('knit', '2026-12-02'), log('coat', '2026-12-03'), ...['01', '02', '03', '04'].map((d) => log('jeans', `2026-05-${d}`)), ...['05', '06', '07'].map((d) => log('wash', `2026-12-${d}`))];
  const wears = wearStats(logs, items, TODAY);
  assert.deepEqual(pickOrder(items, wears, TODAY).map((i) => i.id), ['knit', 'coat', 'jeans', 'new', 'wash', 'summer'], '洗濯中の服は、手元の服のあと');
  assert.deepEqual(pickOrder(items, wears, '2026-07-10').map((i) => i.id), ['summer', 'jeans', 'new', 'wash', 'knit', 'coat'], '夏の日を選べば、夏の服が先');
  // 3 月になった次の日も、このところ着ている冬の服を、春の服の後ろへ回さない。
  const march = [item('spring', { seasons: ['春'], createdAt: 9 }), item('boots', { seasons: ['冬'] }), item('down', { seasons: ['冬'] })];
  assert.deepEqual(pickOrder(march, wearStats([log('boots', '2027-02-20'), log('boots', '2027-02-24')], march, '2027-03-02'), '2027-03-02').map((i) => i.id), ['boots', 'spring', 'down']);
  const coords = [{ id: 'hot', itemIds: ['summer', 'jeans'], rating: 5 }, { id: 'warm', itemIds: ['knit', 'jeans'], rating: 3, createdAt: 1 }, { id: 'warm2', itemIds: ['coat', 'gone'], rating: 3, createdAt: 2 }, { id: 'best', itemIds: ['coat', 'jeans'], rating: 4 }].map(tidyCoord);
  assert.deepEqual(coordOrder(coords, mapOf(items), TODAY).map((c) => c.id), ['best', 'warm2', 'warm', 'hot']);
});

test('日ごとに見る：週ごとにまとめ、新しい順に並べる', () => {
  const weeks = byWeek(['2026-12-20', '2026-12-31', '2026-12-26', '2027-01-02', '2026-12-31']);
  assert.deepEqual(weeks, [{ from: '2026-12-27', dates: ['2027-01-02', '2026-12-31'] }, { from: '2026-12-20', dates: ['2026-12-26', '2026-12-20'] }]);
  assert.deepEqual(byWeek([]), []);
});

test('日ごとに見る：週の名前', () => {
  const name = (from) => weekName(from, '2026-12-31');
  assert.equal(name('2026-12-27'), '今週（12月27日〜2027年1月2日）');
  assert.equal(name('2026-12-20'), '先週（12月20日〜26日）');
  assert.equal(name('2027-01-03'), '来週（2027年1月3日〜9日）');
  assert.equal(name('2026-11-29'), '11月29日〜12月5日');
  assert.equal(name('2025-12-28'), '2025年12月28日〜2026年1月3日');
});
