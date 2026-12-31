/**
 * コーデの画面で使う計算（src/lib/coords.js）の確かめ。
 */
process.env.TZ = 'Asia/Tokyo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COORD_STARS, COORD_VIEW, arrangeCoords, byFit, coordName, daysTogether, fromTop, heard, sameSet, sceneOf, unmet, wearable, whyNone } from '../src/lib/coords.js';
import { tidyCoord, tidyItem, wearStats } from '../src/lib/items.js';

const WINTER = new Date(2026, 0, 15);
const TODAY = '2026-01-15';
const ALL = ['春', '夏', '秋', '冬'];
const item = (id, name, category, color, more = {}) => tidyItem({ id, name, category, color, seasons: ALL, createdAt: WINTER.getTime() - 86400000 * 100, ...more });
const CLOSET = [
  item('t1', '白いシャツ', 'トップス', 'ホワイト'), item('t2', 'ネイビーのニット', 'トップス', 'ネイビー'), item('t3', 'グレーのカーディガン', 'トップス', 'グレー'),
  item('b1', '黒のスラックス', 'ボトムス', 'ブラック'), item('b2', 'ベージュのスカート', 'ボトムス', 'ベージュ'),
  item('o1', 'グレーのコート', 'アウター', 'グレー'), item('d1', '紺のワンピース', 'ワンピース', 'ネイビー'),
  item('s1', '黒の革靴', '靴', 'ブラック'), item('h1', '黒のキャップ', '帽子', 'ブラック'),
];
const mapOf = (items) => new Map(items.map((i) => [i.id, i]));
const byId = mapOf(CLOSET);
const only = (ids, patch = {}) => CLOSET.filter((i) => ids.includes(i.id)).map((i) => ({ ...i, ...patch[i.id] }));
const coord = (id, itemIds, more = {}) => tidyCoord({ id, itemIds, createdAt: 1000 + Number(id.slice(1)), ...more });
const wearsOf = (days, items = CLOSET) => wearStats(Object.entries(days).flatMap(([date, ids]) => ids.map((itemId) => ({ id: itemId + date, itemId, date }))), items, TODAY);

test('同じ組み合わせかどうかは、並びを問わない', () => {
  assert.equal(sameSet(['a', 'b'], ['b', 'a']), true);
  assert.equal(sameSet(['a', 'b'], ['a', 'b', 'c']), false);
  assert.equal(sameSet(['a', 'b', 'c'], ['a', 'b']), false);
  assert.equal(sameSet([], []), true);
});

test('名前の無いコーデは、はじめの 2 着の名前で呼ぶ', () => {
  assert.equal(coordName(coord('c1', ['t1', 'b1', 's1']), byId), '白いシャツと黒のスラックス');
  assert.equal(coordName(coord('c1', ['t1', 'b1'], { name: '  懇談会の日 ' }), byId), '懇談会の日');
  assert.equal(coordName(coord('c1', ['消した服', 'b1']), byId), '黒のスラックス', '記録ごと消した服は、とばす');
  assert.equal(coordName(coord('c1', ['消した服']), byId), '名前のないコーデ');
});

test('着られるのは、手放しても消してもいない服だけ', () => {
  const some = mapOf([...only(['t1', 'b1'], { b1: { disposedAt: 1 } }), ...only(['s1'], { s1: { place: '洗濯中' } })]);
  assert.deepEqual(wearable(['t1', 'b1', 's1', '消した服'], some), ['t1', 's1'], '洗濯中の服は、着る人が決める');
});

test('服は、トップスから小物の順に見せる', () => {
  assert.deepEqual(fromTop(['h1', 's1', 'o1', 'b1', 't1'], byId), ['t1', 'b1', 'o1', 's1', 'h1']);
  assert.deepEqual(fromTop(['消した服', 's1', 't1'], byId), ['t1', 's1', '消した服']);
  const ids = ['t2', 't1']; fromTop(ids, byId);
  assert.deepEqual(ids, ['t2', 't1'], 'もとの並びを書きかえない');
});

