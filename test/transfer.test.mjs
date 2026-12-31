/**
 * 書き出しと読みこみの画面に出す数（src/lib/transfer.js）と、候補の並び（src/lib/options.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeBackup, readBackup } from '../src/lib/backup.js';
import { makeBackup } from '../src/lib/makeBackup.js';
import { tidyCoord, tidyItem } from '../src/lib/items.js';
import { moveOption, putBack, storeOption, storedOption, strays, whyNot, withOption, withOptions } from '../src/lib/options.js';
import { addedSince, brief, joinBackups, planImport, tally } from '../src/lib/transfer.js';
import { tidyWish } from '../src/lib/wishes.js';

const TODAY = '2026-12-31';
const NOW = new Date(2026, 11, 31, 8, 0).getTime();
const DAY = 86400000;
const item = (id, more = {}) => tidyItem({ id, name: `服${id}`, imageUrl: 'data:,', createdAt: NOW - 90 * DAY, ...more });
const log = (id, itemId, date) => ({ id, itemId, date, createdAt: NOW - 90 * DAY });
const coord = (id, itemIds, more = {}) => tidyCoord({ id, itemIds, createdAt: NOW - 30 * DAY, ...more });
const empty = { today: TODAY, items: [], wearLogs: [], coords: [], notes: [], wishes: [], photos: [], gone: [] };
const file = ({ today, ...data }, at = NOW) => readBackup(makeBackup({ ...empty, categories: [], colors: [], ...data }, new Date(at)));
/** 文は「服1着・着た記録1件」の形にして見くらべる。 */
const plan = (now, from, choice) => Object.fromEntries(Object.entries(planImport(now, from)(choice)).map(([k, v]) => [k, Array.isArray(v) ? v.join('・') : v]));

test('読みこむ前に、新しく入る・直す・いまのまま、を数えて見せる', () => {
  const now = { ...empty, items: [item('a', { updatedAt: NOW - 5 * DAY }), item('b', { updatedAt: NOW - 5 * DAY }), item('c')], wearLogs: [log('l1', 'a', '2026-12-01')] };
  const p = plan(now, file({ items: [item('a', { name: '直した', updatedAt: NOW }), item('b', { name: '古い', updatedAt: NOW - 9 * DAY }), item('c'), item('d')], wearLogs: [log('l1', 'a', '2026-12-01'), log('l2', 'd', '2026-12-02')] }));
  assert.equal(p.added, '服1着・着た記録1件');
  assert.equal(p.changed, '服1着');
  assert.equal(p.kept, '服2着・着た記録1件');
  assert.equal(p.total, '服2着・着た記録1件');
  assert.equal(p.size, 3);
  assert.deepEqual(p.put.items.map((i) => i.name), ['直した', '服d']);
});

test('書き出したばかりのファイルを読んでも、何も変わらない', () => {
  const now = { ...empty, items: [item('a'), item('b')], coords: [coord('k', ['a', 'b'])] };
  const p = plan(now, file(now));
  assert.equal(p.size, 0);
  assert.equal(p.added + p.changed + p.unsure + p.gone, '');
  assert.equal(p.kept, '服2着・コーデ1組');
});

test('画面で別の所に出るものは、分けて数える', () => {
  const data = {
    ...empty,
    items: [item('a'), item('b'), item('c', { disposedAt: NOW - DAY })],
    wearLogs: [log('l1', 'a', '2026-12-30'), log('l2', 'a', TODAY), log('l3', 'b', '2027-01-01')],
    coords: [coord('k1', ['a', 'b']), coord('k2', ['b', 'c'], { hidden: true })],
    wishes: [tidyWish({ id: 'w1', name: '上着', updatedAt: NOW }), tidyWish({ id: 'w2', name: '靴', state: 'skipped', updatedAt: NOW })],
    photos: [{ id: 'p', itemId: 'a', imageUrl: 'data:,' }],
    notes: [{ date: '2026-12-30', events: ['仕事'], updatedAt: NOW }, { date: '2026-12-29', events: [], updatedAt: NOW }],
  };
  const all = '服2着・着た記録2件・コーデ1組・手放した服1着・着る予定1件・考え中の服1着・買うか決めた服1着・2枚目からの写真1枚・日ごとのメモ1日分・すすめない組み合わせ1組';
  assert.equal(plan(empty, file(data)).added, all);
  assert.equal(plan(data, file(data)).kept, all);
  assert.equal(brief(tally(data, TODAY)), '服2着・着た記録2件など');
  assert.equal(brief(['服3着']), '服3着');
});

