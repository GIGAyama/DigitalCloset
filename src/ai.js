/**
 * AI の機能の呼び出し口。
 *
 * すべてこの端末の中で動く。写真も質問も外へ送らないので、
 * キーも登録もいらず、回数の上限も料金もない。
 *   写真を見る …… src/ai/vision.js（小さな画像 AI。はじめて使うときに読みこむ）
 *   文字を読む …… 同じく vision.js と、読んだ文字を分ける src/ai/page.js
 *   答えを作る …… src/ai/style.js・advice.js（決まりごとによる計算）
 */
import { look, lookAtItems, pruneLooks, readLooks, readText } from './ai/vision.js';
import { readPage } from './ai/page.js';
import { cropPhoto, findPhoto } from './ai/crop.js';
import { similarity } from './ai/similarity.js';
import { candidates, judgePurchase, missingOptions, reading, recreate, toMetadata } from './ai/advice.js';
import { answer, dayToWear } from './ai/chat.js';
import { suggest } from './ai/style.js';
import { TYPES } from './ai/catalog.js';

export { cancelAi, isAiReady, onAiProgress, prepareAi } from './ai/vision.js';
export { remake } from './ai/advice.js';
export { EXAMPLES, GREETING } from './ai/chat.js';
export { lookAhead, saveLook } from './ai/vision.js';

/** 1 度に読み取る写真の枚数。 */
export const MAX_AI_IMAGES = 4;

const LABEL_SURE = 0.45;   // 服の写真の 95% は、これより自信がある。品質表示の接写は 0.4 ほど
const TEXTY = 6;           // これより行が多くて、写真の四角も無ければ、組成の表などの「文字だけの写真」とみなす
const inside = (r, l, k) => { const [x, y] = [(l.x0 + l.x1) / 2 * k, (l.y0 + l.y1) / 2 * k]; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; };

/**
 * 写真を順に調べる。文字が読めなくても止めない（見た目の判断だけで続ける）。
 *   shots[n].kind … 'page' 商品ページ（image に、服の写真だけを切り抜いたもの）
 *                   'plain' 服の写真 / 'text' 品質表示や組成の表（服は写っていない）
 *   main … 一覧に使うとよい写真の番号。服の写った写真が 1 枚も無ければ -1
 */
const examine = async (sources, images) => {
  const pages = [];
  let textFailed = false;
  for (const src of sources) {
    try { pages.push(await readText(src)); } catch (err) { if (err?.code === 'stopped') throw err; textFailed = true; break; }
  }
  const { isPage, at } = readPage(pages);
  const shots = [];
  for (const [n, src] of sources.entries()) {
    const lines = pages[n]?.lines || [];
    const near = at?.page === n ? at.lines : [];
    const rect = isPage && (near.length || lines.length >= 4) ? await findPhoto(src, pages[n], near).catch(() => null) : null;
    // 写真の中の文字（Tシャツのロゴなど）を、商品名や値段と取りちがえない。
    if (rect) pages[n] = { ...pages[n], lines: lines.filter((l) => !inside(rect, l, rect.scale)) };
    const image = rect && await cropPhoto(src, rect);
    if (!image && isPage && lines.length > TEXTY) { shots.push({ kind: 'text', look: null, image: null }); continue; }
    const [seen] = await look(image || images[n]);
    const label = !image && isPage && Math.max(...Object.values(seen.types)) < LABEL_SURE;
    shots.push({ kind: label ? 'text' : image ? 'page' : 'plain', look: label ? null : seen, image });
  }
  return { page: readPage(pages), shots, main: shots.findIndex((s) => s.look), textFailed };
};

/**
 * 写真から、登録する服の情報を読み取る。
 * images は一覧用に縮めた写真、sources は縮める前の写真（文字を読むのに使う）。
 *
 *   data  … 読み取れた項目だけ（name, category, color, seasons, brand, price, material, coordinate, advice）
 *   shots … 写真ごとの [{ kind, image }]。kind は 'plain' 服の写真 / 'page' 商品ページ（image に、服の写真だけを切り抜いたもの）
 *           / 'text' 品質表示や組成の表（服は写っていない）。調べなかった 5 枚目からは入らない
 *   main  … 一覧に使うとよい写真の番号。-1 なら服が写っていないので、服の写真も足してもらう
 *   image … main が商品ページのとき、その切り抜き（shots[main].image と同じ）。そうでなければ null
 *   look  … main を見た結果。保存した服といっしょに saveLook(item, look) へ渡すと、あとで見直さずに済む
 *   seen  … 見立ての候補。remake() に渡すと、選び直した種類や色で書き直せる。{ types: [{ key, name }], colors: [名前], sure }
 *   add   … 候補に足すとよい名前。{ color: 'ピンク', category: 'ワンピース' }（無い項目は入らない）
 */
export const analyzeImages = async (images, sources, categories, colors) => {
  const { page, shots, main, textFailed } = await examine(sources.slice(0, MAX_AI_IMAGES), images);
  const looks = main < 0 ? [] : [shots[main], ...shots.filter((_, n) => n !== main)].map((s) => s.look).filter(Boolean);
  const seen = reading(looks, page);
  return {
    data: toMetadata(looks, categories, colors, page), textFailed, main, image: shots[main]?.image || null, look: shots[main]?.look || null,
    shots: shots.map(({ kind, image }) => ({ kind, image })), ...guess(seen, categories, colors),
  };
};

