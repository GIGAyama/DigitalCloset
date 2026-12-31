/**
 * 服の色を決める。
 *
 * 写真の画素を数えるだけだと、床や壁の色を服の色と取りちがえる。
 * AI の判断だけだと、紺と黒のような近い色が入れかわる。両方を掛け合わせる。
 */

// 1 つの色名に見本を複数置く。明るい青と濃い青は、どちらも「ブルー」と呼ぶため。
const SAMPLES = {
  ホワイト: ['f6f6f4', 'e4e4e2'], ブラック: ['131315', '29292c'], グレー: ['8a8b8d', 'b4b5b7', '5c5d61'],
  ネイビー: ['1e2943', '2c3654'], ブルー: ['2c60b8', '4a6d9c', '3b7fc4'], 水色: ['a8cae4', '8fb4d6'],
  ブラウン: ['68442f', '8c5d3c'], ベージュ: ['d9c8a8', 'c4ad8b'], レッド: ['c4262c', 'a81f2b'], ワインレッド: ['6b1d2d'],
  ピンク: ['ebaaba', 'd9587f'], オレンジ: ['e27a2c'], イエロー: ['ecca3c', 'e3d27a'], グリーン: ['2e7a49', '86b884', '1f4f3a'],
  カーキ: ['6b6b45', '8a855c'], パープル: ['6b4892', 'b09ac8'],
};

const ALIASES = {
  ホワイト: /白|ホワイト|アイボリー|生成|white|ivory/i, ブラック: /黒|ブラック|black/i, グレー: /グレー|灰|チャコール|gr[ae]y/i,
  ネイビー: /ネイビー|紺|navy/i, 水色: /水色|サックス(?:ブルー)?|ライトブルー|空色|light ?blue/i, ブルー: /ブルー|青|blue/i,
  ワインレッド: /ワイン(?:レッド)?|ボルドー|バーガンディ|えんじ|wine|burgundy/i, ピンク: /ピンク|桃|pink/i, オレンジ: /オレンジ|橙|orange/i,
  レッド: /レッド|赤|red/i, カーキ: /カーキ|オリーブ|khaki|olive/i, ベージュ: /ベージュ|キャメル|beige|camel/i,
  ブラウン: /ブラウン|茶|brown/i, イエロー: /イエロー|黄|マスタード|yellow/i, グリーン: /グリーン|緑|green/i, パープル: /パープル|紫|ラベンダー|purple/i,
};

// 利用者の候補に無い色は、近い呼び名へ寄せる。
const NEAR = { 水色: ['ブルー'], ネイビー: ['ブルー', 'ブラック'], ワインレッド: ['レッド'], ピンク: ['レッド'], カーキ: ['グリーン', 'ブラウン'], ベージュ: ['ブラウン'], オレンジ: ['ブラウン'] };

export const NEUTRALS = ['ホワイト', 'ブラック', 'グレー', 'ネイビー', 'ベージュ'];

const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
export const toLab = (r, g, b) => {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
// 明るさの差は半分に見る。影の中の赤を、茶色と呼ばないため。
const dist = (p, q) => Math.hypot((p[0] - q[0]) * 0.55, p[1] - q[1], p[2] - q[2]);

const hex = (h) => toLab(...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));
const PALETTE = Object.entries(SAMPLES).flatMap(([name, list]) => list.map((h) => ({ name, lab: hex(h) })));

/** 利用者の書いた色名を、こちらの色名へ読みかえる。分からなければ null。 */
export const canonicalColor = (name) => Object.keys(ALIASES).find((k) => ALIASES[k].test(name || '')) || null;
/** 色の名前を見せる丸の色（'#1e2943'）。どの色か分からない名前なら null。 */
export const swatch = (name) => { const hit = SAMPLES[canonicalColor(name)]; return hit ? `#${hit[0]}` : null; };

