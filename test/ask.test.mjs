/**
 * 相談の読みとり。よくある聞き方を並べて、聞かれたことに答えているかを確かめる。
 *
 * 1 つの聞き方を直すと、ほかの聞き方が崩れやすい（「何着」が、数にも「何を着る」にも読めるなど）。
 * まちがえたことのある聞き方は、ここへ足しておく。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES } from '../src/ai/catalog.js';
import { answer } from '../src/ai/chat.js';
import { amountIn, dayIn, lengthIn, nthIn, spanIn } from '../src/ai/ask.js';
import { colorsInText } from '../src/ai/color.js';
import { judgePurchase, recreate } from '../src/ai/advice.js';
import { readRequest } from '../src/ai/style.js';
import { tidyItem, wearStats } from '../src/lib/items.js';
import { tidyNote } from '../src/lib/days.js';

const NOW = new Date(2026, 11, 31, 9);   // 木曜日
const TODAY = '2026-12-31';
const at = (y, m, d) => new Date(y, m - 1, d).getTime();
let made = 0;
const item = (id, name, category, color, seasons, price, year, more = {}) => tidyItem({ id, name, category, color, seasons, price, purchaseYear: year ? String(year) : '', createdAt: at(2024, 4, 1) + (made += 1) * 60000, ...more });
const ALL = [
  item('t1', 'ホワイトのTシャツ', 'トップス', 'ホワイト', ['春', '夏'], 1990, 2024, { size: 'M' }),
  item('t2', 'グレーのニット', 'トップス', 'グレー', ['秋', '冬'], 5990, 2026, { size: 'M', brand: '北の店', material: 'ウール 80%', place: 'しまってある' }),
  item('t3', 'ブルーのシャツ', 'トップス', 'ブルー', ['春', '秋', '冬'], 3990, 2025, { size: 'L', favorite: true }),
  item('t4', 'ホワイトのシャツ', 'トップス', 'ホワイト', ['春', '秋', '冬'], 4990, 2026),
  item('t5', 'レッドのパーカー', 'トップス', 'レッド', ['秋', '冬'], 2990, 2023, { createdAt: at(2023, 1, 5) }),
  item('t6', 'ブラックのシャツ', 'トップス', 'ブラック', ['春', '秋', '冬'], null, null),
  item('b1', 'ブラックのスラックス', 'ボトムス', 'ブラック', ['春', '夏', '秋', '冬'], 4990, 2025),
  item('b2', 'ベージュのチノパンツ', 'ボトムス', 'ベージュ', ['春', '夏', '秋', '冬'], 3990, 2024),
  item('b3', 'ネイビーのジーンズ', 'ボトムス', 'ネイビー', ['春', '秋', '冬'], 6990, 2022),
  item('b4', 'グレーのスウェットパンツ', 'ボトムス', 'グレー', ['秋', '冬'], null, null),
  item('o1', 'ブラックのコート', 'アウター', 'ブラック', ['冬'], 19800, 2023),
  item('o2', 'ブラックのテーラードジャケット', 'アウター', 'ブラック', ['春', '秋', '冬'], 12000, 2021),
  item('o3', 'ネイビーのダウンジャケット', 'アウター', 'ネイビー', ['冬'], 9990, 2024, { place: '洗濯中' }),
  item('s1', 'ブラックの革靴', '靴', 'ブラック', [], 12000, 2022),
  item('s2', 'ホワイトのスニーカー', '靴', 'ホワイト', [], 7000, 2025),
  item('h1', 'ブラックのキャップ', '帽子', 'ブラック', [], null, null),
  item('g1', 'ピンクのTシャツ', 'トップス', 'ピンク', ['夏'], 1500, 2020, { disposedAt: at(2026, 11, 20) }),
  item('g2', 'グリーンのジャケット', 'アウター', 'グリーン', ['春'], 8000, 2019, { disposedAt: at(2025, 5, 1) }),
];
const ITEMS = ALL.filter((i) => !i.disposedAt);
const DAYS = {
  '2026-12-30': ['t3', 'b1', 's1'], '2026-12-25': ['t2', 'b2', 's2'], '2026-12-22': ['t2', 'b3', 's2'], '2026-12-02': ['t3', 'b2', 's2'],
  '2026-11-20': ['t3', 'b1', 'o2', 's1'], '2026-07-10': ['t1', 'b2', 's2'], '2026-07-11': ['t1', 'b2'], '2025-12-29': ['t4', 'b1', 'o1'],
};
const LOGS = Object.entries(DAYS).flatMap(([date, ids]) => ids.map((itemId) => ({ id: `${date}${itemId}`, itemId, date })));
const NOTES = [tidyNote({ date: '2026-11-20', events: ['授業参観'] })];
const WEARS = wearStats(LOGS, ALL, TODAY);
const ask = (text, more = {}) => answer({ text, items: ITEMS, all: ALL, wears: WEARS, wearLogs: LOGS, notes: NOTES, today: TODAY, now: NOW, ...more });
/** 1 つの話として、続けて聞く。最後の答えを返す。 */
const talk = (...list) => {
  const history = [];
  return list.map((text) => { const r = ask(text, { history: [...history] }); history.push({ role: 'user', text }, { role: 'model', text: r.text, groups: r.groups }); return r; }).at(-1);
};
const ids = (r) => r.groups.flatMap((g) => g.itemIds);
/** [聞き方, 答えの文に当てはまる形, 写真で見せる服（決まっているときだけ）] を順に確かめる。 */
const table = (rows, run = ask) => {
  for (const [text, shape, shown] of rows) {
    const r = Array.isArray(text) ? talk(...text) : run(text);
    assert.match(r.text, shape, `「${[text].flat().join('」→「')}」に、ちがう答えをした`);
    if (shown) assert.deepEqual(ids(r).sort(), [...shown].sort(), `「${[text].flat().join('」→「')}」で、ちがう服を見せた`);
  }
};