/** 見立ての候補を、画面で使う形にする。 */
const guess = (seen, categories, colors) => ({ seen: { ...seen, types: seen.types.map((key) => ({ key, name: TYPES[key].name })) }, add: missingOptions(seen, categories, colors) });

/**
 * もう調べてある服の、見立ての候補。服の ID → { seen, add } の Map。
 * 控えから作るので、待ち時間は無い。まだ調べていない服は入らない。
 */
export const guessesOf = async (items, categories, colors) => new Map([...await readLooks(items)].map(([id, l]) => [id, guess(reading([l]), categories, colors)]));

/**
 * いま登録しようとしている服と、よく似た手持ち（服の ID の並び）。2 重に登録するのを防ぐ。
 * すでに見たことのある服とだけくらべるので、待ち時間は無い。
 */
export const findTwins = async (seen, items) => {
  const looks = await readLooks(items);
  return items.filter((i) => looks.has(i.id)).map((i) => [i.id, similarity(looks.get(i.id).vec, seen.vec)]).filter(([, s]) => s > 0.95).sort((a, b) => b[1] - a[1]).map(([id]) => id);
};

/**
 * ここから下の closet は、useCloset() の値のうち使うもの
 * { items, active, coords, wears, wearLogs, notes, today } を渡す。答えに使うのは、手放していない服（active）だけ。
 * items は、「合わない」と答えた組み合わせに、手放した服が入っていたかを見るために使う。
 */

/**
 * 相談に答える。{ text, groups: [{ kind: 'outfit' | 'items', itemIds, reason }], unsure, forecast }
 * forecastOn(日付) … 天気予報 { name 都市, day } を返す関数（weather/store.js）。「きょうのコーデは？」のように、日にちの書いてある質問でだけ呼ぶ
 */
export const askChat = async ({ question, image = null, history = [], closet, forecastOn }) => {
  const { today } = closet;
  const date = image ? '' : dayToWear({ text: question, history, today });
  const sky = date && await forecastOn(date);
  return answer({
    text: question, history, look: image ? (await look(image))[0] : null, sky: sky ? { date, ...sky } : null,
    items: closet.active, all: closet.items, coords: closet.coords, wears: closet.wears, wearLogs: closet.wearLogs, notes: closet.notes, today,
  });
};

/**
 * コーデを組む。{ outfits: [{ itemIds, rows, reason, memo }], note } を返す。よいものから count 組まで。
 *   rows … 外から見える服の ID を、上と下の 2 段に分けたもの / memo … 保存して残すほうの理由（その日の天気のことをのぞいたもの）
 *   base … 必ず入れる服。null なら、おまかせ / request … 「寒い日の仕事」のような要望
 *   weather … その日の天気予報（weather/forecast.js の dayWeather()）。無ければ、いまの季節で考える
 *   seen … もう見せた組み合わせ（服の ID の並び）。同じものは出さない / past … 前の日までに見せたもの。ほかにあれば出さない
 *   note … どの案にも当てはまる注意（主役の服が季節に合わない、など）。無ければ空
 */
export const askStylist = async ({ base = null, request = '', weather = null, seen = [], past = [], count = 3, closet }) => {
  const list = suggest({ base, request, weather, seen, past, count, items: closet.items, coords: closet.coords, wears: closet.wears, today: closet.today });
  return { outfits: list.map(({ itemIds, rows, reason, memo }) => ({ itemIds, rows, reason, memo })), note: list.note };
};

const lookAtCloset = async (items) => { const looks = await lookAtItems(items); pruneLooks(items); return looks; };
const NO_CLOTHES = '服の写真が見つかりませんでした。服が写っているところの写真でお試しください';

/**
 * 買おうか迷っている服の写真か、商品ページの画面写真を見て、手持ちの服とくらべる。
 * 返り値は judgePurchase のものに、image（商品ページから切り抜いた写真。無ければ null）を足したもの。
 */
export const askStopper = async ({ image, source = image, note = '', closet }) => {
  const { page, shots } = await examine([source], [image]);
  if (!shots[0].look && !reading([], page).types.length) throw Object.assign(new Error(NO_CLOTHES), { friendly: true });
  return { ...judgePurchase({ look: shots[0].look, page, note, items: closet.active, looks: await lookAtCloset(closet.active), similarity, wears: closet.wears }), image: shots[0].image };
};

// 上半身と下半身を別々に見る。全体を 1 度に見ると、上下のどちらかしか分からない。
const lookAtPerson = (image) => look(image, [[0, 1], [0.12, 0.45], [0.5, 0.45]]);

/** 雑誌などのコーデの写真を、手持ちの服で組む。{ itemIds, reason, missing: [手持ちに無い場所の名前] } */
export const askReverse = async ({ image, note = '', closet }) => recreate(await lookAtPerson(image), note, closet.active, await lookAtCloset(closet.active), similarity);

/** 着ている写真から、その服らしい手持ちを挙げる。[{ label, itemIds }]（近い順） */
export const askWorn = async ({ image, closet }) => candidates(await lookAtPerson(image), closet.active, await lookAtCloset(closet.active), similarity);
