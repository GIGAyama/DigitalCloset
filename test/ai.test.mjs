import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { TYPES, PATTERNS, pickUserCategory, typeInText, typesInText } from '../src/ai/catalog.js';
import { canonicalColor, colorShares, colorsInText, pickUserColor, rankColors } from '../src/ai/color.js';
import { findGarment, findRect } from '../src/ai/crop.js';
import { buildOutfits, explain, profile, readAs, readRequest, suggest } from '../src/ai/style.js';
import { candidates, describe, judgePurchase, missingOptions, priceInText, reading, remake, recreate, toMetadata } from '../src/ai/advice.js';
import { answer } from '../src/ai/chat.js';
import { tidyItem, wearStats } from '../src/lib/items.js';
import { tidyNote } from '../src/lib/days.js';
import { readMaterial, readPage } from '../src/ai/page.js';
import { decodeText, findBoxes, resample } from '../src/ai/text.js';
import { similarity } from '../src/ai/similarity.js';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const model = json('../src/ai/model.json');
const labels = json('../src/ai/labels.json');
const CATS = ['トップス', 'ボトムス', 'アウター', '靴', 'バッグ', 'アクセサリー', '帽子', 'その他'];
const COLS = ['ホワイト', 'ブラック', 'グレー', 'ネイビー', 'ブルー', 'ブラウン', 'ベージュ', 'レッド', 'グリーン', 'イエロー', 'その他'];
const WINTER = new Date(2026, 0, 15);

const WINTER_DAY = '2026-01-15';

const item = (id, name, category, color, seasons = [], more = {}) => tidyItem({ id, name, category, color, seasons, createdAt: WINTER.getTime() - 86400000 * 5, ...more });
const CLOSET = [
  item('t1', '白いTシャツ', 'トップス', 'ホワイト', ['春', '夏']),
  item('t2', 'ネイビーのニット', 'トップス', 'ネイビー', ['秋', '冬']),
  item('t3', '水色のシャツ', 'トップス', 'ブルー', ['春', '秋', '冬']),
  item('t4', '赤いパーカー', 'トップス', 'レッド', ['秋', '冬']),
  item('b1', '黒のスラックス', 'ボトムス', 'ブラック', ['春', '夏', '秋', '冬']),
  item('b2', 'ベージュのチノパンツ', 'ボトムス', 'ベージュ', ['春', '秋', '冬']),
  item('o1', 'グレーのコート', 'アウター', 'グレー', ['冬']),
  item('s1', '革靴', '靴', 'ブラック', []),
  item('s2', '白いスニーカー', '靴', 'ホワイト', []),
];
/** 見た結果の代わり。指定した種類・色だと、はっきり分かった形にする。 */
const seen = (type, color, pattern = 'solid', seed = 1) => ({
  vec: Int8Array.from({ length: 512 }, (_, i) => Math.round(100 * Math.sin(i * seed))),
  types: Object.fromEntries(labels.types.map((t) => [t, t === type ? 0.9 : 0.1 / 39])),
  patterns: Object.fromEntries(labels.patterns.map((p) => [p, p === pattern ? 0.9 : 0.01])),
  materials: { cotton: 1 }, colors: [{ name: color, score: 1 }],
});

test('重みのファイルが model.json と同じで、名前に中身の印が入っている', () => {
  const parts = Object.values(model).filter((m) => m.file);
  for (const m of parts) {
    const buf = readFileSync(new URL(`../public/${m.file}`, import.meta.url));
    const hash = createHash('sha256').update(buf).digest('hex');
    assert.equal(hash, m.sha256);
    assert.equal(buf.length, m.bytes);
    assert.ok(m.file.includes(hash.slice(0, 12)), '名前が同じままだと、端末が古い重みを使い続ける');
  }
  assert.equal(readdirSync(new URL('../public/ai/', import.meta.url)).filter((f) => f.endsWith('.onnx')).length, parts.length);
});

test('AI が見分ける種類・柄に、日本語の呼び名がすべてある', () => {
  assert.deepEqual(labels.types.filter((t) => !TYPES[t]), []);
  assert.deepEqual(labels.patterns.filter((p) => !(p in PATTERNS)), []);
  for (const [k, n] of [['type', 'types'], ['pattern', 'patterns'], ['material', 'materials'], ['color', 'colors']]) {
    assert.equal(Buffer.from(labels[`${k}Vectors`].data, 'base64').length, labels[n].length * labels.dim);
  }
});

test('呼び名を長い一致で読む', () => {
  assert.equal(typeInText('グレーのスウェットパンツ'), 'sweatpants');
  assert.equal(typeInText('白いTシャツ'), 'tshirt');
  assert.equal(typeInText('デニムジャケット'), 'denimjacket');
  assert.equal(typeInText('ポロシャツ'), 'polo');
  // AI が付けた名前を、アプリが別の種類と読み返さない（「ダウンジャケット」を「ジャケット」と読むと、季節も手入れも変わる）
  for (const [key, t] of Object.entries(TYPES)) assert.equal(typeInText(`ネイビーの${t.name}`), key, t.name);
  for (const [text, want] of [['ウルトラライトダウンジャケット', 'down'], ['スーツパンツ', 'slacks'], ['スーツのスカート', 'skirt'], ['スウェットパーカー', 'hoodie'], ['ニットワンピース', 'dress'], ['ドレスシューズ', 'leathershoes'], ['ドレスシャツ', 'shirt'], ['デニムスカート', 'skirt'], ['スーツ', 'tailored']]) assert.equal(typeInText(text), want, text);
  assert.deepEqual(typesInText('白いシャツにスウェットパンツとスニーカー'), ['sweatpants', 'sneakers', 'shirt']);
  assert.deepEqual(colorsInText('ワインレッドと白'), ['ホワイト', 'ワインレッド']);
});

test('利用者のカテゴリと色の候補に合わせる', () => {
  assert.equal(pickUserCategory('hoodie', CATS), 'トップス');
  assert.equal(pickUserCategory('sneakers', CATS), '靴');
  assert.equal(pickUserCategory('hoodie', ['パーカー', 'トップス']), 'パーカー');
  assert.equal(pickUserCategory('dress', CATS), 'その他');
  assert.equal(pickUserCategory('dress', ['トップス']), '未分類');
  assert.equal(pickUserColor('水色', COLS), 'ブルー');
  assert.equal(pickUserColor('パープル', COLS), 'その他');
  assert.equal(pickUserColor('ブラック', ['黒', '白']), '黒');
  assert.equal(canonicalColor('紺色'), 'ネイビー');
});