test('全部そろって着た日だけを数え、先の日付は入れない', () => {
  const days = { '2026-01-10': ['t1', 'b1', 's1'], '2026-01-12': ['t1', 'b1'], '2026-01-14': ['s1', 'b1', 't1', 'o1'], '2026-01-20': ['t1', 'b1', 's1'] };
  const wears = wearsOf(days);
  assert.deepEqual(daysTogether(['t1', 'b1', 's1'], wears), ['2026-01-14', '2026-01-10']);
  assert.deepEqual(daysTogether(['t1', 'b1'], wears), ['2026-01-14', '2026-01-12', '2026-01-10']);
  assert.deepEqual([daysTogether(['t1', 't2'], wears), daysTogether(['消した服', 't1'], wears), daysTogether([], wears)], [[], [], []]);
});

test('コーデの一覧を、並べかえて、しぼる', () => {
  const list = [coord('c1', ['t1', 'b1'], { rating: 5, name: '懇談会の日', memo: '黒い靴下' }), coord('c2', ['t2', 'b1'], { rating: 3 }), coord('c3', ['t2', 'b2'], { rating: 0 }), coord('c4', ['t1', 'b2'], { rating: 5 }), coord('c5', ['t3', 'b1'], { rating: 2 })];
  const wears = wearsOf({ '2026-01-02': ['t1', 'b1'], '2026-01-10': ['t2', 'b2'], '2026-01-05': ['t1', 't2'] });
  const ids = (patch) => arrangeCoords(list, { ...COORD_VIEW, ...patch }, byId, wears).map((c) => c.id).join();
  assert.equal(ids({}), 'c5,c4,c3,c2,c1');
  assert.equal(ids({ sort: 'rating' }), 'c4,c1,c2,c5,c3', '同じ★なら、新しいほうが先');
  assert.equal(ids({ sort: 'rest' }), 'c5,c4,c2,c1,c3', '着ていないもの、着た日の古いものの順');
  assert.equal(ids({ sort: '知らない並べ方' }), 'c5,c4,c3,c2,c1');
  for (const [star, want] of [['5', 'c4,c1'], ['4', 'c4,c1'], ['3', 'c4,c2,c1'], ['low', 'c5'], ['none', 'c3'], ['知らない値', 'c5,c4,c3,c2,c1']]) assert.equal(ids({ star }), want, star);
  assert.equal(COORD_STARS.every(([, text]) => text), true);
  assert.equal(ids({ text: 'スラックス' }), 'c5,c2,c1', '服の名前');
  assert.equal(ids({ text: '懇談会' }), 'c1', 'コーデの名前');
  assert.equal(ids({ text: '黒い' }), 'c1', 'メモ');
  assert.equal(ids({ text: ' ニット　すらっくす ' }), 'c2', 'かなのちがいを気にせず、どの言葉も含むもの');
  assert.equal(ids({ text: 'スラックス', star: '3' }), 'c2,c1');
  assert.equal(list.map((c) => c.id).join(), 'c1,c2,c3,c4,c5', 'もとの並びを書きかえない');
});

test('合いそうな順は、足りない所に着る服を先に、重なる服を後ろにする', () => {
  const order = (ids, items = CLOSET, more = {}) => byFit(items, ids, { now: WINTER, ...more }).map((i) => i.id);
  const shirt = order(['t1']);
  assert.ok(['b1', 'b2'].includes(shirt[0]) && ['b1', 'b2'].includes(shirt[1]), `トップスだけなら、まずボトムス: ${shirt}`);
  assert.ok(shirt.indexOf('t2') > shirt.indexOf('o1'), `トップスどうしは後ろ: ${shirt}`);
  assert.ok(shirt.indexOf('t3') < shirt.indexOf('t2'), `カーディガンは、シャツに重ねてよい: ${shirt}`);
  assert.ok(shirt.indexOf('d1') > shirt.indexOf('s1'), `ワンピースは、トップスと重なる: ${shirt}`);
  const dress = order(['d1']);
  assert.ok(['t1', 't2', 'b1', 'b2'].every((id) => dress.indexOf(id) > dress.indexOf('o1')), `ワンピースなら、上下は後ろ: ${dress}`);
  const away = CLOSET.map((i) => (i.id === shirt[0] ? { ...i, place: '洗濯中' } : i));
  assert.equal(order(['t1'], away)[0], shirt[1], '手元に無い服は後ろ');
  const liked = order(['t1'], CLOSET, { coords: [coord('c1', ['t1', shirt[1]], { rating: 5 })] });
  assert.ok(liked.indexOf(shirt[1]) <= shirt.indexOf(shirt[1]), '高く評価したコーデの相手は、下がらない');
  assert.deepEqual(order([]), CLOSET.map((i) => i.id), '選んでいなければ、そのまま');
  assert.equal(new Set(shirt).size, CLOSET.length, '1 着も落とさない');
});

