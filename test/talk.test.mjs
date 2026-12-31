import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, EXAMPLES } from '../src/ai/chat.js';
import { tidyItem, wearStats } from '../src/lib/items.js';
import { historyOf, lacksClothes, nextAsks, splitReply } from '../src/lib/talk.js';

const DAY = 86400000;
const NOW = new Date(2026, 0, 15);
const TODAY = '2026-01-15';
const item = (id, name, category, color, seasons = [], more = {}) => tidyItem({ id, name, category, color, seasons, createdAt: NOW.getTime() - 400 * DAY, ...more });
const CLOSET = [
  item('t1', '白いTシャツ', 'トップス', 'ホワイト', ['春', '夏'], { price: 1500 }),
  item('t2', 'ネイビーのニット', 'トップス', 'ネイビー', ['秋', '冬'], { price: 6900, purchaseYear: '2026', size: 'M' }),
  item('t3', '水色のシャツ', 'トップス', 'ブルー', ['春', '秋', '冬'], { price: 4900 }),
  item('t4', '青いシャツ', 'トップス', 'ブルー', ['春', '秋', '冬']),
  item('b1', '黒のスラックス', 'ボトムス', 'ブラック', ['春', '夏', '秋', '冬'], { price: 5900 }),
  item('b2', 'ベージュのチノパンツ', 'ボトムス', 'ベージュ', ['春', '秋', '冬']),
  item('o1', 'グレーのコート', 'アウター', 'グレー', ['冬'], { price: 19800 }),
  item('s1', '革靴', '靴', 'ブラック', []),
  item('s2', '白いスニーカー', '靴', 'ホワイト', []),
  item('g1', '黒のトートバッグ', 'バッグ', 'ブラック', []),
];
const LOGS = [['t3', '2026-01-13'], ['b1', '2026-01-13'], ['s1', '2026-01-13'], ['t2', '2026-01-14'], ['b1', '2026-01-14'], ['s2', '2026-01-14'], ['t3', '2025-01-14'], ['b2', '2025-01-14'], ['t2', '2025-01-16'], ['b1', '2025-01-16']]
  .map(([itemId, date], n) => ({ id: `l${n}`, itemId, date, createdAt: 0 }));
const byIdOf = (items) => new Map(items.map((i) => [i.id, i]));
const ask = (text, { items = CLOSET, history = [], logs = LOGS } = {}) => answer({ text, history, items, coords: [], wears: wearStats(logs, items, TODAY), wearLogs: logs, notes: [], today: TODAY, now: NOW });
const turn = (text, reply) => ({ id: text, ask: { text }, reply });

const QUESTIONS = [...EXAMPLES, 'ありがとう', '服は何着ある？', 'いちばん高い服は？', '今年買った服は？', '元が取れている服は？', '手放すならどの服？', 'きのう何を着た？', '去年の今ごろは何を着ていた？', 'サイズは？', 'シャツのしみの落とし方は？',
  'アイロンのかけ方は？', 'ネイビーのニットに合う服は？', 'じゃあ靴は？', 'ほかには？', '水色のシャツを前に着たのはいつ？', '雨の日なら？', '3000円以上の服は？', 'お気に入りの服は？', 'ピンクに合う色は？'];

test('続けて聞けることは、どれも AI が答えられる', () => {
  const closets = { 10: CLOSET, 1: CLOSET.slice(0, 1), 2: [CLOSET[1], CLOSET[4]] };
  let tried = 0;
  for (const [n, items] of Object.entries(closets)) {
    for (const logs of [LOGS, []]) {
      for (const question of QUESTIONS) {
        const history = historyOf([turn('きょうのコーデは？', ask('きょうのコーデは？', { items, logs }))]);
        const reply = ask(question, { items, history, logs });
        for (const season of ['冬', '夏']) {
          const next = nextAsks({ question, reply, items, season });
          assert.ok(next.length <= 3 && (reply.unsure || next.length), `${n}着「${question}」のあとに、続けて聞けることが無い`);
          for (const text of next) {
            const got = ask(text, { items, logs, history: [...history, { role: 'user', text: question }, { role: 'model', ...reply }] });
            assert.ok(!got.unsure && got.text, `${n}着「${question}」→「${text}」に答えられない`);
            tried += 1;
          }
        }
      }
    }
  }
  assert.ok(tried > 300, `${tried}`);
});

test('続けて聞けることは、話の中身に合わせて変わる', () => {
  const outfit = ask('きょうのコーデは？');
  assert.deepEqual(nextAsks({ question: 'きょうのコーデは？', reply: outfit, items: CLOSET, season: '冬' }), ['ほかには？', 'じゃあバッグは？', '寒い日なら？']);
  assert.equal(nextAsks({ question: 'きょうのコーデは？', reply: outfit, items: CLOSET, season: '夏' })[2], '暑い日なら？');
  // バッグが無ければ、替えのある靴を聞く
  assert.equal(nextAsks({ question: 'きょうのコーデは？', reply: outfit, items: CLOSET.slice(0, 9) })[1], 'じゃあ靴は？');
  const idle = ask('最近着ていない服は？');
  assert.equal(nextAsks({ question: '最近着ていない服は？', reply: idle, items: CLOSET })[0], `${CLOSET.find((i) => i.id === idle.groups[0].itemIds[0]).name}に合う服は？`);
  assert.deepEqual(nextAsks({ question: 'ニットの洗い方は？', reply: ask('ニットの洗い方は？'), items: CLOSET }), ['シャツのしみの落とし方は？', '毛玉の取り方は？', 'アイロンのかけ方は？']);
});