test('背景ではなく、真ん中の服の色を読む', () => {
  const w = 60;
  const px = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const inside = x > 14 && x < 46 && y > 10 && y < 50;
    px.set(inside ? [30, 41, 67, 255] : [190, 40, 50, 255], (y * w + x) * 4);
  }
  const even = Object.fromEntries(labels.colors.map((c) => [c, 1 / labels.colors.length]));
  assert.equal(rankColors(colorShares(px, w, w), even)[0].name, 'ネイビー');
});

test('分からないことは、登録の内容に入れない', () => {
  const m = toMetadata([seen('shirt', '水色', 'stripe')], CATS, COLS);
  assert.deepEqual([m.name, m.color], ['水色のストライプシャツ', 'ブルー']);
  assert.equal(m.category, 'トップス');
  for (const k of ['brand', 'price', 'purchaseYear', 'material']) assert.ok(!(k in m), `${k} を空で上書きしてしまう`);
  // 品質表示だけの写真。服が写っていないのに、種類や色を言い当てない
  assert.deepEqual(toMetadata([], CATS, COLS, { isPage: true, material: '綿100%' }), { material: '綿100%' });
  const named = toMetadata([], CATS, COLS, { isPage: true, name: 'BLACK DOWN JACKET', price: 100 });
  assert.deepEqual([named.name, named.category, named.color, named.seasons], ['BLACK DOWN JACKET', 'アウター', 'ブラック', ['冬']], '商品名から分かることは入れる');
});

test('候補に無い色でも、名前は見たままの色にし、足すとよい候補を返す', () => {
  const look = seen('dress', 'ピンク', 'floral');
  const m = toMetadata([look], CATS, COLS);
  assert.deepEqual([m.name, m.color, m.category], ['ピンクの花柄ワンピース', 'レッド', 'その他']);
  assert.deepEqual(missingOptions(reading([look]), CATS, COLS), { color: 'ピンク', category: 'ワンピース' });
  assert.deepEqual(missingOptions(reading([look]), [...CATS, 'ワンピース'], [...COLS, 'ピンク']), {});
  assert.equal(toMetadata([seen('shirt', 'ネイビー')], CATS, ['紺', '白']).name, '紺のシャツ', '利用者の呼び名があれば、それを使う');
});

test('見立てを選び直すと、名前・カテゴリ・季節・手入れも変わる', () => {
  const r = reading([seen('tshirt', '水色', 'stripe')]);
  assert.deepEqual([r.types[0], r.types.length, r.colors[0], r.pattern, r.sure], ['tshirt', 3, '水色', 'stripe', true]);
  const knit = describe({ ...r, type: 'knit', color: 'ネイビー' }, CATS, COLS);
  assert.deepEqual([knit.name, knit.category, knit.color, knit.seasons], ['ネイビーのストライプニット', 'トップス', 'ネイビー', ['秋', '冬']]);
  assert.match(knit.advice, /平らに/);
  assert.equal(reading([{ ...seen('shirt', '水色'), types: { shirt: 0.5, blouse: 0.4 } }]).sure, false, '自信が無いときは、確かめてもらう');
});

test('種類を選び直すと、見た目から入れた素材も変わる。商品ページの組成は、決めつけない', () => {
  const r = reading([seen('knit', 'ネイビー')]);
  assert.equal(remake(r, { type: 'knit' }, CATS, COLS).material, toMetadata([seen('knit', 'ネイビー')], CATS, COLS).material);
  assert.equal(remake(r, { type: 'shirt' }, CATS, COLS).material, '', '「ニット」が残らない');
  assert.equal('material' in remake(reading([seen('knit', 'ネイビー')], { isPage: true }), { type: 'shirt' }, CATS, COLS), false);
});

test('基準の服を必ず含み、2着以上で、同じ場所の服を重ねない', () => {
  const closet = CLOSET.map((i) => profile(i));
  for (const base of closet) {
    const list = buildOutfits(closet, { base, req: readRequest('', WINTER) });
    assert.ok(list.length > 0, base.name);
    for (const { parts } of list) {
      assert.ok(parts.includes(base) && parts.length >= 2);
      const slots = parts.filter((p) => !p.inner).map((p) => p.slot);
      assert.equal(new Set(slots).size, slots.length);
      assert.ok(explain(parts, readRequest('', WINTER)).length > 5);
    }
  }
});

test('要望どおりに選ぶ（寒い・仕事・色の指定と打ち消し）', () => {
  const closet = CLOSET.map((i) => profile(i));
  const first = (t) => buildOutfits(closet, { req: readRequest(t, WINTER), count: 1 })[0].parts.map((p) => p.id);
  assert.ok(first('寒い日').includes('o1'));
  assert.ok(first('仕事').includes('b1') && !first('仕事').includes('t4'));
  assert.ok(first('赤を使いたい').includes('t4'));
  assert.ok(!first('黒以外で').includes('b1'));
});

test('打ち消しの言葉を、逆に読まない', () => {
  const read = (t) => { const r = readRequest(t, WINTER); return [r.want.join(), r.avoid.join()]; };
  assert.deepEqual(read('スカートじゃないコーデにして'), ['', 'skirt']);
  assert.deepEqual(read('スカートではないコーデ'), ['', 'skirt']);
  assert.deepEqual(read('革靴は避けたい'), ['', 'leathershoes']);
  assert.deepEqual(read('白いシャツに黒以外のパンツ'), ['ホワイト,shirt,pants', 'ブラック']);
  assert.deepEqual(read('スニーカーじゃなくて革靴がいい'), ['leathershoes', 'sneakers']);
  assert.deepEqual(read('ニットは着たくない、青で'), ['ブルー', 'knit']);
  assert.deepEqual(read('アウターなしで'), ['', 'outer']);
  assert.deepEqual(read('同じコーデを何回も着たくない'), ['', '']);
  for (const [t, id] of [['革靴は避けたい', 's1'], ['アウターなしで、寒い日', 'o1'], ['黒を使わない', 'b1']]) for (const o of suggest({ request: t, items: CLOSET, now: WINTER, today: WINTER_DAY })) assert.ok(!o.itemIds.includes(id), t);
  assert.deepEqual(readAs(readRequest('28度の休日、スカートはなし', WINTER)), ['気軽に過ごす日', '28度', 'スカートは使わない']);
  assert.deepEqual(readAs(readRequest('お出かけに、赤い帽子で', WINTER)), ['お出かけ', 'レッド・帽子を使う']);
});