test('要望の、読みとれたことを返す', () => {
  assert.deepEqual(heard('スカートはなし、最高気温8度'), ['8度', 'スカートは使わない']);
  assert.deepEqual(heard('赤い服を使いたい'), ['レッドを使う']);
  assert.deepEqual(heard('帽子をかぶりたい'), ['帽子を使う'], '書いた言葉のまま返す');
  assert.deepEqual([heard(''), heard('なんかいい感じにして')], [[], []]);
});

test('使いたいと書いた服が案に無いとき、手元に無いのか、入らなかったのかを分ける', () => {
  const ask = (text, ids, items = CLOSET) => unmet(text, [{ itemIds: ids }], items, mapOf(items));
  assert.deepEqual(ask('赤い服を使いたい', ['t1', 'b1']), { none: ['レッドの服'], out: [] });
  assert.deepEqual(ask('スカートを使いたい', ['t1', 'b1']), { none: [], out: ['スカート'] });
  assert.deepEqual(ask('スカートを使いたい', ['t1', 'b2']), { none: [], out: [] });
  assert.deepEqual(ask('スカートを使いたい', ['t1', 'b1'], CLOSET.map((i) => (i.id === 'b2' ? { ...i, place: 'しまってある' } : i))), { none: ['スカート'], out: [] }, 'しまってある服は、手元に無い');
  assert.deepEqual(ask('パンツがいい', ['t1', 'b1']), { none: [], out: [] }, 'スラックスも、パンツのうち');
  assert.deepEqual(ask('パンツがいい', ['t1', 'b2']), { none: [], out: ['パンツ'] }, 'スカートは、パンツではない');
  assert.deepEqual(ask('帽子をかぶりたい', ['t1', 'b1']), { none: [], out: ['帽子'] }, 'キャップも帽子のうち');
  assert.deepEqual(ask('スカートはなし', ['t1', 'b1']), { none: [], out: [] });
});

test('その日の行事に合う場面を選んでおく', () => {
  for (const [events, want] of [[['懇談会'], '仕事'], [['授業参観', '会食'], '仕事'], [['運動会'], '動く日'], [['卒業式'], '式典'], [['お出かけ'], 'デート'], [['会食'], '仕事'], [['飲み会'], 'デート'], [['読み聞かせ'], ''], [[], '']]) assert.equal(sceneOf(events), want, events.join());
});

test('コーデを作れないわけと、次にすること', () => {
  const tops = whyNone(only(['t1', 't2']));
  assert.deepEqual([tops.next, tops.text.includes('ボトムスが要ります')], ['add', true]);
  const shoes = whyNone(only(['s1', 'h1']));
  assert.ok(shoes.text.includes('トップスとボトムスが要ります'), shoes.text);
  const wash = whyNone(only(['t1', 'b1', 'b2'], { b1: { place: '洗濯中' }, b2: { place: '洗濯中' } }));
  assert.deepEqual([wash.next, wash.place, wash.text.includes('（2着）')], ['place', '洗濯中', true]);
  const most = whyNone(only(['t1', 'b1', 'b2'], { t1: { place: '洗濯中' }, b1: { place: 'しまってある' }, b2: { place: 'しまってある' } }));
  assert.deepEqual([most.next, most.place], ['place', 'しまってある'], 'いちばん多い置き場所');
  const lone = whyNone(only(['t1', 'b1'], { t1: { place: '洗濯中' } }), 't1');
  assert.equal(lone.next, 'change', '主役に選んだ服は、手元に無くても使う');
  const stored = whyNone(only(['t1', 't2', 'b1'], { t2: { place: '洗濯中' }, b1: { place: '洗濯中' } }), 't1');
  assert.ok(stored.next === 'place' && !stored.text.includes('トップス'), stored.text);
  assert.equal(whyNone(only(['d1', 's1'])).next, 'change', 'ワンピースがあれば、上下は要らない');
  const enough = whyNone(only(['t1', 'b1', 't2']));
  assert.deepEqual([enough.next, enough.text.includes('合わない')], ['change', false]);
  assert.ok(whyNone(only(['t1', 'b1']), null, true).text.includes('「合わない」と答えた組み合わせと、★1・★2のコーデは出しません'));
});