test('空にしたメモも、新しければ、いまのメモに代わる', () => {
  const now = { ...empty, items: [item('a')], notes: [{ date: '2026-12-30', events: ['仕事'], feel: '', memo: '', updatedAt: NOW - DAY }] };
  const p = plan(now, file({ items: [item('a')], notes: [{ date: '2026-12-30', events: [], updatedAt: NOW }] }));
  assert.deepEqual([p.size, p.changed, p.added], [1, '日ごとのメモ1日分', '']);
});

test('どちらが新しいか分からないもの・前に消したものは、選んだときだけ入る', () => {
  const now = { ...empty, items: [item('a', { memo: 'いま' })], gone: [{ id: 'x', at: NOW }] };
  const old = file({ items: [item('a', { memo: '前' }), item('x')] });
  const plain = plan(now, old);
  assert.deepEqual([plain.size, plain.unsure, plain.gone, plain.kept], [0, '服1着', '服1着', '服1着']);
  const prefer = plan(now, old, { preferFile: true });
  assert.deepEqual([prefer.size, prefer.changed, prefer.added, prefer.unsure, prefer.gone, prefer.kept], [1, '服1着', '', '服1着', '服1着', '']);
  const all = plan(now, old, { preferFile: true, revive: true });
  assert.deepEqual([all.size, all.added, all.changed, all.kept], [2, '服1着', '服1着', '']);
});

test('前に消した服の記録と写真も、「前に消したもの」に数える', () => {
  const now = { ...empty, items: [item('a')], gone: [{ id: 'x', at: NOW }] };
  const old = file({ items: [item('a'), item('x')], wearLogs: [log('l1', 'x', '2026-12-01'), log('l2', 'x', '2026-12-02')], photos: [{ id: 'p', itemId: 'x', imageUrl: 'data:,' }] });
  const plain = plan(now, old);
  assert.deepEqual([plain.size, plain.gone, plain.kept], [0, '服1着・着た記録2件・2枚目からの写真1枚', '服1着']);
  const all = plan(now, old, { revive: true });
  assert.deepEqual([all.size, all.added, all.gone, all.kept], [4, plain.gone, plain.gone, '服1着']);
  const without = plan(now, file({ items: [item('a')], wearLogs: [log('l1', 'x', '2026-12-01')] }), { revive: true });
  assert.equal(without.size, 0, '服の無い記録だけが入った');
  // 同じ日の記録を、こちらで消したあとに、ほかの端末で付け直したもの
  const again = plan({ ...empty, items: [item('a')], gone: [{ id: 'l1', at: NOW }] }, file({ items: [item('a')], wearLogs: [log('l1', 'a', '2026-12-01'), log('l3', 'a', '2026-12-01')] }));
  assert.deepEqual(again.put.wearLogs.map((l) => l.id), ['l3']);
  assert.equal(again.added, '着た記録1件');
});

test('もう無い服の記録が残っている、前の版のファイルでも、無いものを「いまのまま」と言わない', () => {
  const p = plan(empty, file({ items: [item('a')], wearLogs: [log('l1', 'a', '2026-12-01'), log('l2', '消した服', '2026-12-01')], coords: [coord('k', ['消した服', 'a'])] }));
  assert.deepEqual([p.added, p.kept, p.gone], ['服1着・着た記録1件', '', '']);
});

