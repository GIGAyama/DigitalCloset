/**
 * 写真を見る AI の、画面側の窓口。
 * 写真を切り出して Worker に渡し、手持ちの服の結果は端末に控えておく。
 */
import MODEL from './model.json';

const SIZE = 224;
const IDLE_MS = 3 * 60_000;

const MESSAGES = {
  offline: 'AIの準備ができませんでした。インターネットにつないで、もう一度お試しください（準備ができたあとは、圏外でも使えます）',
  unsupported: 'この端末ではAIを動かせませんでした。ブラウザを新しくするか、ほかのタブを閉じてお試しください',
  bad_image: 'この写真は読み取れませんでした。別の写真でお試しください',
  stopped: 'AIを止めました',
};
/** friendly … そのまま画面に出してよい文 / code … わけ（offline, unsupported, bad_image, stopped） */
const fail = (code) => Object.assign(new Error(MESSAGES[code]), { friendly: true, code });

// --- 進みぐあい -------------------------------------------------------------
const listeners = new Set();
const tell = (text) => listeners.forEach((fn) => fn(text));
// いましている仕事の文。AI の読みこみの文で上書きしたあと、ここから元に戻す。
let doing = '';
const report = (text) => { doing = text; tell(text); };
/** AI の準備や見くらべの進みぐあいを受けとる。何もしていないときは空文字。 */
export const onAiProgress = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// --- Worker -----------------------------------------------------------------
let worker = null;
let idle = 0;
let seq = 0;
const waiting = new Map();

const stop = (code) => {
  worker?.terminate();
  worker = null;
  for (const { reject } of waiting.values()) reject(fail(code));
  waiting.clear();
};

const mb = (bytes) => Math.round(bytes / 1024 / 1024);
const getWorker = () => {
  if (worker) return worker;
  // 2 回目からは端末の中の控えを読むだけなので、「はじめの 1 回」とは言わない。
  let first = false;
  isAiReady().then((ready) => { first = !ready; });
  worker = new Worker(new URL('./vision.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if ('got' in data) {
      if (data.got < data.total) tell(first ? `AIを読みこんでいます… ${mb(data.got)}/${mb(data.total)}MB（はじめの1回だけ）` : 'AIを動かす準備をしています…');
      else tell(doing || 'AIを動かす準備をしています…');
      return;
    }
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job?.reject(fail(data.error)); else job?.resolve(data.result);
  };
  const mine = worker;
  worker.onerror = async () => {
    // Worker のファイルそのものが取れないときも、ここに来る。「端末が古い」と誤って伝えない。
    const code = navigator.onLine === false || !(await isAiReady()) ? 'offline' : 'unsupported';
    if (worker === mine) stop(code);
  };
  return worker;
};
/** いまの仕事をやめる。待っていたものは、code が 'stopped' の失敗になる。 */
export const cancelAi = () => stop('stopped');

const MODELS = Object.fromEntries(['vision', 'textFind', 'textRead'].map((k) => [k, MODEL[k]]));

const run = (pixels, job = {}) => new Promise((resolve, reject) => {
  clearTimeout(idle);
  const id = ++seq;
  waiting.set(id, { resolve, reject });
  const models = Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { url: new URL(m.file, document.baseURI).href, bytes: m.bytes }]));
  getWorker().postMessage({ id, pixels, models, ...job }, [pixels.buffer]);
}).finally(() => {
  clearTimeout(idle);
  // AI は 100MB ほどのメモリを使う。使い終わったら返さないと、
  // メモリの少ない Chromebook がほかのタブを捨ててしまう。
  if (!waiting.size) idle = setTimeout(() => stop('unsupported'), IDLE_MS);
});

// --- 写真の切り出し ---------------------------------------------------------
const decode = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(fail('bad_image'));
  img.src = src;
});

