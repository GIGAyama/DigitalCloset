/**
 * 商品ページの画面写真から、服の写真だけを正方形に切り抜く。
 *
 * 画面写真をそのまま登録すると、一覧では文字ばかりで、何の服か分からない。
 * 読んだ文字の場所を手がかりに、
 *   (1) 文字のすぐまわりの色を「紙の色」とし  (2) 紙の色でないかたまりを探し
 *   (3) 値段の近くにある、いちばん大きいものを、商品の写真とみなす。
 */
import { loadImage } from '../lib/image.js';

const VIEW = 270;   // 写真を探すときの、画面写真の短い辺
const VIEW_IN = 200; // 写真の中で服を探すときの、長い辺
const SIZE = 800;
const MARGIN = 0.08;

const far = (px, i, c) => Math.abs(px[i] - c[0]) + Math.abs(px[i + 1] - c[1]) + Math.abs(px[i + 2] - c[2]);
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** つながったかたまりごとの、画素の数と四角。 */
const blobs = (mask, w, h) => {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    const stack = [s];
    seen[s] = 1;
    const b = { n: 0, x0: w, y0: h, x1: 0, y1: 0 };
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      b.n++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1);
      b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) if (ok && mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    out.push(b);
  }
  return out;
};

/** 四角の端の、すかすかの行と列（区切り線や、写真送りの点）を落とす。 */
const trim = (mask, w, b, need) => {
  const r = { ...b };
  const row = (y) => { let n = 0; for (let x = r.x0; x < r.x1; x++) n += mask[y * w + x]; return n / (r.x1 - r.x0); };
  const col = (x) => { let n = 0; for (let y = r.y0; y < r.y1; y++) n += mask[y * w + x]; return n / (r.y1 - r.y0); };
  while (r.y1 - r.y0 > 4 && row(r.y0) < need) r.y0++;
  while (r.y1 - r.y0 > 4 && row(r.y1 - 1) < need) r.y1--;
  while (r.x1 - r.x0 > 4 && col(r.x0) < need) r.x0++;
  while (r.x1 - r.x0 > 4 && col(r.x1 - 1) < need) r.x1--;
  return r;
};

/**
 * 小さくした画面写真（px は RGBA）の中の、商品の写真の四角。
 *   lines … 読んだ文字の場所 [{ x0, y0, x1, y1 }]（この px の上の座標）
 *   near  … 値段や商品名の行。この近くにある写真を選ぶ
 * 返り値の own は「背景ごと四角い写真」か（ちがえば、紙の上に服だけが置いてある）。無ければ null。
 */