test('帽子とバッグは、頼まれたときだけ足す。「合わない」と答えた組み合わせは、着る場所が 1 つでも出さない', () => {
  const items = [...CLOSET, item('h1', '黒いニット帽', '帽子', 'ブラック', ['秋', '冬']), item('h2', '麦わら帽子', '帽子', 'ベージュ', ['夏']), item('g1', '黒いトートバッグ', 'バッグ', 'ブラック')];
  const list = (request, more = {}) => suggest({ request, items, now: WINTER, today: WINTER_DAY, ...more });
  assert.ok(list('寒い日').every((o) => !o.itemIds.some((id) => ['h1', 'h2', 'g1'].includes(id))));
  for (const o of list('帽子をかぶりたい')) { assert.ok(o.itemIds.includes('h1') && !o.itemIds.includes('g1'), o.itemIds.join()); assert.match(o.reason, /「黒いニット帽」も合わせます/); }
  assert.ok(list('帽子とバッグも').every((o) => o.itemIds.includes('h1') && o.itemIds.includes('g1')));
  assert.ok(list('帽子はなしで、バッグを持つ').every((o) => !o.itemIds.includes('h1') && o.itemIds.includes('g1')));

  const few = [item('d', '紺のワンピース', 'ワンピース', 'ネイビー', ['春', '夏', '秋', '冬']), item('s', '黒い靴', '靴', 'ブラック', ['春', '夏', '秋', '冬'])];
  const ids = (coords) => suggest({ items: few, coords, now: WINTER, today: WINTER_DAY }).map((o) => o.itemIds.join());
  assert.deepEqual(ids([]), ['d,s']);
  assert.deepEqual(ids([{ itemIds: ['d', 's'], rating: 1, hidden: true }]), []);
});

test('前の日までに見せた組は、ほかにあれば後にする。無ければ、また出す', () => {
  const list = (past) => suggest({ items: CLOSET, past, now: WINTER, today: WINTER_DAY, count: 1 }).map((o) => o.itemIds);
  const days = [];
  for (let n = 0; n < 4; n++) days.push(...list(days));
  assert.equal(new Set(days.map((ids) => ids.join())).size, 4, '4 日とも、ちがう組から始まる');
  const few = [item('d', '紺のワンピース', 'ワンピース', 'ネイビー', ['冬']), item('s', '黒い靴', '靴', 'ブラック', ['冬'])];
  assert.equal(suggest({ items: few, past: [['d', 's']], now: WINTER, today: WINTER_DAY }).length, 1);
});

test('「合わない」と答えた組の 1 着が洗濯中でも、残りの服の組み合わせは出す', () => {
  const all = ['春', '夏', '秋', '冬'];
  const [shirt, skirt, coat, other] = [item('a', '白いシャツ', 'トップス', 'ホワイト', all), item('b', '黒いスカート', 'ボトムス', 'ブラック', all), item('c', 'グレーのコート', 'アウター', 'グレー', ['秋', '冬']), item('e', 'ネイビーのコート', 'アウター', 'ネイビー', ['秋', '冬'])];
  const coords = [{ itemIds: ['a', 'b', 'c'], rating: 1, hidden: true }];
  const sets = (items) => suggest({ items, coords, now: WINTER, today: WINTER_DAY }).map((o) => [...o.itemIds].sort().join());
  assert.ok(!sets([shirt, skirt, coat, other]).includes('a,b,c'), '答えたとおりの組は出さない');
  assert.ok(sets([shirt, skirt, { ...coat, place: '洗濯中' }, other]).includes('a,b,e'), 'コートが洗濯中のとき');
  assert.ok(sets([shirt, skirt, { ...coat, disposedAt: 1 }, other]).includes('a,b,e'), 'コートを手放したあと');
  const shoes = item('s', '黒い靴', '靴', 'ブラック', all);
  coords[0].itemIds = ['a', 'b', 's'];
  assert.deepEqual(sets([shirt, skirt, { ...shoes, disposedAt: 1 }, item('t', '茶色の靴', '靴', 'ブラウン', all)]), [], '靴だけがちがっても、中心の服が同じなら出さない');
});

test('主役の服の色で、全身をそろえてしまわない', () => {
  const items = [item('g', 'グレーのスラックス', 'ボトムス', 'グレー'), item('x', 'グレーのシャツ', 'トップス', 'グレー', ['春', '夏', '秋', '冬']), item('y', '白いシャツ', 'トップス', 'ホワイト', ['春', '夏', '秋', '冬'])];
  assert.ok(suggest({ request: 'グレーのスラックスに合う服は？', items, base: { id: 'g' }, now: WINTER, count: 1 })[0].itemIds.includes('y'));
});

test('自分で選んだ主役の服がほかにあるときは、別の服を「主役」と言わない', () => {
  const items = [item('k', 'ネイビーのニット', 'トップス', 'ネイビー'), item('j', 'デニムパンツ', 'ボトムス', 'ブルー')];
  const reason = (id) => suggest({ request: '', items, base: { id }, now: WINTER, count: 1 })[0].reason;
  assert.match(reason('k'), /「デニムパンツ」のブルーが目を引くように/);
  assert.match(reason('j'), /「デニムパンツ」のブルーを主役にして/);
});