test('数を聞かれたら、聞かれた服だけを数える', () => {
  table([
    ['服は全部で何着ある？', /^服は16着あります/],
    ['シャツは何着ある？', /シャツは3着/, ['t3', 't4', 't6']],
    ['白い服を見せて', /ホワイトの服は3着/, ['t1', 't4', 's2']],
    ['赤い服は持ってない？', /レッドの服は1着/, ['t5']],
    ['黒いワンピース持ってたっけ？', /ブラックのワンピースは、登録されていません/, []],
    ['今年何着買った？', /2026年に買った服は2着/, ['t2', 't4']],
    ['今月何着買った？', /年までしか記録していないので.*2026年に買った服は2着/, ['t2', 't4']],
    ['手放した服は何着？', /手放した服は2着/, ['g1', 'g2']],
    ['今年手放した服は？', /今年手放した服は1着/, ['g1']],
    ['冬は？', /冬に着られる服は/],
    ['お気に入りのトップスは？', /お気に入りのトップスは1着/, ['t3']],
    ['洗濯中の服は？', /洗濯中の服は1着/, ['o3']],
    ['しまってあるトップスは？', /しまってあるトップスは1着/, ['t2']],
  ]);
});

test('お金は、聞かれた期間と種類の分だけを答える', () => {
  table([
    ['服の合計金額は？', /合わせて¥96,710です（13着分）。値段の入っていない3着は、数えていません/],
    ['今年いくら使った？', /2026年に買った服の金額は、合わせて¥10,980/],
    ['去年の服代は？', /2025年に買った服の金額は、合わせて¥15,980/],
    ['いちばん高い靴は？', /靴のうち、いちばん高いのは「ブラックの革靴」/],
    ['一番安いトップスは？', /いちばん安いのは「ホワイトのTシャツ」/],
    ['いちばん古い服は？', /いちばん古い服は「ブラックのテーラードジャケット」（2021年）/],
  ]);
});

