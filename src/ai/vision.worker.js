/**
 * 写真を見る AI と、写真の文字を読む AI を、画面とは別の場所（Worker）で動かす。
 * 1 枚に 0.3〜数秒かかるので、画面側で動かすとボタンも文字入力も止まってしまう。
 *
 * 写真はこの端末の外へ出ない。通信するのは、AI の部品を自分のサイトから読むときだけ。
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import L from './labels.json';
import CHARACTERS from './characters.json';
import { decodeText, findBoxes, resample } from './text.js';
import { colorShares, rankColors } from './color.js';

const SIZE = 224;
const WASM_BYTES = 14_848_852;   // 進みぐあいの表示にだけ使う目安
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];

ort.env.wasm.numThreads = 1;     // 複数にするには特別な応答ヘッダーが要り、GitHub Pages では付けられない

const unpack = ({ scale, data }) => {
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return Float32Array.from(new Int8Array(raw.buffer), (v) => v * scale);
};
const vectors = { type: unpack(L.typeVectors), pattern: unpack(L.patternVectors), material: unpack(L.materialVectors), color: unpack(L.colorVectors) };

const score = (vec, matrix, names, bias) => {
  const z = names.map((_, i) => {
    let s = 0;
    for (let k = 0; k < L.dim; k++) s += matrix[i * L.dim + k] * vec[k];
    return 100 * s + (bias ? bias[i] : 0);
  });
  const max = Math.max(...z);
  const e = z.map((v) => Math.exp(v - max));
  const sum = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(names.map((n, i) => [n, e[i] / sum]));
};

// 電波が切れても、読みこみは失敗せずに待ち続ける。これだけの間 1 バイトも届かなければ、あきらめる。
const STALL_MS = 30_000;
const load = async (url, onBytes) => {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), STALL_MS);
  const chunks = [];
  let size = 0;
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error('offline');
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(), STALL_MS);
      chunks.push(value);
      size += value.length;
      onBytes(value.length);
    }
  } finally { clearTimeout(timer); }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
};

// 読みこみの進みぐあい。いくつかを同時に読むので、合計で数える。
let got = 0;
let total = 0;
let shown = 0;
const STEP = 1024 * 1024;
const fetchPart = async (url, bytes) => {
  total += bytes;
  return load(url, (n) => {
    got += n;
    if (got - shown >= STEP) { shown = got; postMessage({ got: Math.min(got, total - 1), total }); }
  });
};
/** 読みこみが済んだことを 1 度だけ伝える。画面は、いましている仕事の文に戻る。 */
const settle = () => { if (!total) return; got = 0; total = 0; shown = 0; postMessage({ got: 1, total: 1 }); };

let runtime = null;
const sessions = {};
const open = (name, model) => {
  sessions[name] ??= (async () => {
    let part;
    try {
      runtime ??= fetchPart(wasmUrl, WASM_BYTES).then((b) => { ort.env.wasm.wasmBinary = b; });
      [, part] = await Promise.all([runtime, fetchPart(model.url, model.bytes)]);
    } catch {
      runtime = null;
      throw new Error('offline');
    }
    // 圏外の控えのページなど、別のものが返ってきたときに「端末が古い」と誤って伝えない。
    if (part.length !== model.bytes) throw new Error('offline');
    return ort.InferenceSession.create(part, { executionProviders: ['wasm'] });
  })();
  // 失敗したものを覚えたままにすると、電波が戻っても直らない。
  sessions[name].catch(() => { sessions[name] = null; });
  return sessions[name];
};

const shrink = (px, by) => {
  const w = Math.floor(SIZE / by);
  const out = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) s += px[((y * by + j) * SIZE + x * by + i) * 4 + c];
    out[(y * w + x) * 4 + c] = s / (by * by);
  }
  return { px: out, w };
};

const look = async (s, px) => {
  const n = SIZE * SIZE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const { embedding } = await s.run({ pixels: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const vec = embedding.data;
  const small = shrink(px, 3);
  return {
    vec: Int8Array.from(vec, (v) => Math.max(-127, Math.min(127, Math.round(v * 250)))),
    types: score(vec, vectors.type, L.types, L.typeBias),
    patterns: score(vec, vectors.pattern, L.patterns),
    materials: score(vec, vectors.material, L.materials),
    colors: rankColors(colorShares(small.px, small.w, small.w), score(vec, vectors.color, L.colors)).slice(0, 3),
  };
};

const FIND_SIDE = 1280;
const LINE = 48;
const MAX_LINES = 80;

/** 写真の文字を、行ごとに読む。 */
const read = async (find, reader, { px, w, h }) => {
  const k = Math.min(1, FIND_SIDE / Math.max(w, h));
  const fw = Math.max(32, Math.round((w * k) / 32) * 32);
  const fh = Math.max(32, Math.round((h * k) / 32) * 32);
  const small = resample(px, w, [0, 0, w, h], fw, fh);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const input = new Float32Array(3 * fw * fh);
  for (let i = 0; i < fw * fh; i++) for (let c = 0; c < 3; c++) input[c * fw * fh + i] = (small[i * 3 + c] / 255 - mean[c]) / std[c];
  const map = (await find.run({ [find.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, fh, fw]) }))[find.outputNames[0]].data;

  const lines = [];
  for (const box of findBoxes(map, fw, fh, w / fw, h / fh).slice(0, MAX_LINES)) {
    const lw = Math.max(16, Math.min(2400, Math.round(((box[2] - box[0]) * LINE) / (box[3] - box[1]))));
    const bgr = resample(px, w, box, lw, LINE);
    const full = Math.max(320, lw);
    const x = new Float32Array(3 * LINE * full);
    for (let y = 0; y < LINE; y++) for (let i = 0; i < lw; i++) for (let c = 0; c < 3; c++) x[(c * LINE + y) * full + i] = bgr[(y * lw + i) * 3 + c] / 127.5 - 1;
    const out = (await reader.run({ [reader.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, LINE, full]) }))[reader.outputNames[0]];
    const line = decodeText(out.data, out.dims[1], out.dims[2], CHARACTERS);
    if (line.text) lines.push({ ...line, x0: box[0], y0: box[1], x1: box[2], y1: box[3] });
  }
  return lines;
};

// 1 件ずつ順に処理する。同時に走らせても速くならず、メモリだけ増える。
let queue = Promise.resolve();
onmessage = ({ data: { id, kind, models, pixels, w, h } }) => {
  queue = queue.then(async () => {
    try {
      if (kind === 'read') {
        // 見た目の AI もこのあと必ず使う。まとめて読んで、進みぐあいを 1 回で済ませる。
        const parts = await Promise.all([open('textFind', models.textFind), open('textRead', models.textRead), open('vision', models.vision)]);
        settle();
        postMessage({ id, result: await read(parts[0], parts[1], { px: pixels, w, h }) });
      } else {
        const s = await open('vision', models.vision);
        settle();
        postMessage({ id, result: await look(s, pixels) });
      }
    } catch (err) {
      postMessage({ id, error: err?.message === 'offline' ? 'offline' : 'unsupported' });
    }
  });
};