test('冬でも羽織りがあればシャツを選べ、カーディガンの中には着る服を足す', () => {
  const shirt = item('w1', '白いシャツ', 'トップス', 'ホワイト', ['春', '夏', '秋']);
  const pants = item('w2', '黒のスラックス', 'ボトムス', 'ブラック');
  const coat = item('w3', 'グレーのコート', 'アウター', 'グレー', ['秋', '冬']);
  const [o] = suggest({ request: '仕事', items: [shirt, pants, coat], now: WINTER, count: 1 });
  assert.deepEqual([...o.itemIds].sort(), ['w1', 'w2', 'w3']);
  assert.ok(!/冬向きの服ではない/.test(o.reason), o.reason);
  const cardigan = item('w4', 'ネイビーのカーディガン', 'トップス', 'ネイビー', ['秋', '冬']);
  const [c] = suggest({ request: '仕事', items: [shirt, pants, coat, cardigan], base: { id: 'w4' }, now: WINTER, count: 1 });
  assert.ok(c.itemIds.includes('w1') && c.itemIds.includes('w4'), c.itemIds.join());
  assert.match(c.reason, /中には「白いシャツ」を着ます/);
});

test('主役の服が季節に合わないことは、案ごとにくり返さず、1 回だけ伝える', () => {
  const list = suggest({ request: '', items: CLOSET, base: { id: 't1' }, now: WINTER });
  assert.match(list.note, /「白いTシャツ」は冬向きの服ではない/);
  assert.ok(list.length > 1 && list.every((o) => !o.reason.includes('「白いTシャツ」は冬向き')));
});

test('きのう着た服は後まわしにし、長く着ていない服は、合うときだけ前に出す', () => {
  const closet = CLOSET.map((i) => profile(i));
  const pick = (more) => buildOutfits(closet, { req: readRequest('仕事', WINTER), count: 1, ...more })[0].parts.map((p) => p.id);
  const first = pick({});
  const worn = first.find((id) => id.startsWith('t'));
  assert.ok(!pick({ tired: new Map([[worn, 0.5]]) }).includes(worn), '同じ服が続けて出る');
  // ほかに選べる服が無ければ、きのう着た服でも答える
  const two = [profile(CLOSET[0]), profile(CLOSET.find((i) => i.id === 'b1'))];
  assert.equal(buildOutfits(two, { req: readRequest('', WINTER), tired: new Map(two.map((p) => [p.id, 0.5])) }).length, 1);
  // 季節の合わない服は、長く着ていなくても出さない
  const summer = profile(item('s9', '半袖シャツ', 'トップス', 'ホワイト', ['夏']));
  const out = buildOutfits([...closet, summer], { req: readRequest('', WINTER), count: 1, idle: new Map([['s9', 200]]) })[0].parts.map((p) => p.id);
  assert.ok(!out.includes('s9'));
});

const SMART = [
  item('n1', '白のブラウス', 'トップス', 'ホワイト', ['春', '夏', '秋']), item('n2', '黒のスーツジャケット', 'アウター', 'ブラック', ['春', '夏', '秋', '冬']),
  item('n3', '黒のフォーマルワンピース', 'その他', 'ブラック', ['春', '夏', '秋', '冬']), item('n4', '黒のランニングシューズ', '靴', 'ブラック'), item('n5', '黒のジャージ', 'ボトムス', 'ブラック', ['春', '秋', '冬']),
  item('n6', '黒のダウンジャケット', 'アウター', 'ブラック', ['冬']),
];
const picked = (request, now, more = {}) => suggest({ request, items: [...CLOSET, ...SMART], now, today: WINTER_DAY, ...more }).map((o) => o.itemIds);

test('気温に合わせる（25度から羽織りなし、寒い日はコート、もっと寒い日はダウン）', () => {
  const outer = (ids) => ids.find((id) => ['o1', 'n2', 'n6'].includes(id));
  for (const ids of picked('今日の最高気温は33度です', new Date(2026, 8, 20))) assert.equal(outer(ids), undefined, ids.join());
  assert.equal(outer(picked('きょうは8℃', new Date(2026, 10, 1), { count: 1 })[0]), 'o1');
  assert.equal(outer(picked('マイナス2度の朝', WINTER, { count: 1 })[0]), 'n6');
  assert.deepEqual(['最高28度、最低15度', '氷点下3度', '１２度', '30度目の正直', '寒い'].map((t) => readRequest(t, WINTER).temp), [28, -3, 12, null, null]);
  assert.equal(readRequest('', new Date(2026, 8, 7)).season, '夏', '9 月のはじめは、まだ夏');
  assert.equal(readRequest('', new Date(2026, 8, 20)).season, '秋');
});

test('冬や寒い日にジャケットを選んだら、手持ちのコートを上に重ねる。同じ組かどうかには、コートを数えない', () => {
  const all = ['春', '夏', '秋', '冬'];
  const suit = [item('a', '白いシャツ', 'トップス', 'ホワイト', all), item('b', '黒のスラックス', 'ボトムス', 'ブラック', all), item('j', '紺のテーラードジャケット', 'アウター', 'ネイビー', all)];
  const coat = item('c', 'グレーのコート', 'アウター', 'グレー', ['秋', '冬']);
  const red = item('r', '赤いコート', 'アウター', 'レッド', ['冬']);
  const list = (request, items, more = {}) => suggest({ request, items, base: { id: 'j' }, now: WINTER, today: WINTER_DAY, ...more });
  const [o, ...rest] = list('仕事', [...suit, coat]);
  assert.deepEqual([o.itemIds.join(), rest.length], ['a,b,j,c', 0]);
  assert.match(o.reason, /上に「グレーのコート」を重ねます/);
  assert.equal(list('仕事', [...suit, red, coat])[0].itemIds.at(-1), 'c', '色の合うほうにする');
  assert.equal(list('卒業式', [...suit, red])[0].itemIds.join(), 'a,b,j', '式典に、目立つ色のコートは重ねない');
  assert.equal(list('コートなしで仕事', [...suit, coat])[0].itemIds.join(), 'a,b,j');
  for (const [text, now] of [['仕事', new Date(2026, 4, 10)], ['28度の日', WINTER]]) assert.ok(!list(text, [...suit, coat], { now })[0].itemIds.includes('c'), text);
  const [short] = list('仕事', [...suit, item('d', '黒のダウンジャケット', 'アウター', 'ブラック', ['冬'])]);
  assert.deepEqual([short.itemIds.join(), /寒ければ、上にコートを/.test(short.reason)], ['a,b,j', true], '短いダウンは、すそからジャケットが出る');
  // コートがちがっても、手元に無くても、もう見せた組・「合わない」・★1 の組は、もう 1 度は出さない。
  const other = item('e', '黒のコート', 'アウター', 'ブラック', ['冬']);
  for (const more of [{ seen: [o.itemIds] }, { coords: [{ itemIds: o.itemIds, hidden: true }] }, { coords: [{ itemIds: o.itemIds, rating: 1 }] }]) {
    for (const items of [[...suit, coat, other], [...suit, { ...coat, place: '洗濯中' }, other]]) assert.deepEqual(list('仕事', items, more).map((x) => x.itemIds), [], JSON.stringify(more));
  }
});