/** 写真の一部を正方形にする。top / height は写真の高さに対する割合。 */
const cut = (img, top = 0, height = 1) => {
  const w = img.naturalWidth;
  const h = img.naturalHeight * height;
  const side = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (w - side) / 2, img.naturalHeight * top + (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
};

/** 写真を見る。regions は [上端, 高さ] の並び。省くと写真の真ん中を見る。 */
export const look = async (src, regions = [[0, 1]]) => {
  const img = await decode(src);
  report('写真を見ています…');
  try {
    return await Promise.all(regions.map(([top, height]) => run(cut(img, top, height))));
  } finally {
    report('');
  }
};

// --- 写真の文字 -------------------------------------------------------------
const TEXT_WIDTH = 1080;
const MAX_TILES = 4;

/**
 * 写真の文字を読む。src には縮める前の写真を渡す。
 * 一覧用に縮めた写真では、商品ページの値段や組成の字がつぶれて読めない。
 */
export const readText = async (src) => {
  const url = src instanceof Blob ? URL.createObjectURL(src) : src;
  try {
    const img = await decode(url);
    const k = Math.min(1, TEXT_WIDTH / Math.min(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k);
    const h = Math.round(img.naturalHeight * k);
    // 縦に長い画面写真は、分けて読む。1 度に縮めると字が小さくなりすぎる。
    // 切れ目の行を落とさないよう、少し重ねる。
    const tile = Math.min(h, Math.round(w * 2.4));
    const step = tile - Math.round(w * 0.08);
    const lines = [];
    for (let n = 0, top = 0; n < MAX_TILES && (n === 0 || top + w * 0.08 < h); n++, top += step) {
      report('写真の文字を読んでいます…');
      const th = Math.min(tile, h - top);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = th;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, th);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, -top, w, h);
      const found = await run(ctx.getImageData(0, 0, w, th).data, { kind: 'read', w, h: th });
      for (const l of found) {
        const moved = { ...l, y0: l.y0 + top, y1: l.y1 + top };
        if (!lines.some((x) => Math.abs(x.y0 - moved.y0) < (l.y1 - l.y0) * 0.5 && Math.abs(x.x0 - l.x0) < (l.y1 - l.y0))) lines.push(moved);
      }
    }
    return { w, h, lines };
  } finally {
    if (src instanceof Blob) URL.revokeObjectURL(url);
    report('');
  }
};

// --- 先に準備しておく -------------------------------------------------------
/** AI の部品をぜんぶ読みこむ。Wi-Fi のある所で済ませておきたいときに使う。 */
export const prepareAi = async () => {
  report('AIを動かす準備をしています…');
  try { await run(new Uint8ClampedArray(64 * 64 * 4).fill(255), { kind: 'read', w: 64, h: 64 }); } finally { report(''); }
};

/** AI の部品が、もうこの端末に控えてあるか（控えがあれば、圏外でも使える）。 */
export const isAiReady = async () => {
  try { return (await Promise.all(Object.values(MODELS).map((m) => caches.match(new URL(m.file, document.baseURI).href)))).every(Boolean); } catch { return false; }
};

// --- 手持ちの服の控え -------------------------------------------------------
// 服の本体とは別のデータベースに置く。消えても作り直せるもので、書き出しにも含めない。
const openCache = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('GigaClosetAI', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('looks', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const cacheOp = async (mode, op) => {
  const db = await openCache();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('looks', mode);
      const r = op(tx.objectStore('looks'));
      tx.oncomplete = () => resolve(r?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
};
// 写真か AI のどちらかが替わったら、見直す。
const stamp = (item) => `${MODEL.vision.sha256.slice(0, 8)}:${item.imageUrl.length}:${item.imageUrl.slice(-32)}`;

/** 前に見た結果の控え。ID → 結果の Map。まだ見ていない服は入らない。 */
export const readLooks = async (items) => {
  const saved = new Map((await cacheOp('readonly', (s) => s.getAll()).catch(() => []))?.map((r) => [r.id, r]));
  return new Map(items.filter((i) => i.imageUrl && saved.get(i.id)?.stamp === stamp(i)).map((i) => [i.id, saved.get(i.id).look]));
};
/** 見た結果を、服の控えにする。写真を見て登録した服は、これで見直さずに済む（look は item の写真を見たものに限る）。 */
export const saveLook = (item, result) => cacheOp('readwrite', (s) => s.put({ id: item.id, stamp: stamp(item), look: result })).catch(() => {});

/** 手持ちの服を見る。1 度見たものは控えを使う。返り値は ID → 結果の Map。 */
export const lookAtItems = async (items) => {
  const out = await readLooks(items);
  const todo = items.filter((i) => i.imageUrl && !out.has(i.id));
  try {
    for (const [n, item] of todo.entries()) {
      report(`手持ちの服を見くらべています… ${n + 1}/${todo.length}（次からは速くなります）`);
      let img;
      // 1 着の写真がこわれていても、残りの服で答えられる。
      try { img = await decode(item.imageUrl); } catch { continue; }
      const result = await run(cut(img));
      out.set(item.id, result);
      await saveLook(item, result);
    }
  } finally {
    report('');
  }
  return out;
};

/**
 * まだ見ていない服を、1 着ずつ見て控えておく。進みぐあいは出さない。
 * 1 着ごとに next() を待ち、false ならそこでやめる。
 */
export const lookAhead = async (items, next) => {
  const done = await readLooks(items);
  for (const item of items) {
    if (!item.imageUrl || done.has(item.id)) continue;
    if (!(await next())) return;
    let img;
    try { img = await decode(item.imageUrl); } catch { continue; }
    await saveLook(item, await run(cut(img)));
  }
};

/** もう無い服の控えを片づける。 */
export const pruneLooks = async (items) => {
  const ids = new Set(items.map((i) => i.id));
  const keys = await cacheOp('readonly', (s) => s.getAllKeys()).catch(() => []);
  const gone = (keys || []).filter((k) => !ids.has(k));
  if (gone.length) await cacheOp('readwrite', (s) => { gone.forEach((k) => s.delete(k)); }).catch(() => {});
};
