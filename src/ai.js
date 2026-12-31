/**
 * AI の機能の呼び出し口。
 *
 * 実際にモデルを動かすのは worker/（Cloudflare Workers AI）で、
 * ここは「送るものを小さくする」「返ってきたものを確かめる」「断られた理由を
 * 使う人の言葉にする」の 3 つだけを受け持つ。利用者のキーは要らない。
 */
const ENDPOINT = __AI_ENDPOINT__;

/** 中継の URL が入っていない版では、AI の機能を「準備中」にする。 */
export const AI_READY = Boolean(ENDPOINT);

/** 1 度に読み取れる写真の枚数。worker/src/tasks.js の MAX_IMAGES と同じ値にする。 */
export const MAX_AI_IMAGES = 4;
const MAX_ITEMS = 300;
const TIMEOUT_MS = 60_000;

const MESSAGES = {
  daily_limit: 'みんなで使える今日の分を使いきりました。朝9時をすぎると、また使えます',
  too_fast: '続けて使いすぎたようです。1分ほど待ってからお試しください',
  busy: 'AIが混み合っています。少し待ってからお試しください',
  timeout: 'AIの返事に時間がかかりすぎました。もう一度お試しください',
  too_large: '写真が大きすぎます。枚数を減らしてお試しください',
  bad_image: 'この写真はAIで読み取れませんでした。別の写真でお試しください',
  bad_output: 'AIの返事をうまく読み取れませんでした。もう一度お試しください',
  offline: 'AIにつながりませんでした。インターネットの接続を確かめてください',
};
const fail = (code) => new Error(MESSAGES[code] || 'AIの機能でエラーが起きました。時間をおいてお試しください');

const post = async (payload) => {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { result: data.result } : { error: data.error || 'unknown' };
  } catch (err) {
    return { error: err?.name === 'TimeoutError' ? 'timeout' : 'offline' };
  }
};

const ask = async (payload) => {
  let r = await post(payload);
  // 混雑は少し待てば空くことが多い。ほかの失敗は、くり返しても枠を減らすだけ。
  if (r.error === 'busy') {
    await new Promise((done) => setTimeout(done, 2000));
    r = await post(payload);
  }
  if (r.error) throw fail(r.error);
  return r.result;
};

const slim = (items) => items.slice(0, MAX_ITEMS)
  .map(({ name, category, color, seasons }) => ({ name, category, color, seasons }));

/** AI が返した番号を、手元の服の ID へ戻す。無い番号と重なりは落とす。 */
const toIds = (numbers, items) => [...new Set((Array.isArray(numbers) ? numbers : [])
  .map((n) => items.slice(0, MAX_ITEMS)[Number(n) - 1]?.id).filter(Boolean))];

const text = (v) => (typeof v === 'string' ? v.trim() : '');

export const analyzeImages = async (images, categories, colors) => {
  const r = await ask({ task: 'analyze', images: images.slice(0, MAX_AI_IMAGES), categories, colors });
  if (!r || typeof r !== 'object') throw fail('bad_output');
  return {
    name: text(r.name) || '名称未設定',
    category: text(r.category) || '未分類',
    color: text(r.color) || '-',
    seasons: ['春', '夏', '秋', '冬'].filter((s) => Array.isArray(r.seasons) && r.seasons.includes(s)),
    material: text(r.material) || '-',
    brand: text(r.brand),
    price: Number(r.price) > 0 ? Math.round(Number(r.price)) : null,
    purchaseYear: /^\d{4}$/.test(String(r.purchaseYear ?? '')) ? String(r.purchaseYear) : '',
    coordinate: text(r.coordinate),
    advice: text(r.advice),
  };
};

export const askChat = (question, image, history, items, coords) => ask({
  task: 'chat', question, image,
  // 前の写真は送り直さない。写真 1 枚で文章何往復ぶんもの枠を使うため。
  history: history.slice(-8).map(({ role, text: t }) => ({ role, text: t })),
  items: slim(items),
  favorites: coords.filter((c) => c.rating >= 4)
    .map((c) => c.itemIds.map((id) => items.find((i) => i.id === id)?.name).filter(Boolean).join(' と '))
    .filter(Boolean),
});

export const askStylist = async (baseItem, request, items) => {
  // 基準の服を先頭に置く。服が多くて後ろを送らないときも、必ず入るように。
  const ordered = [baseItem, ...items.filter((i) => i.id !== baseItem.id)];
  const r = await ask({ task: 'stylist', base: 1, request, items: slim(ordered) });
  return (Array.isArray(r?.suggestions) ? r.suggestions : []).slice(0, 3)
    .map((s) => ({ itemIds: toIds(s?.items, ordered), reason: text(s?.reason) }));
};

export const askStopper = (image, note, items) => ask({ task: 'stopper', image, note, items: slim(items) });

export const askReverse = async (image, note, items) => {
  const r = await ask({ task: 'reverse', image, note, items: slim(items) });
  return { itemIds: toIds(r?.items, items), reason: text(r?.reason) };
};