test('式典には黒い上着と黒い靴、動く日には動きやすい服。礼服は、ふだんはすすめない', () => {
  const [first, ...rest] = picked('卒業式に着る服は？', new Date(2026, 2, 16));
  assert.ok(first.includes('n2') && first.includes('s1'), first.join());
  for (const ids of [first, ...rest]) assert.ok(!ids.includes('n4') && !ids.includes('s2'), '式典に運動靴');
  const [move] = picked('体育のある日', WINTER);
  assert.ok(move.includes('n5') && !move.includes('s1'), move.join());
  for (const day of [WINTER, new Date(2026, 5, 10)]) for (const ids of picked('', day)) assert.ok(!ids.includes('n3'), 'ふだんの日に礼服');
  assert.match(suggest({ request: '入学式', items: CLOSET.filter((i) => i.id !== 'o1'), now: WINTER, count: 1 })[0].reason, /上着.*見つかりませんでした/);
});

test('記録と評価を使って選ぶ（きのう着た服・★1・洗濯中・もう見せた組み合わせ）', () => {
  const [base] = picked('仕事', WINTER, { count: 1 });
  const top = base.find((id) => id.startsWith('t'));
  const main = base.filter((id) => /^[tb]/.test(id));
  const items = [...CLOSET, ...SMART];
  const wears = wearStats([{ itemId: top, date: '2026-01-14' }], items, WINTER_DAY);
  assert.ok(!picked('仕事', WINTER, { count: 1, wears })[0].includes(top), 'きのう着た服');
  const low = picked('仕事', WINTER, { count: 5, coords: [{ id: 'c', itemIds: main, rating: 1 }] });
  assert.ok(low.length && low.every((ids) => !main.every((id) => ids.includes(id))), '★1 の組み合わせ');
  assert.ok(picked('仕事', WINTER, { items: items.map((i) => (i.id === top ? { ...i, place: '洗濯中' } : i)) }).every((ids) => !ids.includes(top)), '洗濯中');
  assert.ok(picked('仕事', WINTER, { base: { id: top }, items: items.map((i) => (i.id === top ? { ...i, place: '洗濯中' } : i)), count: 1 })[0].includes(top), '自分で選んだ服は使う');
  const more = picked('仕事', WINTER, { seen: [base] });
  assert.ok(more.length && more.every((ids) => main.some((id) => !ids.includes(id)) || ids.join() !== base.join()), 'もう見せた組み合わせ');
  const long = wearStats([{ itemId: 'b1', date: '2025-11-01' }], items, WINTER_DAY);
  assert.match(suggest({ request: '仕事', items: items.map((i) => ({ ...i, createdAt: 0 })), wears: long, today: WINTER_DAY, now: WINTER, base: { id: 'b1' }, count: 1 })[0].reason, /「黒のスラックス」は75日ぶり/);
});

test('服が少なくても止まらない', () => {
  assert.deepEqual(buildOutfits([], {}), []);
  const only = [profile(CLOSET[0])];
  assert.deepEqual(buildOutfits(only, { base: only[0] }), []);
  assert.match(answer({ text: 'おすすめは？', items: [CLOSET[0]] }).text, /2着以上/);
  assert.match(answer({ text: 'おすすめは？', items: [] }).text, /登録されていません/);
});

const ask = (text, more = {}) => answer({ text, items: CLOSET, now: WINTER, today: WINTER_DAY, ...more });
const shown = (r) => r.groups.map((g) => g.itemIds.map((id) => CLOSET.find((i) => i.id === id).name).join('＋'));

test('相談に、手持ちの服で答える', () => {
  const black = ask('黒い服は何着ある？');
  assert.match(black.text, /2着/);
  assert.deepEqual(shown(black), ['黒のスラックス＋革靴']);
  const base = ask('ネイビーのニットに合う服は？');
  assert.match(base.text, /「ネイビーのニット」に合わせる/);
  assert.ok(base.groups.length && base.groups.every((g) => g.kind === 'outfit' && g.itemIds.includes('t2') && g.reason));
  assert.match(ask('ニットの洗い方は？').text, /平らに/);
  assert.match(ask('シャツに汚れがついた').text, /たたいて/);
  assert.ok(ask('図工で汚れる日のコーデは？').groups.length > 0, 'しみ抜きの答えになっている');
  const navy = ask('ネイビーに合う色は？');
  assert.match(navy.text, /ホワイト/);
  assert.ok(navy.groups[0].itemIds.length > 0);
  assert.ok(ask('明日の仕事に着ていく服を選んで').groups[0].itemIds.length >= 2);
  assert.ok(ask('楽しみな旅行のコーデは？').groups.length > 0);
  assert.match(ask('最高気温8度の仕事の日').text, /【きちんとした場・8度】で考えました/);
  const unknown = ask('円周率を教えて');
  assert.match(unknown.text, /うまく答えられません/);
  assert.ok(unknown.unsure && !unknown.groups.length);
  assert.match(ask('ありがとう！').text, /どういたしまして/);
});