export const findRect = (px, w, h, lines, near = []) => {
  const at = (x, y) => (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4;
  const around = (l) => [[l.x0 - 3, (l.y0 + l.y1) / 2], [l.x1 + 3, (l.y0 + l.y1) / 2], [(l.x0 + l.x1) / 2, l.y0 - 3], [(l.x0 + l.x1) / 2, l.y1 + 3]].map(([x, y]) => at(x, y));

  // 紙の色。文字のすぐ外側の色を集めて、いちばん多いものにする。
  const votes = new Map();
  for (const l of lines) for (const i of around(l)) {
    const key = [0, 1, 2].map((c) => Math.round(px[i + c] / 12)).join();
    votes.set(key, [...(votes.get(key) || []), i]);
  }
  const most = [...votes.values()].sort((a, b) => b.length - a.length)[0];
  if (!most) return null;
  const paper = [0, 1, 2].map((c) => middle(most.map((i) => px[i + c])));

  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = far(px, i * 4, paper) > 18 ? 1 : 0;
  const onPaper = lines.filter((l) => around(l).filter((i) => far(px, i, paper) <= 18).length >= 3);
  for (const l of onPaper) {
    for (let y = Math.max(0, Math.floor(l.y0 - 2)); y < Math.min(h, l.y1 + 2); y++) for (let x = Math.max(0, Math.floor(l.x0 - 2)); x < Math.min(w, l.x1 + 2); x++) mask[y * w + x] = 0;
  }

  const unit = Math.min(w, h);
  const filled = (b) => { let n = 0; for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) n += mask[y * w + x]; return n / ((b.x1 - b.x0) * (b.y1 - b.y0)); };
  const holds = (b, l) => { const [x, y] = [(l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2]; return x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1; };
  const gap = (b) => (near.length ? Math.min(...near.map((a) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1)))) : 0);
  const best = blobs(mask, w, h).filter((b) => b.n > unit * unit * 0.004).map((b) => trim(mask, w, b, 0.12))
    .map((b) => ({ ...b, w: b.x1 - b.x0, h: b.y1 - b.y0, fill: filled(b) }))
    .filter((b) => b.w > unit * 0.25 && b.h > unit * 0.25 && b.w / b.h < 2.4 && b.h / b.w < 2.6 && b.fill > 0.3
      // 値段や、紙の上の文字が何行も入っているものは、写真ではなく表やボタンのまとまり。
      && !near.some((a) => holds(b, a)) && onPaper.filter((l) => holds(b, l)).length < 2)
    .map((b) => ({ ...b, score: Math.sqrt(b.w * b.h) / unit - (gap(b) / unit) * 0.5 })).sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  const corners = [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]].every(([a, c]) => mask[Math.round(best.y0 + best.h * c) * w + Math.round(best.x0 + best.w * a)]);
  return { x: best.x0, y: best.y0, w: best.w, h: best.h, own: best.fill > 0.9 && corners, paper };
};

/**
 * 写真の中の、服のある範囲 [左, 上, 右, 下]。plain は「背景が無地か」。無地でなければ、写真ぜんぶを返す。
 * back は、余白を足すときに塗る色。
 */
export const findGarment = (px, w, h, { own, paper }) => {
  let back = paper;
  let plain = true;
  if (own) {
    // 写真のふち（左・右・上）の色を、背景の色とみなす。下は服が切れていることがある。
    const edge = [];
    for (let y = 1; y < h - 1; y++) edge.push((y * w + 1) * 4, (y * w + w - 2) * 4);
    for (let x = 1; x < w - 1; x++) edge.push((w + x) * 4);
    back = [0, 1, 2].map((c) => middle(edge.map((i) => px[i + c])));
    plain = edge.filter((i) => far(px, i, back) < 48).length / edge.length > 0.7;
  }
  const all = { box: [0, 0, w, h], back, plain };
  if (!plain) return all;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = far(px, i * 4, back) > (own ? 54 : 24) ? 1 : 0;
  const list = blobs(mask, w, h).sort((a, b) => b.n - a.n);
  const big = list.filter((b) => b.n > list[0].n * 0.08).map((b) => trim(mask, w, b, 0.03));
  if (!big.length) return all;
  const box = [Math.min(...big.map((b) => b.x0)), Math.min(...big.map((b) => b.y0)), Math.max(...big.map((b) => b.x1)), Math.max(...big.map((b) => b.y1))];
  return (box[2] - box[0]) * (box[3] - box[1]) > w * h * 0.06 ? { ...all, box } : all;
};

const canvasOf = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  return [canvas, ctx];
};
const pixelsOf = (img, [x, y, sw, sh], w, h) => {
  const [canvas, ctx] = canvasOf(w, h);
  ctx.drawImage(img, x, y, sw, sh, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
};

/**
 * 画面写真の中の、商品の写真の場所。page は readText の結果、near は値段や商品名の行。
 * 返り値の { x, y, w, h } は、もとの写真の画素で数える。page の座標に scale を掛けると、同じ数え方になる。無ければ null。
 */
export const findPhoto = async (src, page, near = []) => {
  const img = await loadImage(src);
  const k = VIEW / Math.min(img.naturalWidth, img.naturalHeight);
  const [w, h] = [Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)];
  const s = w / page.w;
  const move = (l) => ({ x0: l.x0 * s, x1: l.x1 * s, y0: l.y0 * s, y1: l.y1 * s });
  const rect = findRect(pixelsOf(img, [0, 0, img.naturalWidth, img.naturalHeight], w, h), w, h, page.lines.map(move), near.map(move));
  return rect && { ...rect, x: rect.x / k, y: rect.y / k, w: rect.w / k, h: rect.h / k, step: 1 / k, scale: img.naturalWidth / page.w };
};