test('着た記録は、日にち・期間・服・行事のどれからでも答える', () => {
  table([
    ['きのう着た服は？', /12月30日（水）に着た服/, ['t3', 'b1', 's1']],
    ['12月25日に何を着た？', /12月25日（金）に着た服/, ['t2', 'b2', 's2']],
    ['先週の金曜日は何を着た？', /12月25日（金）に着た服/, ['t2', 'b2', 's2']],
    ['3日前に着た服は？', /12月28日（月）に着た服は、記録されていません/, []],
    ['先週着た服は？', /先週は、次の服を着ていました/],
    ['今月よく着た服は？', /今月よく着た服です/],
    ['夏に着た服は？', /夏に着た服は3着です（2日分の記録）/],
    ['前の授業参観では何を着た？', /11月20日（金）/, ['t3', 'b1', 'o2', 's1']],
    ['前の出張で着た服は？', /「出張」と書いて服を記録した日が、まだありません/, []],
    ['グレーのニットを前に着たのはいつ？', /12月25日（金）（6日前）.*2回/, ['t2']],
    ['去年の今ごろは何を着ていた？', /12月29日/, ['t4', 'b1', 'o1']],
    ['1度も着ていない服は？', /1度も着た記録がない服です/, ['t5', 't6', 'b4', 'h1']],
    ['1年以上着ていない服は？', /1年以上着ていない服です/],
    ['半年着ていないアウターは？', /半年以上着ていないアウターです/, ['o1']],
    ['よく着る色は？', /これまでによく着た色は/],
  ]);
});

test('服に書いてあることを、そのまま答える', () => {
  table([
    ['グレーのニットはいくら？', /¥5,990/, ['t2']],
    ['グレーのニットはいつ買った？', /2026年/, ['t2']],
    ['グレーのニットの素材は？', /ウール 80%/, ['t2']],
    ['グレーのニットのブランドは？', /北の店/, ['t2']],
    ['グレーのニットはどこにある？', /しまってある/, ['t2']],
    ['シャツのサイズは？', /ブルーのシャツ（L）/, ['t3']],
    ['ブラックのシャツはいくら？', /値段を書いてある服が見つかりませんでした/, []],
  ]);
});

test('「何着よう」を、数を聞かれたと読まない', () => {
  for (const text of ['明日何着よう', '運動会で何着ればいいかな', '何着ていけばいい？', 'きょう何を着る？']) {
    const r = ask(text);
    assert.equal(r.groups[0]?.kind, 'outfit', text);
    assert.doesNotMatch(r.text, /着あります/, text);
  }
});

test('学校と行事の言葉から、場面を読む', () => {
  for (const [text, occasion] of [['保護者会', 'formal'], ['授業参観', 'formal'], ['音楽会', 'formal'], ['持久走大会', 'active'], ['社会科見学', 'active'], ['土曜日に汚れてもいい服', 'active'], ['ランチに着ていく服', 'date'], ['歓送迎会', 'date'], ['卒業式', 'ceremony']]) {
    assert.equal(readRequest(text, NOW).occasion, occasion, text);
  }
  assert.equal(readRequest('今日のランチは？', NOW).occasion, null);
  assert.equal(readRequest('お茶会のコーデ', NOW).want.includes('ブラウン'), false);
});

test('お葬式には、黒と、中に着る白のほかはすすめない', () => {
  for (const text of ['お葬式に着ていく服は？', 'お通夜のコーデは？', '告別式の服装']) {
    const r = ask(text);
    assert.match(r.text, /【お葬式など】/, text);
    const own = r.groups.filter((g) => g.kind === 'outfit').flatMap((g) => g.itemIds);
    assert.ok(own.length, text);
    assert.deepEqual(own.filter((id) => !['ブラック', 'ホワイト'].includes(ALL.find((i) => i.id === id).color)), [], text);
    assert.equal(own.includes('s2'), false, '白いスニーカーは選ばない');
  }
});

test('避けたいものと、気温の読みまちがいをしない', () => {
  for (const text of ['黒はやめて', '黒はいらない', '黒は着ない', '黒はだめ', '黒はNG', '黒は禁止', '黒は無理', '黒以外で']) {
    const r = readRequest(text, NOW);
    assert.ok(r.avoid.includes('ブラック') && !r.want.includes('ブラック'), text);
  }
  assert.ok(readRequest('黒い服で着ていないもの', NOW).want.includes('ブラック'));
  for (const text of ['1度も着ていない服', '1度だけ着た服', 'もう一度考えて']) assert.equal(readRequest(text, NOW).temp, null, text);
  assert.equal(readRequest('マイナス3度の通勤', NOW).temp, -3);
  assert.equal(readRequest('暖かい服がいい', NOW).cold, true);
  assert.equal(readRequest('涼しい格好がいい', NOW).hot, true);
  assert.equal(readRequest('暖かい日のコーデ', NOW).cold, false);
  for (const text of ['お茶', '赤ちゃん', '青空', '黒板', '面白い', '白衣', '生成AI']) assert.deepEqual(colorsInText(text), [], text);
});