test('数・値段・買った年・ブランド・持っているかに、正しい数で答える', () => {
  const more = [['t1', { brand: 'UNIQLO', price: 1500, purchaseYear: '2025' }], ['t2', { brand: 'UNIQLO', price: 6000, purchaseYear: '2024' }], ['o1', { brand: 'BEAMS', price: 40000, purchaseYear: '2025' }]];
  const items = CLOSET.map((i) => ({ ...i, ...more.find(([id]) => id === i.id)?.[1] }));
  const r = (text) => ask(text, { items });
  assert.match(r('ユニクロの服は何着ある？').text, /^UNIQLOの服は2着/);
  assert.match(r('ザラの服は？').text, /登録されていません/);
  assert.match(r('3万円以上の服は何着？').text, /^¥30,000以上の服は1着/);
  assert.match(r('5000円以下の服は？').text, /1着/);
  assert.match(r('去年買った服は？').text, /^2025年に買った服は2着/);
  assert.match(r('一番高い服は？').text, /「グレーのコート」（¥40,000）/);
  assert.match(r('服に全部でいくら使った？').text, /¥47,500です（3着分）.*6着は、数えていません/);
  assert.match(r('喪服は持ってる？').text, /「喪服」は、登録されていません/);
  assert.match(r('冬に着られるアウターは？').text, /^冬に着られるアウターは1着/);
  assert.match(r('靴は何足ある？').text, /2足/);
  assert.match(r('パンツは何着？').text, /2着/, 'スラックスも「パンツ」に数える');
  assert.ok(r('卒業式に着る服ある？').groups[0].kind === 'outfit', '服選びの質問に、一覧で答えない');
});

test('学校の汚れと、手入れ', () => {
  assert.match(ask('墨汁がシャツについた').text, /墨は/);
  assert.match(ask('チョークの粉がジャケットについた').text, /先にぬらさないで/);
  assert.match(ask('ボールペンのインクが落ちない').text, /アルコール/);
  assert.match(ask('シャツのアイロンのかけ方は？').text, /アイロンの印/);
});

test('「XにYを」と聞かれたら、Yの候補を出す。前のコーデの続きにも答える', () => {
  const pair = ask('ネイビーのニットに合うパンツは？');
  assert.match(pair.text, /「ネイビーのニット」に合わせるなら、次のパンツ/);
  assert.deepEqual([...pair.groups[0].itemIds].sort(), ['b1', 'b2']);
  assert.match(ask('緑のジャケットに合うパンツは？').text, /登録されていませんが/);
  assert.match(ask('スーツに合うネクタイは？').text, /「ネクタイ」は、登録されていません/);
  const first = ask('明日の仕事のコーデは？');
  const history = [{ role: 'user', text: '明日の仕事のコーデは？' }, { role: 'model', ...first }];
  const shoes = ask('じゃあ靴は？', { history });
  assert.match(shoes.text, /1つ目のコーデには、次の靴/);
  assert.equal(shoes.groups[0].kind, 'items');
  assert.match(ask('2つ目に合う靴は？', { history }).text, /2つ目のコーデには/);
  assert.match(ask('靴は何を合わせればいい？').text, /どの服に合わせる靴か/);
});

test('着た記録・行事・サイズ・置き場所から答える', () => {
  const items = CLOSET.map((i) => ({ ...i, createdAt: 0, ...(i.id === 't2' && { size: 'M', price: 6000, favorite: true }), ...(i.id === 'o1' && { place: 'クリーニング中' }) }));
  const wearLogs = [['t2', '2026-01-14'], ['b1', '2026-01-14'], ['t2', '2026-01-10'], ['t3', '2025-01-16'], ['b2', '2025-12-01'], ['t3', '2025-12-01'], ['t4', '2026-02-01']].map(([itemId, date], n) => ({ id: n, itemId, date }));
  const notes = [tidyNote({ date: '2025-12-01', events: ['懇談会'] })];
  const r = (text) => ask(text, { items, wearLogs, notes, wears: wearStats(wearLogs, items, WINTER_DAY) });
  assert.match(r('ネイビーのニットを前に着たのはいつ？').text, /1月14日（水）（きのう）です。これまでに2回/);
  assert.match(r('赤いパーカーを最後に着たのはいつ？').text, /記録がまだありません/, '予定は「着た」に入れない');
  assert.deepEqual(shown(r('きのう何を着た？')), ['ネイビーのニット＋黒のスラックス']);
  assert.match(r('おととい着た服は？').text, /記録されていません/);
  assert.match(r('よく着る服は？').text, /ネイビーのニット（2回）/);
  const idle = r('最近着ていない服は？');
  assert.match(idle.text, /水色のシャツ（45日ぶり）/);
  assert.ok(!idle.text.includes('白いTシャツ') && !idle.text.includes('グレーのコート'), '季節外れと、手元に無い服は出さない');
  assert.deepEqual(shown(r('去年の今ごろは何を着ていた？')), ['水色のシャツ']);
  assert.deepEqual(shown(r('懇談会で前に着た服は？')), ['ベージュのチノパンツ＋水色のシャツ']);
  assert.ok(r('懇談会のコーデは？').groups[0].kind === 'outfit');
  assert.match(r('ニットのサイズは？').text, /ネイビーのニット（M）/);
  assert.deepEqual(shown(r('クリーニング中の服は？')), ['グレーのコート']);
  assert.deepEqual(shown(r('お気に入りの服は？')), ['ネイビーのニット']);
  assert.match(r('元が取れている服は？').text, /ネイビーのニット（1回あたり¥3,000）/);
});

test('「ほかには？」で、同じ組み合わせをくり返さない', () => {
  const history = [{ role: 'user', text: '寒い日の仕事用コーデは？' }];
  const all = [];
  for (const text of ['寒い日の仕事用コーデは？', 'ほかには？', 'もっとほかには？']) {
    const r = ask(text, { history: text === history[0].text ? [] : history });
    assert.ok(r.groups.length > 0, text);
    for (const g of r.groups) { const key = g.itemIds.filter((id) => /^[tbo]/.test(id)).sort().join(); assert.ok(!all.includes(key), key); all.push(key); }
    if (text !== history[0].text) history.push({ role: 'user', text });
    history.push({ role: 'model', text: r.text, groups: r.groups });
  }
});