test('どの選び方でも、書きこむものは、はじめから合わせたときと同じ', () => {
  const now = {
    ...empty, items: [item('a', { memo: 'いま' }), item('b', { updatedAt: NOW }), item('c')], coords: [coord('k1', ['a', 'b'], { name: 'いま' })], gone: ['x', 'l9', 'k9'].map((id) => ({ id, at: NOW })),
    wearLogs: [log('l1', 'a', '2026-12-01')], notes: [{ date: '2026-12-30', events: [], feel: '', memo: 'いま', updatedAt: 0 }],
  };
  const from = file({
    items: [item('a', { memo: '前' }), item('b', { updatedAt: NOW - DAY }), item('c'), item('d'), item('x')], coords: [coord('k1', ['a', 'b'], { name: '前' }), coord('k2', ['d', 'x', 'a']), coord('k9', ['a', 'x'])],
    wearLogs: [log('l0', 'a', '2026-12-01'), log('l2', 'd', '2026-12-01'), log('l3', 'x', '2026-12-01'), log('l9', 'c', '2026-12-02')], photos: [{ id: 'p1', itemId: 'x', imageUrl: 'data:,' }, { id: 'p2', itemId: 'a', imageUrl: 'data:,' }],
    notes: [{ date: '2026-12-30', events: ['仕事'] }, { date: '2026-12-31', events: ['会食'] }],
  });
  for (const preferFile of [false, true]) {
    for (const revive of [false, true]) {
      const { put, size } = planImport(now, from)({ preferFile, revive });
      assert.deepEqual(put, mergeBackup(now, from, { preferFile, revive }).put);
      assert.equal(size, Object.values(put).flat().length);
    }
  }
});

test('いくつものファイルは、選んだ順番にかかわらず、新しい内容になる', () => {
  const spring = file({ items: [item('a', { name: '春', updatedAt: NOW - 200 * DAY }), item('b')], colors: ['紺'] }, NOW - 200 * DAY);
  const winter = file({ items: [item('a', { name: '冬', updatedAt: NOW - DAY }), item('c')], colors: ['紺', '黒'] }, NOW);
  for (const list of [[spring, winter], [winter, spring]]) {
    const all = joinBackups(list);
    assert.deepEqual(all.items.map((i) => i.name).sort(), ['冬', '服b', '服c']);
    assert.deepEqual(all.colors, ['紺', '黒']);
    assert.equal(all.exportedAt, NOW);
  }
});

test('いっしょに読んだファイルのうち、あとのファイルで消してあった服は、だまって戻さずに「前に消したもの」に数える', () => {
  const mark = (id, at) => ({ id, at });
  const spring = file({ items: [item('a'), item('x')], wearLogs: [log('l1', 'x', '2026-12-01'), log('l2', 'a', '2026-12-01')] }, NOW - 200 * DAY);
  const winter = file({ items: [item('a')], wearLogs: [], gone: [mark('x', NOW - DAY), mark('l1', NOW - DAY), mark('l2', NOW - DAY)] }, NOW);
  for (const list of [[spring, winter], [winter, spring]]) {
    const all = joinBackups(list);
    const p = plan(empty, all);
    assert.deepEqual([p.added, p.gone], ['服1着', '服1着・着た記録2件']);
    assert.equal(plan(empty, all, { revive: true }).added, '服2着・着た記録2件');
  }
  // 消したあとに「元に戻す」で戻したもの。あとのファイルに在れば、消したものではない。
  const undone = joinBackups([file({ items: [item('a')], gone: [mark('x', NOW - 9 * DAY)] }, NOW - 8 * DAY), file({ items: [item('a'), item('x')], wearLogs: [log('l1', 'x', '2026-12-01')] }, NOW)]);
  assert.deepEqual(undone.gone, []);
  assert.equal(plan(empty, undone).added, '服2着・着た記録1件');
  // 印だけのファイルは、読みこむものが無い。
  assert.throws(() => file({ gone: [mark('x', NOW)] }), /入っていませんでした/);
  // ほかの端末で消した写真が、この端末にはまだ在る。その印ごと書き出すと、新しい端末に写真が入らない。
  const photo = { id: 'p1', itemId: 'a', imageUrl: 'data:,', createdAt: 1 };
  const kept = file({ items: [item('a')], photos: [photo], gone: [mark('p1', NOW - DAY), mark('p2', NOW - DAY)] });
  assert.deepEqual(kept.gone.map((g) => g.id), ['p2']);
  assert.equal(plan(empty, kept).added, '服1着・2枚目からの写真1枚');
});