/** 見つけた写真から、服のまわりに余白をつけた正方形を作る。返り値は data URL。 */
export const cropPhoto = async (src, { x, y, w, h, own, paper, step }) => {
  const img = await loadImage(src);
  // 背景ごとの写真は、ふちの線を写さないよう少し内側を取る。
  const inset = own ? step * 1.5 : 0;
  const R = { x: x + inset, y: y + inset, w: w - inset * 2, h: h - inset * 2 };
  const k = VIEW_IN / Math.max(R.w, R.h);
  const [vw, vh] = [Math.max(8, Math.round(R.w * k)), Math.max(8, Math.round(R.h * k))];
  const { box, back, plain } = findGarment(pixelsOf(img, [R.x, R.y, R.w, R.h], vw, vh), vw, vh, { own, paper });
  const G = { x: R.x + box[0] / k, y: R.y + box[1] / k, w: (box[2] - box[0]) / k, h: (box[3] - box[1]) / k };

  let side = Math.max(G.w, G.h) * (1 + MARGIN * 2);
  // 背景が無地でない写真に余白を足すと、帯に見える。はみ出しを少し切って、写真だけで正方形にする。
  if (!plain) side = Math.max(Math.min(R.w, R.h), Math.max(R.w, R.h) * 0.92);
  if (own) side = Math.min(side, Math.max(R.w, R.h));
  const place = (center, from, len) => (side <= len ? clamp(center - side / 2, from, from + len - side) : from + len / 2 - side / 2);
  const [X, Y] = [place(G.x + G.w / 2, R.x, R.w), place(G.y + G.h / 2, R.y, R.h)];

  const size = Math.min(SIZE, Math.round(side));
  const z = size / side;
  const [canvas, ctx] = canvasOf(size, size);
  ctx.fillStyle = `rgb(${back.join()})`;
  ctx.fillRect(0, 0, size, size);
  const [L, T] = [(R.x - X) * z, (R.y - Y) * z];
  const [x0, y0, x1, y1] = [Math.max(0, L), Math.max(0, T), Math.min(size, L + R.w * z), Math.min(size, T + R.h * z)];
  if (own) {
    // 足した余白は、写真のふちの色をのばして埋める。1 色で塗ると、継ぎ目が目立つ。
    const stretch = (from, across, to) => {
      if (to[2] < 1 || to[3] < 1) return;
      const [strip, s] = canvasOf(...(across ? [1, 24] : [24, 1]));
      s.drawImage(img, ...from, 0, 0, strip.width, strip.height);
      ctx.drawImage(strip, ...to);
    };
    const e = 0.02;
    if (L > 0) {
      stretch([R.x, Y + y0 / z, R.w * e, (y1 - y0) / z], true, [0, y0, L + 1, y1 - y0]);
      stretch([R.x + R.w * (1 - e), Y + y0 / z, R.w * e, (y1 - y0) / z], true, [x1 - 1, y0, size - x1 + 1, y1 - y0]);
    }
    if (T > 0) {
      stretch([X + x0 / z, R.y, (x1 - x0) / z, R.h * e], false, [x0, 0, x1 - x0, T + 1]);
      stretch([X + x0 / z, R.y + R.h * (1 - e), (x1 - x0) / z, R.h * e], false, [x0, y1 - 1, x1 - x0, size - y1 + 1]);
    }
  }
  // 写真の外（ページの文字など）は写さない。
  ctx.save();
  ctx.beginPath();
  ctx.rect(L, T, R.w * z, R.h * z);
  ctx.clip();
  ctx.drawImage(img, -X * z, -Y * z, img.naturalWidth * z, img.naturalHeight * z);
  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.8);
};