test('よく似た服があれば見送りをすすめ、無ければすすめない', () => {
  const judge = (look, items, more = {}) => judgePurchase({ look, items, looks: new Map(), similarity, now: WINTER, ...more });
  const many = [...CLOSET, item('b3', 'グレーのパンツ', 'ボトムス', 'グレー'), item('b4', 'ネイビーのジーンズ', 'ボトムス', 'ネイビー')];
  const stop = judge(seen('knit', 'ネイビー'), many, { wears: wearStats([{ itemId: 't2', date: '2026-01-10' }], many, WINTER_DAY) });
  assert.match(stop.text, /「ネイビーのニット」は、これまでに1回/);
  assert.match(stop.text, /見送るのがおすすめ/);
  assert.deepEqual([stop.stop, stop.alike], [true, ['t2']]);
  // 登録が少ないうちは、言い切らない
  for (const items of [[], CLOSET.slice(0, 2)]) { const few = judge(seen('knit', 'ネイビー'), items); assert.equal(few.stop, false); assert.match(few.text, /まだはっきりとは言えません/); }
  // 写真が無くても、商品名と値段が読めれば答える
  assert.match(judge(null, many, { page: { isPage: true, name: 'ウルトラライトダウンジャケット', price: 7990 } }).text, /「ウルトラライトダウンジャケット」（¥7,990）のページですね/);
  const buy = judge(seen('blouse', 'ホワイト'), many, { note: '12,000円です' });
  assert.match(buy.text, /買ってもよさそう/);
  assert.match(buy.text, /¥12,000なら、30回着て1回あたり¥400/);
  assert.deepEqual([buy.stop, buy.price, buy.outfit.itemIds.includes('__wish')], [false, 12000, false]);
  const sized = many.map((i) => ({ ...i, ...(i.category === 'トップス' && { size: 'M', brand: 'UNIQLO' }) }));
  assert.match(judge(seen('blouse', 'ホワイト'), sized, { page: { brand: 'UNIQLO', name: 'ブラウス', price: 2990 } }).text, /UNIQLOの手持ちのトップスのサイズは、Mが4着/);
  assert.deepEqual(['¥3,990', '３９９０円', '1980円くらい', '予算は未定', '30回'].map(priceInText), [3990, 3990, 1980, null, null]);
});

test('着ている写真から、その服らしい手持ちを挙げる', () => {
  const [up, low] = candidates([seen('knit', 'ネイビー'), seen('knit', 'ネイビー'), seen('pants', 'ベージュ')], CLOSET, new Map(), similarity);
  assert.deepEqual([up.itemIds[0], low.itemIds[0]], ['t2', 'b2']);
});

test('逆引きは、写真と同じ色と種類の服を選ぶ', () => {
  const r = recreate([seen('knit', 'ネイビー'), seen('knit', 'ネイビー'), seen('pants', 'ベージュ')], '', CLOSET, new Map(), similarity);
  assert.ok(r.itemIds.includes('t2') && r.itemIds.includes('b2'), r.itemIds.join());
  assert.match(r.reason, /「ネイビーのニット」と「ベージュのチノパンツ」/);
  // 上だけの写真で、下まで言い当てない
  const half = recreate([seen('down', 'グレー'), seen('coat', 'グレー'), { ...seen('coat', 'グレー') }], '', CLOSET, new Map(), similarity);
  assert.match(half.reason, /写真は「グレーのコート」に見えます.*ボトムスははっきり見えなかったので/);
  assert.ok(half.itemIds.includes('o1') && half.itemIds.some((id) => id.startsWith('b')), half.itemIds.join());
  // 手持ちに無い場所を知らせる
  const none = recreate([seen('knit', 'ネイビー'), seen('knit', 'ネイビー'), seen('pants', 'ベージュ')], '', CLOSET.filter((i) => i.category !== 'ボトムス'), new Map(), similarity);
  assert.deepEqual(none.missing, ['ボトムス']);
});

// --- 商品ページの文字 -------------------------------------------------------
/** [文字, 左, 上, 高さ] の並びを、文字を読む AI の出力の形にする。 */
const page = (rows, w = 1000, h = 2000) => ({ w, h, lines: rows.map(([text, x, y, size]) => ({ text, sure: 0.95, x0: x, y0: y, x1: x + text.length * size * 0.7, y1: y + size })) });

test('商品ページから、ブランド・商品名・値段を読む', () => {
  const r = readPage([page([['10:54', 80, 50, 40], ['itemountaineerin...', 350, 200, 45], ['White Mountaineering', 380, 440, 35], ['WM × TAION DOWN JACKET', 60, 1840, 36], ['¥74,800', 60, 1920, 32], ['2,244 point', 60, 1965, 32]])]);
  assert.equal(r.brand, 'White Mountaineering');
  assert.equal(r.name, 'WM × TAION DOWN JACKET');
  assert.equal(r.price, 74800);
  assert.ok(!('material' in r), '書いていない組成を作ってしまう');
  assert.deepEqual([r.at.page, r.at.lines.map((l) => l.text)], [0, ['¥74,800']], '値段の場所');
  assert.equal(toMetadata([seen('down', 'ブラウン')], CATS, COLS, r).category, 'アウター');
});

test('元の値段・送料・ポイント・おすすめ商品を、値段とまちがえない', () => {
  const r = readPage([
    page([['zozo.jp', 400, 100, 36], ['ZOZOTOWN', 380, 200, 50], ['nano · universe', 40, 1200, 30], ['ダメリーノ ワイドカラー', 40, 1260, 38], ['シャツ 長袖', 40, 1310, 38], ['¥9,900 30%OFF', 40, 1380, 28], ['¥6,930税込', 40, 1430, 50], ['69ポイント獲得 送料¥330', 40, 1500, 28], ['¥12,800', 340, 1800, 26]]),
    page([['おすすめ商品', 40, 100, 40], ['¥39,800', 40, 400, 80]]),
  ]);
  assert.equal(r.price, 6930);
  assert.equal(r.brand, 'nano・universe');
  assert.equal(r.name, 'ダメリーノ ワイドカラーシャツ 長袖');
});

test('組成を読む', () => {
  for (const [text, want] of [
    ['毛 80%\nナイロン 20%', 'ウール80%・ナイロン20%'],
    ['80% Down 20% Feather', 'ダウン80%・フェザー20%'],
    ['素材：表地 ウール70% ポリエステル30% 裏\n地 キュプラ100%', '表地: ウール70%・ポリエステル30% / 裏地: キュプラ100%'],
    ['綿60%、ポリエステル40%\nCotton 60% Polyester 40%', '綿60%・ポリエステル40%'],
    ['ナゾ繊維80% ナイロン20%', 'ナイロン20%・ほか80%'],
    ['30%OFF 綿素材', ''],
  ]) assert.equal(readMaterial(text), want);
  // 素材と割合が離れて並ぶ品質表示
  assert.equal(readPage([page([['80%', 500, 98, 40], ['毛', 100, 102, 40], ['20%', 500, 160, 40], ['ナイロン', 100, 163, 40]])]).material, 'ウール80%・ナイロン20%');
});