/** 1 つの言葉を、色と残りに分ける。「黒パンツ」→ ['ブラック', 'パンツ']。色が無ければ [null, もとの言葉]。 */
export const splitColor = (word) => { const k = canonicalColor(word); return k ? [k, word.replace(ALIASES[k], '')] : [null, word]; };

// 色の字は入っていても、色のことではない言葉。「お茶会のコーデ」に、茶色の服をすすめないように。
const NOT_TONE = /お茶|[紅緑抹麦]茶|茶(?=会|道|話|わん|碗|菓子)|赤(?=ちゃん|ん坊|十字|字)|青(?=空|年|少年|春)|黒板|目黒|面白|告白|白(?=衣|紙|髪|熊)|紫外線|生成 ?AI|黄(?=砂|身)|桃の節句|緑の日/gi;
/** 質問や要望の文の中の色。1 つも無ければ null。 */
export const colorInText = (text) => canonicalColor(String(text || '').replace(NOT_TONE, ' '));
/** 文章の中の色を、ぜんぶ。「ワインレッド」を「レッド」とも読まないよう、見つけた言葉は消しながら探す。 */
export const colorsInText = (text) => {
  let rest = String(text || '').replace(NOT_TONE, ' ');
  return Object.keys(ALIASES).filter((k) => { const hit = ALIASES[k].test(rest); if (hit) rest = rest.replace(ALIASES[k], ' '); return hit; });
};

/** 利用者の候補の中から、その色を表すものを選ぶ。 */
export const pickUserColor = (color, options) => {
  if (!options?.length) return color;
  for (const c of [color, ...(NEAR[color] || [])]) {
    const hit = options.find((o) => canonicalColor(o) === c);
    if (hit) return hit;
  }
  return options.includes('その他') ? 'その他' : color;
};

/** 画素を色名ごとに数える。写真のふちに多い色は背景とみなして軽くする。 */
export const colorShares = (rgba, w, h) => {
  const labs = new Array(w * h);
  for (let i = 0; i < w * h; i++) labs[i] = toLab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);

  // 暗い部屋で撮った白い服が「グレー」にならないよう、写真のいちばん明るい所を
  // 白に近づける。もとから暗いだけの写真を白飛びさせないよう、上げ幅は抑える。
  const bright = labs.map((p) => p[0]).sort((a, b) => a - b)[Math.floor(w * h * 0.97)];
  const gain = Math.min(1.3, Math.max(1, 95 / Math.max(1, bright)));
  for (const p of labs) p[0] = Math.min(100, p[0] * gain);

  const edge = [];
  const band = Math.max(2, Math.round(w * 0.05));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < band || y < band || x >= w - band || y >= h - band) edge.push(labs[y * w + x]);
  }
  const near = (p) => {
    let n = 0;
    for (let i = 0; i < edge.length; i += 5) if (dist(p, edge[i]) < 9) n++;
    return n / Math.ceil(edge.length / 5);
  };

  const shares = {};
  let total = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const p = labs[y * w + x];
    const dx = (x / w - 0.5) / 0.28;
    const dy = (y / h - 0.5) / 0.34;
    const weight = Math.exp(-(dx * dx + dy * dy) / 2) * (1 - 0.8 * Math.min(1, near(p) * 3));
    let best = PALETTE[0];
    let bd = Infinity;
    for (const c of PALETTE) { const d = dist(p, c.lab); if (d < bd) { bd = d; best = c; } }
    shares[best.name] = (shares[best.name] || 0) + weight;
    total += weight;
  }
  for (const k of Object.keys(shares)) shares[k] /= total;
  return shares;
};

/** 画素の割合と AI の見立てを合わせて、色を多い順に返す。 */
export const rankColors = (shares, guess) => Object.keys(SAMPLES)
  .map((name) => ({ name, score: (guess[name] || 0) ** 0.7 * ((shares[name] || 0) + 0.08) }))
  .sort((a, b) => b.score - a.score);
