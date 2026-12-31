/**
 * 写真を見る AI を、画面とは別の場所（Worker）で動かす。
 * 1 枚に 0.3〜数秒かかるので、画面側で動かすとボタンも文字入力も止まってしまう。
 *
 * 写真はこの端末の外へ出ない。通信するのは、AI の部品を自分のサイトから読むときだけ。
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import L from './labels.json';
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

const load = async (url, onBytes) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('offline');
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
};

let session = null;
const start = (model) => {
  session ??= (async () => {
    let got = 0;
    let shown = -1;
    const onBytes = (n) => {
      got += n;
      const percent = Math.min(99, Math.floor((got / (model.bytes + WASM_BYTES)) * 100));
      if (percent !== shown) { shown = percent; postMessage({ progress: percent }); }
    };
    let parts;
    try {
      parts = await Promise.all([load(wasmUrl, onBytes), load(model.url, onBytes)]);
    } catch {
      throw new Error('offline');
    }
    // 圏外の控えのページなど、別のものが返ってきたときに「端末が古い」と誤って伝えない。
    if (parts[1].length !== model.bytes) throw new Error('offline');
    postMessage({ progress: 100 });
    ort.env.wasm.wasmBinary = parts[0];
    return ort.InferenceSession.create(parts[1], { executionProviders: ['wasm'] });
  })();
  // 失敗したものを覚えたままにすると、電波が戻っても直らない。
  session.catch(() => { session = null; });
  return session;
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

// 1 件ずつ順に処理する。同時に走らせても速くならず、メモリだけ増える。
let queue = Promise.resolve();
onmessage = ({ data: { id, model, pixels } }) => {
  queue = queue.then(async () => {
    try {
      const s = await start(model);
      postMessage({ id, result: await look(s, pixels) });
    } catch (err) {
      postMessage({ id, error: err?.message === 'offline' ? 'offline' : 'unsupported' });
    }
  });
};