test('もう聞いたことは出さない。「ほかには？」は何度でも出す', () => {
  const reply = ask('ニットの洗い方は？');
  const next = nextAsks({ question: 'ニットの洗い方は？', reply, asked: ['シャツのしみの落とし方は？', '毛玉の取り方は？'], items: CLOSET });
  assert.ok(!next.includes('シャツのしみの落とし方は？') && !next.includes('毛玉の取り方は？') && next.length === 3);
  assert.equal(nextAsks({ question: 'ほかには？', reply: ask('きょうのコーデは？'), asked: ['きょうのコーデは？', 'ほかには？'], items: CLOSET })[0], 'ほかには？');
});

test('服が少ないうちは、役に立たないことをすすめず、登録へ進める', () => {
  const one = CLOSET.slice(0, 1);
  const reply = ask('きょうのコーデは？', { items: one, logs: [] });
  assert.ok(lacksClothes(reply), reply.text);
  assert.deepEqual(nextAsks({ question: 'きょうのコーデは？', reply, items: one }), ['最近着ていない服は？', 'よく着る服は？']);
  assert.ok(lacksClothes(ask('じゃあアウターは？', { items: CLOSET.slice(0, 6), history: historyOf([turn('きょうのコーデは？', ask('きょうのコーデは？'))]) })));
  assert.ok(lacksClothes(ask('足りない服は？', { items: one, logs: [] })));
  // 足りているときと、質問が分からなかったときは、登録をすすめない
  for (const text of ['きょうのコーデは？', 'よく着る服は？', 'ニットの洗い方は？', '円周率は？']) assert.ok(!lacksClothes(ask(text)), text);
});

test('答えられなかったときと、服が無いときは、続けて聞けることを出さない', () => {
  assert.deepEqual(nextAsks({ question: '円周率は？', reply: ask('円周率は？'), items: CLOSET }), []);
  assert.deepEqual(nextAsks({ question: 'きょうのコーデは？', reply: ask('きょうのコーデは？', { items: [] }), items: [] }), []);
});

test('答えの行に書いた回数や日付を、写真の並びへ移す', () => {
  const byId = byIdOf(CLOSET);
  const most = splitReply(ask('よく着る服は？'), byId);
  assert.equal(most.text, 'よく着ている服です。');
  assert.deepEqual([most.groups[0].itemIds[0], most.groups[0].notes[most.groups[0].itemIds[0]]], ['b1', '3回']);
  // 1 着目は文に、2 着目からは行に書いてある
  const dear = splitReply(ask('いちばん高い服は？'), byId);
  assert.match(dear.text, /「グレーのコート」（¥19,800）です。$/);
  assert.deepEqual(dear.groups[0].notes, { t2: '¥6,900', b1: '¥5,900', t3: '¥4,900', t1: '¥1,500' });
  // 日ごとの並びには、日付の題が付く
  const year = splitReply(ask('去年の今ごろは何を着ていた？'), byId);
  assert.deepEqual(Object.fromEntries(year.groups.map((g) => [g.label, g.itemIds])), { '2025年1月14日（火）': ['t3', 'b2'], '2025年1月16日（木）': ['t2', 'b1'] });
  assert.equal(year.text, '去年の今ごろは、次の服を着ていました。');
  const twins = splitReply(ask('似た服はある？'), byId);
  assert.equal(twins.groups[0].label, 'ブルーのシャツ：2着');
  assert.match(twins.text, /^種類と色が同じ服がありました。\n\n手放すなら/);
});

test('行と写真が合わないときは、文をそのまま残す', () => {
  const byId = byIdOf(CLOSET);
  const groups = [{ kind: 'items', itemIds: ['t1', 't2'] }];
  const odd = { text: '気づいたことです。\n・白いTシャツ（1回）\n・知らない服（2回）\n・もう1つ', groups };
  assert.deepEqual(splitReply(odd, byId), odd);
  const plain = { text: '・ボトムスの登録がありません', groups: [] };
  assert.deepEqual(splitReply(plain, byId), plain);
  const outfits = { text: '・メモ', groups: [{ kind: 'outfit', itemIds: ['t1'] }] };
  assert.deepEqual(splitReply(outfits, byId), outfits);
});

test('同じ名前の服や、（）の付いた名前でも、取りちがえない', () => {
  const items = [item('a', 'シャツ', 'トップス', ''), item('b', 'シャツ', 'トップス', ''), item('c', 'シャツ（白）', 'トップス', '')];
  const got = splitReply({ text: '・シャツ（3回）\n・シャツ（白）\n・シャツ（1回）', groups: [{ kind: 'items', itemIds: ['a', 'b', 'c'] }] }, byIdOf(items));
  assert.deepEqual(got, { text: '', groups: [{ kind: 'items', itemIds: ['a', 'b', 'c'], notes: { a: '3回', b: '1回', c: '' } }] });
});

test('答えの無い質問は、前のやりとりに入れない', () => {
  assert.deepEqual(historyOf([turn('A', { text: 'a', groups: [] }), { id: 'x', ask: { text: 'B' }, error: 'だめ' }, { id: 'y', ask: { text: 'C' } }]), [{ role: 'user', text: 'A' }, { role: 'model', text: 'a', groups: [] }]);
});
