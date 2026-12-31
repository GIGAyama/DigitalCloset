/**
 * 写真の文字を読む計算のうち、モデルの外側の部分。
 * 画素を縮める・文字のある所を四角で囲む・モデルの出力を文字に戻す、の 3 つ。
 */

/** 画像の一部（RGBA）を w×h に縮める。返り値は B,G,R の順の 0〜255。 */
export const resample = (px, sw, box, w, h) => {
  const [x0, y0, x1, y1] = box;
  const plan = (from, size, out, limit) => Array.from({ length: out }, (_, i) => {
    const step = size / out;
    const reach = Math.max(1, step);
    const mid = from + (i + 0.5) * step;
    const list = [];
    let sum = 0;
    for (let k = Math.floor(mid - reach); k <= Math.ceil(mid + reach); k++) {
      const weight = 1 - Math.abs(k + 0.5 - mid) / reach;
      if (weight <= 0) continue;
      list.push([Math.max(0, Math.min(limit - 1, k)), weight]);
      sum += weight;
    }
    return list.map(([k, v]) => [k, v / sum]);
  });
  const sh = px.length / 4 / sw;
  const cols = plan(x0, x1 - x0, w, sw);
  const rows = plan(y0, y1 - y0, h, sh);
  const top = rows[0][0][0];
  const bottom = rows[h - 1][rows[h - 1].length - 1][0];
  const mid = new Float32Array((bottom - top + 1) * w * 3);
  for (let y = top; y <= bottom; y++) for (let x = 0; x < w; x++) {
    const o = ((y - top) * w + x) * 3;
    for (const [k, v] of cols[x]) { const s = (y * sw + k) * 4; mid[o] += px[s + 2] * v; mid[o + 1] += px[s + 1] * v; mid[o + 2] += px[s] * v; }
  }
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (const [k, v] of rows[y]) {
    const s = (k - top) * w * 3;
    const o = y * w * 3;
    for (let i = 0; i < w * 3; i++) out[o + i] += mid[s + i] * v;
  }
  return out;
};

/** 「文字らしさ」の地図から、行ごとの四角を取り出す。scale は元の画像へ戻す倍率。 */
export const findBoxes = (map, w, h, scaleX, scaleY) => {
  const seen = new Uint8Array(w * h);
  const stack = [];
  const out = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || map[start] <= 0.3) continue;
    let x0 = w; let x1 = 0; let y0 = h; let y1 = 0; let sum = 0; let n = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      sum += map[i]; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[i - 1] && map[i - 1] > 0.3) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && !seen[i + 1] && map[i + 1] > 0.3) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - w] && map[i - w] > 0.3) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && !seen[i + w] && map[i + w] > 0.3) { seen[i + w] = 1; stack.push(i + w); }
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (n < 12 || bh < 4 || sum / n < 0.5) continue;
    // モデルは文字の芯だけを囲むので、ふちの分を広げる。
    const d = (bw * bh * 1.6) / (2 * (bw + bh));
    out.push([Math.max(0, (x0 - d) * scaleX), Math.max(0, (y0 - d) * scaleY), Math.min(w * scaleX, (x1 + d) * scaleX), Math.min(h * scaleY, (y1 + d) * scaleY)]);
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
};

/** 1 文字ずつの点数の表を、文字列にする。同じ文字の続きと「文字なし」（0 番）は飛ばす。 */
export const decodeText = (data, steps, classes, characters) => {
  let text = '';
  let sum = 0;
  let n = 0;
  let last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let top = -Infinity;
    for (let c = 0; c < classes; c++) { const v = data[t * classes + c]; if (v > top) { top = v; best = c; } }
    if (best && best !== last) { text += characters[best - 1] ?? ' '; sum += top; n++; }
    last = best;
  }
  return { text: text.trim(), sure: n ? sum / n : 0 };
};