test('服の写真に写った文字を、商品名や値段にしない', () => {
  const r = readPage([page([['CALIFORNIA 1984', 300, 700, 90], ['Champion', 400, 900, 60]])]);
  assert.deepEqual([r.isPage, r.brand, r.name, r.price], [false, 'Champion', undefined, undefined]);
  assert.ok(!('brand' in readPage([page([['APPROACH', 300, 700, 90]])])));
});

test('文字の計算（縮める・囲む・文字に戻す）', () => {
  const px = new Uint8ClampedArray(8 * 8 * 4).map((_, i) => [10, 20, 30, 255][i % 4]);
  assert.deepEqual([...resample(px, 8, [0, 0, 8, 8], 3, 2)].map(Math.round).slice(0, 3), [30, 20, 10]);
  const map = new Float32Array(40 * 20);
  for (let y = 5; y < 11; y++) for (let x = 8; x < 30; x++) map[y * 40 + x] = 0.9;
  const [box, ...rest] = findBoxes(map, 40, 20, 2, 2);
  assert.equal(rest.length, 0);
  assert.ok(box[0] < 16 && box[2] > 58 && box[1] < 10 && box[3] > 20);
  const say = (ids) => decodeText(Float32Array.from(ids.flatMap((i) => [0, 1, 2, 3].map((c) => (c === i ? 1 : 0)))), ids.length, 4, ['綿', 'A', 'B']).text;
  assert.equal(say([1, 1, 0, 1, 2, 2, 3]), '綿綿AB');
});

test('商品ページの画面写真から、写真の四角だけを見つける', () => {
  const [w, h] = [270, 480];
  const make = (paint, back = [255, 255, 255]) => { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) px.set([...back, 255], i * 4); paint((x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...c, 255], (y * w + x) * 4); }); return px; };
  const near = (got, want) => assert.ok(got && [got.x, got.y, got.w, got.h].every((v, i) => Math.abs(v - want[i]) <= 3), `${JSON.stringify(got)} ≠ ${want}`);
  const text = (x, y, n) => ({ x0: x, y0: y, x1: x + n * 8, y1: y + 10 });
  const lines = [text(20, 20, 10), text(20, 330, 20), text(20, 360, 8), text(20, 390, 25)];
  const ink = (box) => lines.forEach((l) => box(l.x0, l.y0, l.x1, l.y1, [30, 30, 30]));
  const price = [lines[2]];
  // 背景ごと四角い写真
  const page = make((box) => { ink(box); box(0, 50, 270, 310, [238, 237, 236]); box(70, 90, 200, 280, [120, 70, 20]); });
  const rect = findRect(page, w, h, lines, price);
  near(rect, [0, 50, 270, 260]);
  assert.equal(rect.own, true);
  // 紙の上に、服だけが置いてある
  const cut = findRect(make((box) => { ink(box); box(80, 90, 190, 280, [30, 40, 90]); }), w, h, lines, price);
  near(cut, [80, 90, 110, 190]);
  // 値段から遠い「おすすめ商品」の写真より、近くにある写真を選ぶ
  const two = [text(20, 200, 8), text(20, 220, 20)];
  near(findRect(make((box) => { two.forEach((l) => box(l.x0, l.y0, l.x1, l.y1, [30, 30, 30])); box(40, 20, 230, 190, [200, 30, 40]); box(30, 290, 240, 470, [30, 90, 40]); }), w, h, two, [two[0]]), [40, 20, 190, 170]);
  // 写真の無いページと、文字の無い写真では、切り抜かない
  assert.equal(findRect(make(ink), w, h, lines, price), null);
  assert.equal(findRect(page, w, h, []), null);
});

test('写真の中の、服のある範囲を見つける', () => {
  const [w, h] = [200, 200];
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(x >= 60 && x < 130 && y >= 40 && y < 170 ? [120, 70, 20, 255] : [238, 237, 236, 255], (y * w + x) * 4);
  assert.deepEqual(findGarment(px, w, h, { own: true, paper: [255, 255, 255] }), { box: [60, 40, 130, 170], back: [238, 237, 236], plain: true });
  // 背景がごちゃごちゃしている写真は、切り詰めない
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([(x * 37 + y * 91) % 255, (x * 53) % 255, (y * 71) % 255, 255], (y * w + x) * 4);
  assert.deepEqual([findGarment(px, w, h, { own: true, paper: [255, 255, 255] }).plain, findGarment(px, w, h, { own: true, paper: [255, 255, 255] }).box], [false, [0, 0, 200, 200]]);
});

test('服のことではない質問に、コーデで答えない。手持ちに無いものは、無いと伝える', () => {
  for (const q of ['今日の天気は？', '今日は何曜日？', '明日の予定は？', 'おすすめの映画は？', 'お金を使いたい']) {
    const r = ask(q);
    assert.ok(r.unsure && !r.groups.length, q);
  }
  for (const q of ['今日の服は？', '明日の予定に合う服は？', '明日は映画に行く', '映画デートの日', '明日の天気は雨']) assert.ok(ask(q).groups.length > 0, q);
  const none = ask('黄色い服で出かけたい').text;
  assert.match(none, /イエローの服は、手持ちに見つかりませんでした/);
  assert.ok(!/イエローを使う/.test(none), none);
  assert.match(ask('帽子も使いたい').text, /帽子は、手持ちに見つかりませんでした/);
});

test('見つかった服は、12 着を超えても、全部を渡す', () => {
  const items = Array.from({ length: 20 }, (_, n) => item(`many${n}`, `黒のシャツ${n}`, 'トップス', 'ブラック'));
  const r = answer({ text: '黒い服は何着ある？', items, now: WINTER, today: WINTER_DAY });
  assert.match(r.text, /20着/);
  assert.equal(r.groups[0].itemIds.length, 20);
});