test('続きの質問は、前の場面や天気に重ねて読む', () => {
  table([
    [['授業参観のコーデは？', '寒い日なら？'], /【きちんとした場・寒い日】/],
    [['仕事のコーデは？', '雨だったら？', 'ほかには？'], /【きちんとした場・雨】.*ほかの組み合わせ/],
    [['最高気温10度の仕事の日のコーデは？', '20度なら？'], /【きちんとした場・20度】/],
    [['きょうのコーデは？', 'じゃあ靴は？'], /1つ目のコーデには、次の靴が合います/],
    [['グレーのニットに合う服は？', '寒い日なら？'], /「グレーのニット」に合わせるなら/],
  ]);
  // コーデの話をしていないときの「ほかには？」には、答えを作らない。
  assert.equal(talk('ニットの洗い方は？', 'ほかには？').unsure, true);
});

test('いくつ・どの服と書いてあれば、そのとおりに出す', () => {
  assert.equal(ask('コーデを3つ考えて').groups.length, 3);
  assert.equal(ask('1週間分のコーデを考えて').groups.length, 5);
  table([
    ['黒いスカートと白いスニーカーのコーデ', /スカートは、手持ちに見つかりませんでした/],
    ['黒いスラックスと緑のスニーカーのコーデ', /^グリーンのスニーカーは、手持ちに見つかりませんでした。\n「ブラックのスラックス」に合わせるなら/],
    ['緑のスニーカーを履いていきたい', /^グリーンのスニーカーは、手持ちに見つかりませんでした。\n「ホワイトのスニーカー」に合わせるなら/],
    ['ブルーのシャツに合うパンツは？', /「ブルーのシャツ」に合わせるなら、次のパンツがよさそうです/],
    ['この服に合うパンツは？', /どの服のことかが、分かりませんでした/, []],
    ['帽子をかぶって出かけたい', /「ブラックのキャップ」に合わせるなら/],
    ['コーデを考えて、ピクニックに行くよ', /場面や天気は読みとれなかった|【/],
  ]);
  const worn = ask('きのう着た服以外でコーデ');
  assert.match(worn.text, /12月30日（水）に着た上下の服を使わない/);
  assert.equal(ids(worn).some((id) => ['t3', 'b1'].includes(id)), false);
});

test('汚れと手入れは、服選びと取りちがえない', () => {
  table([
    ['シャツにコーヒーをこぼした', /ぬらした布/, []],
    ['血がついた', /水でぬらして/, []],
    ['コートのボタンが取れた', /直し方までは答えられません/, []],
    ['ニットの洗い方は？', /ニットは、.*平らに/, []],
    ['白いスニーカーの洗い方は？', /スニーカーは、ひもと中敷き/, []],
    ['泥だらけの体操服の洗い方', /乾かして/, []],
    ['コートはクリーニングに出したほうがいい？', /コートは、/, []],
  ]);
  assert.equal(ask('図工で汚れる日のコーデは？').groups[0].kind, 'outfit');
});

test('使い方と、買うかどうかの相談は、その画面を案内する', () => {
  table([
    ['登録のしかたは？', /「＋」/], ['機種変するときは？', /「書き出す」/], ['写真は外に送られる？', /外へは送らない/],
    ['これ買っていい？', /「買うか迷う」/], ['何を買うべき？', /基本の服はそろっています|気づきました/],
  ]);
});

test('分からない質問に、それらしい答えを作らない', () => {
  for (const text of ['きょうの天気は？', '円周率を教えて', 'おすすめの映画は？', '髪型はどうすればいい？', '今日のランチは？', 'おしゃれに見えるコツは？']) {
    const r = ask(text);
    assert.equal(r.unsure, true, text);
    assert.deepEqual(r.groups, [], text);
  }
});