test('いくつものファイルの候補は、あとのファイルの並びにそろえ、前のファイルにしか無いものは「その他」の上に入る', () => {
  const colors = (list, at) => file({ items: [item('a')], colors: list }, at);
  const all = joinBackups([colors(['黒', 'ピンク', '紺', 'その他'], NOW - DAY), colors(['紺', '黒', 'その他'], NOW), colors([], NOW - 2 * DAY)]);
  assert.deepEqual(all.colors, ['紺', '黒', 'ピンク', 'その他']);
});

test('前の書き出しのあとに増えた数', () => {
  const data = { items: [item('a'), item('b', { createdAt: NOW })], wearLogs: [log('l1', 'a', '2026-12-01'), { ...log('l2', 'a', TODAY), createdAt: NOW }] };
  assert.deepEqual(addedSince('2026-12-30', data, TODAY), ['服1着', '着た記録1件']);
  assert.deepEqual(addedSince(TODAY, data, TODAY), []);
  assert.deepEqual(tally({ photos: Array(1234).fill({}) }), ['2枚目からの写真1,234枚']);
});

test('候補: 同じ名前は足せない・「その他」の上に入る・並べかえは端で止まる・候補に無い名前を見つける', () => {
  assert.equal(whyNot(['黒'], '紺'), '');
  assert.match(whyNot(['黒'], '黒'), /もうあります/);
  assert.match(whyNot(['黒'], ''), /入れてください/);
  assert.deepEqual(withOption(['黒', 'その他'], '紺'), ['黒', '紺', 'その他']);
  assert.deepEqual(withOption(['その他', '黒'], '紺'), ['その他', '黒', '紺']);
  assert.deepEqual(withOptions(['黒', 'その他'], ['紺', '黒', 'その他', '生成り']), ['黒', '紺', '生成り', 'その他']);
  assert.deepEqual(moveOption(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moveOption(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveOption(['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c']);
  assert.deepEqual(moveOption(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
  assert.deepEqual(strays([item('1', { color: '紺' }), item('2', { color: '黒' }), item('3', { color: '紺' }), item('4')], 'color', ['黒']), [['紺', 2]]);
});

test('候補: 消した名前を戻しても、そのあとに足したものと並べかえは残る', () => {
  const before = ['a', 'b', 'c', 'd'];
  assert.deepEqual(putBack(['a', 'c', 'd'], 'b', before), before);
  assert.deepEqual(putBack(['c', 'a', 'd', '足した'], 'b', before), ['c', 'a', 'b', 'd', '足した']);
  assert.deepEqual(putBack(['b', 'c', 'd'], 'a', before), before);
  assert.deepEqual(putBack(['c', 'd', 'b'], 'b', before), ['c', 'd', 'b'], 'もうあるときは、そのまま');
});

test('候補は、前の版とはちがう名前でしまう。前の版の画面が、閉じるときに古い並びを書いても戻らない', () => {
  const box = new Map();
  globalThis.localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)) };
  try {
    assert.equal(storedOption('categories'), null, '1 度も変えていない');
    const old = () => box.set('giga_closet_custom_categories', JSON.stringify(['トップス', '着物', '着物']));
    old();
    assert.deepEqual(storedOption('categories'), ['トップス', '着物'], '前の版で変えた並びは、引きつぐ（同じ名前は 1 つに）');
    assert.equal(storeOption('categories', ['トップス', '着物', 'ワンピース']), true);
    old();
    assert.deepEqual(storedOption('categories'), ['トップス', '着物', 'ワンピース']);
    storeOption('categories', null);
    assert.equal(storedOption('categories'), null, 'はじめの候補に戻したあとも、前の版の並びは出てこない');
    for (const broken of ['{', '[]', '3', '[1]']) { box.set('giga_closet_colors', broken); assert.equal(storedOption('colors'), null, broken); }
  } finally { delete globalThis.localStorage; }
});
