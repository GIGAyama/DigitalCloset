import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { TYPES, PATTERNS, pickUserCategory, typeInText } from '../src/ai/catalog.js';
import { canonicalColor, colorShares, pickUserColor, rankColors } from '../src/ai/color.js';
import { buildOutfits, explain, profile, readRequest } from '../src/ai/style.js';
import { answer, judgePurchase, recreate, toMetadata } from '../src/ai/advice.js';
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
  const buf = readFileSync(new URL(`../public/${model.file}`, import.meta.url));
  const hash = createHash('sha256').update(buf).digest('hex');
  assert.equal(hash, model.sha256);
  assert.equal(buf.length, model.bytes);
  assert.ok(model.file.includes(hash.slice(0, 12)), '名前が同じままだと、端末が古い重みを使い続ける');
  assert.equal(readdirSync(new URL('../public/ai/', import.meta.url)).filter((f) => f.endsWith('.onnx')).length, 1);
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