test('文の中の日にち・期間・数を読む', () => {
  assert.equal(dayIn('おととい', TODAY), '2026-12-29');
  assert.equal(dayIn('10日前', TODAY), '2026-12-21');
  assert.equal(dayIn('1月5日に', TODAY), '2026-01-05');
  assert.ok(spanIn('先月着た服', TODAY).has('2026-11-30') && !spanIn('先月着た服', TODAY).has('2026-12-01'));
  assert.ok(spanIn('去年の10月に着た服', TODAY).has('2025-10-10'));
  assert.equal(lengthIn('半年着ていない'), 183);
  assert.ok(lengthIn('3か月以上着ていない') >= 90);
  assert.equal(nthIn('2つ目に合うバッグは？'), 1);
  assert.equal(amountIn('コーデを3つ'), 3);
});

const LOOK = (some, color) => ({
  vec: Int8Array.from({ length: 512 }, () => 1), types: { ...Object.fromEntries(Object.keys(TYPES).map((k) => [k, 0])), ...some },
  colors: [{ name: color, score: 1 }], patterns: { solid: 0.9 }, materials: { cotton: 1 },
});

test('写真を付けた質問は、書いてあることに答える', () => {
  const look = LOOK({ tshirt: 0.95 }, 'ホワイト');
  table([
    ['これに似た服、持ってる？', /似ているのは、次の服/, ['t1', 't4']],
    ['この服の洗い方は？', /裏返して/, []],
    ['これに合うパンツは？', /合わせるなら、次のボトムス/],
    ['靴は？', /合わせるなら、次の靴/, ['s1', 's2']],
    ['同じ色の服は？', /ホワイトの服は3着/, ['t1', 't4', 's2']],
    ['ブラックのスラックスに合う？', /「ブラックのスラックス」とは、色/, ['b1']],
    ['これは冬に着られる？', /春・夏/, []],
    ['コーヒーのしみが付いた', /ぬらした布/, []],
    ['これ買っていい？', /「買うか迷う」/, []],
  ], (text) => ask(text, { look }));
  assert.match(ask('', { look: LOOK({ longtee: 0.4, knit: 0.3 }, 'グレー') }).text, /はっきり分かりませんでした/);
});

test('買うか迷う: 分からないことを、見送る理由にしない', () => {
  const judge = (o) => judgePurchase({ items: ITEMS, looks: new Map(), similarity: () => 0.2, wears: WEARS, now: NOW, ...o });
  // 種類がはっきりしない写真。
  const dim = judge({ look: LOOK({ shirt: 0.5, blouse: 0.3 }, 'パープル') });
  assert.equal(dim.stop, false);
  assert.match(dim.text, /種類がはっきり分からなかった.*シャツ・ブラウス.*「ひとこと」に「ブラウスです」/);
  // ひとことに書いてある種類は、見た目より確か。合わせたい服や、持っている服の種類とは取りちがえない。
  assert.match(judge({ look: LOOK({ shirt: 0.5, blouse: 0.3 }, 'パープル'), note: 'ブラウスです。6000円' }).text, /「パープルのブラウス」に見えます/);
  assert.match(judge({ look: LOOK({ shirt: 0.9 }, 'パープル'), note: 'ジーンズに合わせたい' }).text, /「パープルのシャツ」に見えます/);
  // 写真の写っていない商品ページ。色が分からないので、合う服の数では決めない。
  const words = judge({ look: null, page: { isPage: true, name: 'ウールブレンドニット', price: 12000 } });
  assert.equal(words.stop, false);
  assert.match(words.text, /色が分からないので/);
  assert.doesNotMatch(words.text, /合わせやすい手持ちが/);
});

test('写真をまねする: はっきり見えないものを、写っていると言い切らない', () => {
  const look = LOOK({ skirt: 0.35, tshirt: 0.3 }, 'ブラウン');
  const r = recreate([look, look, look], '', ITEMS, new Map(), () => 0.2);
  assert.match(r.reason, /に見えます/);
  assert.doesNotMatch(r.reason, /写っています/);
});
