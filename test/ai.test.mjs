import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { TYPES, PATTERNS, pickUserCategory, typeInText } from '../src/ai/catalog.js';
import { canonicalColor, colorShares, pickUserColor, rankColors } from '../src/ai/color.js';
import { buildOutfits, explain, profile, readRequest } from '../src/ai/style.js';
import { answer, judgePurchase, recreate, toMetadata } from '../src/ai/advice.js';
import { readMaterial, readPage } from '../src/ai/page.js';
import { decodeText, findBoxes, resample } from '../src/ai/text.js';
import { similarity } from '../src/ai/similarity.js';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const model = json('../src/ai/model.json');
const labels = json('../src/ai/labels.json');
const CATS = ['トップス', 'ボトムス', 'アウター', '靴', 'バッグ', 'アクセサリー', '帽子', 'その他'];
const COLS = ['ホワイト', 'ブラック', 'グレー', 'ネイビー', 'ブルー', 'ブラウン', 'ベージュ', 'レッド', 'グリーン', 'イエロー', 'その他'];
const WINTER = new Date(2026, 0, 15);

const item = (id, name, category, color, seasons = []) => ({ id, name, category, color, seasons });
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
  assert.equal(m.name, 'ブルーのストライプシャツ');
  assert.equal(m.category, 'トップス');
  for (const k of ['brand', 'price', 'purchaseYear', 'material']) assert.ok(!(k in m), `${k} を空で上書きしてしまう`);
});

test('基準の服を必ず含み、2着以上で、同じ場所の服を重ねない', () => {
  const closet = CLOSET.map((i) => profile(i));
  for (const base of closet) {
    const list = buildOutfits(closet, { base, req: readRequest('', WINTER) });
    assert.ok(list.length > 0, base.name);
    for (const { parts } of list) {
      assert.ok(parts.includes(base) && parts.length >= 2);
      const slots = parts.map((p) => p.slot);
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

test('服が少なくても止まらない', () => {
  assert.deepEqual(buildOutfits([], {}), []);
  const only = [profile(CLOSET[0])];
  assert.deepEqual(buildOutfits(only, { base: only[0] }), []);
  assert.match(answer('おすすめは？', [], [CLOSET[0]], []), /2着以上/);
  assert.match(answer('おすすめは？', [], [], []), /登録されていません/);
});

test('相談に、手持ちの服で答える', () => {
  const ask = (t, h = []) => answer(t, h, CLOSET, []);
  assert.match(ask('黒い服は何着ある？'), /2着[\s\S]*黒のスラックス[\s\S]*革靴/);
  assert.match(ask('ネイビーのニットに合う服は？'), /「ネイビーのニット」/);
  assert.match(ask('ニットの洗い方は？'), /平らに/);
  assert.match(ask('シャツに汚れがついた'), /たたいて/);
  assert.match(ask('ネイビーに合う色は？'), /ホワイト/);
  assert.match(ask('明日の仕事に着ていく服を選んで'), /「.+」 ＋ 「.+」/);
  assert.match(ask('楽しみな旅行のコーデは？'), /＋/);
  assert.match(ask('円周率を教えて'), /うまく答えられません/);
});

test('「ほかには？」で、同じ組み合わせをくり返さない', () => {
  const one = answer('寒い日の仕事用コーデは？', [], CLOSET, []);
  const two = answer('ほかには？', [{ role: 'user', text: '寒い日の仕事用コーデは？' }, { role: 'model', text: one }], CLOSET, []);
  const sets = (t) => t.split('\n').filter((l) => l.includes(' ＋ ')).map((l) => l.replace(/【.*?】/, '').split(' ＋ ').slice(0, 2).sort().join());
  assert.ok(sets(two).length > 0);
  for (const s of sets(two)) assert.ok(!sets(one).includes(s), s);
});

test('よく似た服があれば見送りをすすめ、無ければすすめない', () => {
  const looks = new Map();
  assert.match(judgePurchase(seen('knit', 'ネイビー'), '', CLOSET, looks, similarity), /見送るべきです[\s\S]*「ネイビーのニット」/);
  const many = [...CLOSET, item('b3', 'グレーのパンツ', 'ボトムス', 'グレー'), item('b4', 'ネイビーのジーンズ', 'ボトムス', 'ネイビー')];
  assert.match(judgePurchase(seen('blouse', 'ホワイト'), '', many, looks, similarity), /買ってもよさそう/);
});

test('逆引きは、写真と同じ色と種類の服を選ぶ', () => {
  const r = recreate([seen('knit', 'ネイビー'), seen('knit', 'ネイビー'), seen('pants', 'ベージュ')], '', CLOSET, new Map(), similarity);
  assert.ok(r.itemIds.includes('t2') && r.itemIds.includes('b2'), r.itemIds.join());
  assert.match(r.reason, /「ネイビーのニット」と「ベージュのチノパンツ」/);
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
  assert.ok(r.photo[0] > 0.2 && r.photo[1] > 0.5, '商品の写真の場所');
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
