/**
 * AI の機能の呼び出し口。
 *
 * すべてこの端末の中で動く。写真も質問も外へ送らないので、
 * キーも登録もいらず、回数の上限も料金もない。
 *   写真を見る …… src/ai/vision.js（小さな画像 AI。はじめて使うときに読みこむ）
 *   文字を読む …… 同じく vision.js と、読んだ文字を分ける src/ai/page.js
 *   答えを作る …… src/ai/style.js・advice.js（決まりごとによる計算）
 */
import { look, lookAtItems, pruneLooks, readText } from './ai/vision.js';
import { readPage } from './ai/page.js';
import { similarity } from './ai/similarity.js';
import { answer, judgePurchase, recreate, toMetadata } from './ai/advice.js';
import { buildOutfits, explain, likedPairs, profile, readRequest } from './ai/style.js';

export { onAiProgress } from './ai/vision.js';
export { GREETING } from './ai/advice.js';

/** 1 度に読み取る写真の枚数。 */
export const MAX_AI_IMAGES = 4;

/**
 * 写真から、登録する服の情報を読み取る。
 * images は一覧用に縮めた写真、sources は縮める前の写真（文字を読むのに使う）。
 */
export const analyzeImages = async (images, sources, categories, colors) => {
  const pages = [];
  let textFailed = false;
  for (const src of sources.slice(0, MAX_AI_IMAGES)) {
    // 文字が読めなくても、服の種類と色だけは答える。
    try { pages.push(await readText(src)); } catch { textFailed = true; break; }
  }
  const page = readPage(pages);
  const looks = [];
  for (const [n, src] of images.slice(0, MAX_AI_IMAGES).entries()) {
    // 文字ばかりの画面写真（組成の表など）は、服の見た目の判断に使わない。
    if (n && pages[n]?.lines.length > 12) continue;
    looks.push(...await look(src, [n === 0 && page.photo ? page.photo : [0, 1]]));
  }
  return { data: toMetadata(looks, categories, colors, page), textFailed };
};

export const askChat = async (question, image, history, items, coords) => answer(question, history, items, coords, image ? (await look(image))[0] : null);

export const askStylist = async (baseItem, request, items, coords = []) => {
  const closet = items.map((i) => profile(i));
  const base = closet.find((p) => p.id === baseItem.id);
  const req = readRequest(request);
  const liked = likedPairs(coords);
  return buildOutfits(closet, { base, req, liked })
    .map(({ parts }) => ({ itemIds: parts.map((p) => p.id), reason: explain(parts, req, liked) }));
};

export const askStopper = async (image, note, items) => {
  const [wish] = await look(image);
  const looks = await lookAtItems(items);
  pruneLooks(items);
  return judgePurchase(wish, note, items, looks, similarity);
};

export const askReverse = async (image, note, items) => {
  // 上半身と下半身を別々に見る。全体を 1 度に見ると、上下のどちらかしか分からない。
  const parts = await look(image, [[0, 1], [0.12, 0.45], [0.5, 0.45]]);
  const looks = await lookAtItems(items);
  pruneLooks(items);
  return recreate(parts, note, items, looks, similarity);
};
