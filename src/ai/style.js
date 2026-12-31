/**
 * 手持ちの服からコーデを組み立てる。
 *
 * 決まりごと（色の相性・季節・きちんとした度合い・柄の数）で点をつけ、
 * 点の高いものを選ぶ。理由の文は、実際に点になったことだけから書く。
 * 端末の中の計算だけなので、何回使っても無料で、待ち時間もない。
 */
import { TYPES, PATTERNS, SEASONS, slotInText, typeInText } from './catalog.js';
import { NEUTRALS, canonicalColor } from './color.js';

export const seasonOf = (date = new Date()) => ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'][date.getMonth()];

/** 服 1 着を、組み合わせを考えるための形にする。利用者の書いたことを AI の見立てより優先する。 */
export const profile = (item, look = null) => {
  const seen = look ? Object.entries(look.types).sort((a, b) => b[1] - a[1])[0][0] : null;
  const named = typeInText(item.name) || typeInText(item.category);
  const slot = slotInText(item.category) || TYPES[named]?.slot || TYPES[seen]?.slot || 'acc';
  const type = [named, seen].find((t) => TYPES[t]?.slot === slot) || null;
  const pattern = Object.keys(PATTERNS).find((k) => PATTERNS[k] && (item.name || '').includes(PATTERNS[k]))
    || (look && Object.entries(look.patterns).find(([, p]) => p > 0.6)?.[0]) || 'solid';
  return {
    id: item.id, name: item.name || '名称未設定', slot, type, pattern,
    color: canonicalColor(item.color) || canonicalColor(item.name) || look?.colors[0].name || null,
    seasons: item.seasons?.length ? item.seasons : (TYPES[type]?.seasons || SEASONS),
    formal: TYPES[type]?.formal ?? { dress: 2, outer: 1.6, shoes: 1.3 }[slot] ?? 1.4,
    vec: look?.vec || null,
  };
};

// --- 色の相性 ---------------------------------------------------------------
const PAIRS = [
  ['ブルー', 'ブラウン'], ['ブルー', 'イエロー'], ['水色', 'ブラウン'], ['水色', 'ブルー'], ['水色', 'ピンク'], ['グリーン', 'ブラウン'],
  ['カーキ', 'ブラウン'], ['カーキ', 'オレンジ'], ['カーキ', 'ブルー'], ['ワインレッド', 'ブラウン'], ['ワインレッド', 'カーキ'],
  ['ワインレッド', 'ブルー'], ['ピンク', 'ブルー'], ['レッド', 'ブルー'], ['オレンジ', 'ブルー'], ['イエロー', 'カーキ'], ['パープル', '水色'], ['ピンク', 'ブラウン'],
].map((p) => p.join());
const isNeutral = (c) => NEUTRALS.includes(c);
const isPair = (a, b) => PAIRS.includes(`${a},${b}`) || PAIRS.includes(`${b},${a}`);

export const colorFit = (a, b) => {
  if (!a || !b) return 0.6;
  if (a === b) return isNeutral(a) ? 0.75 : 0.5;
  if ([a, b].includes('ブラック') && [a, b].includes('ネイビー')) return 0.55;
  if (isNeutral(a) && isNeutral(b)) return 0.95;
  if (isNeutral(a) || isNeutral(b)) return [a, b].includes('ホワイト') ? 1.05 : 0.95;
  return isPair(a, b) ? 0.9 : 0.2;
};

/** その色に合う色の名前。相談の答えと、登録したときのひとことに使う。 */
export const matchingColors = (color) => {
  const list = [...NEUTRALS, ...PAIRS.map((p) => p.split(',')).filter((p) => p.includes(color)).map((p) => p.find((c) => c !== color))];
  return [...new Set(list)].filter((c) => c !== color).sort((a, b) => colorFit(color, b) - colorFit(color, a));
};

// --- 要望の読み取り ---------------------------------------------------------
const FORMAL = /仕事|通勤|会議|オフィス|式|面接|参観|懇談|面談|発表|きちん|きれいめ|フォーマル|会食|結婚/;
const CASUAL = /休日|公園|遠足|散歩|カジュアル|楽な|ラフ|買い物|キャンプ|運動|旅行|動きやす/;
const DATE = /デート|食事|ディナー|女子会|おしゃれ/;

/** 要望の文から、分かることだけを取り出す。分からないことは勝手に決めない。 */
export const readRequest = (text = '', today = new Date()) => {
  const t = String(text);
  const cold = /寒|冷え|雪|防寒/.test(t);
  const hot = /暑|蒸し|猛暑/.test(t);
  const season = SEASONS.find((s) => t.includes(s)) || (hot ? '夏' : null) || (cold && seasonOf(today) === '夏' ? '秋' : null) || seasonOf(today);
  const occasion = FORMAL.test(t) ? 'formal' : CASUAL.test(t) ? 'casual' : DATE.test(t) ? 'date' : null;
  const avoid = [];
  const want = [];
  // 「黒以外で」「スカートなしで」のように、打ち消す言葉が後ろに付くものを分ける。
  for (const part of t.split(/[、。,.\s]|で/)) {
    const hit = [canonicalColor(part), typeInText(part)].filter(Boolean);
    (/以外|なし|抜き|避け|使わな|いや|嫌/.test(part) ? avoid : want).push(...hit);
  }
  return { season, cold, hot, rain: /雨|台風/.test(t), occasion, want, avoid, formal: { formal: 2.4, date: 1.9, casual: 0.9 }[occasion] ?? null };
};

// --- 組み合わせ -------------------------------------------------------------
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pairsOf = (a) => a.flatMap((x, i) => a.slice(i + 1).map((y) => [x, y]));

const single = (p, req) => {
  let s = p.seasons.includes(req.season) ? 0.5 : -0.8;
  if (req.formal !== null) s -= Math.abs(p.formal - req.formal) * 0.8;
  if (req.want.includes(p.color) || req.want.includes(p.type)) s += 0.9;
  if (req.avoid.includes(p.color) || req.avoid.includes(p.type)) s -= 5;
  if (req.rain && ['leathershoes', 'heels', 'sandals', 'leatherjacket'].includes(p.type)) s -= 0.8;
  return s;
};

export const scoreOutfit = (parts, req, liked = new Set()) => {
  const main = parts.filter((p) => !['bag', 'acc'].includes(p.slot));
  const colors = mean(pairsOf(main).map(([a, b]) => colorFit(a.color, b.color)));
  const formals = main.map((p) => p.formal);
  const gap = formals.length ? Math.max(...formals) - Math.min(...formals) : 0;
  const patterned = main.filter((p) => p.pattern !== 'solid' && p.pattern !== 'print').length;
  const loud = new Set(main.map((p) => p.color).filter((c) => c && !isNeutral(c))).size;
  // 平均に混ぜるだけだと、冬のTシャツがほかの服の点に隠れてしまう。1 着ごとに引く。
  const off = main.filter((p) => !p.seasons.includes(req.season)).length;
  const asked = req.want.filter((w) => parts.some((p) => p.color === w || p.type === w)).length;
  const love = pairsOf(parts).filter(([a, b]) => liked.has([a.id, b.id].sort().join())).length;
  return colors * 2 + mean(parts.map((p) => single(p, req))) * 1.6
    - Math.max(0, gap - 1.1) * 0.5 - Math.max(0, patterned - 1) * 0.7 - Math.max(0, loud - 2) * 0.5 + Math.min(love, 2) * 0.25 + asked * 0.8 - off * 0.7;
};

/** ★4 以上のコーデで、いっしょに使われている 2 着の組。 */
export const likedPairs = (coords = []) => new Set(coords.filter((c) => c.rating >= 4)
  .flatMap((c) => pairsOf(c.itemIds).map((p) => p.sort().join())));

const core = (parts) => parts.filter((p) => ['tops', 'bottoms', 'dress', 'outer'].includes(p.slot)).map((p) => p.id).sort().join();

/** 点の高い順に、互いに違うコーデを返す。base を渡すと、必ずその服を含める。 */
export const buildOutfits = (closet, { base = null, req = readRequest(), liked, count = 3, skip = () => false } = {}) => {
  const pick = (slot, n) => (base?.slot === slot ? [base] : closet.filter((p) => p.slot === slot && p.id !== base?.id)
    .map((p) => ({ p, s: single(p, req) + (base ? colorFit(p.color, base.color) : 0) }))
    .filter((x) => x.s > -3).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.p));
  const optional = (slot, n) => { const list = pick(slot, n); return base?.slot === slot ? list : [null, ...list]; };

  const bodies = [];
  if (base?.slot !== 'dress') {
    const tops = pick('tops', 10);
    const bottoms = pick('bottoms', 10);
    if (tops.length && bottoms.length) for (const t of tops) for (const b of bottoms) bodies.push([t, b]);
    // どちらかが無いクローゼットでも、いまある分で組む。
    else for (const p of [...tops, ...bottoms]) bodies.push([p]);
  }
  if (!['tops', 'bottoms'].includes(base?.slot)) for (const d of pick('dress', 6)) bodies.push([d]);
  if (!bodies.length) bodies.push([]);

  const outers = optional('outer', 5);
  const shoes = optional('shoes', 4);
  const outerBonus = req.cold || req.season === '冬' ? 0.8 : req.hot || req.season === '夏' ? -0.8 : 0.15;
  const extra = base && ['bag', 'hat', 'acc'].includes(base.slot) ? [base] : [];
  const all = [];
  for (const body of bodies) for (const o of outers) for (const s of shoes) {
    const parts = [...body, o, s, ...extra].filter(Boolean);
    if (parts.length < 2 || skip(parts)) continue;
    all.push({ parts, score: scoreOutfit(parts, req, liked) + (o ? outerBonus : 0) + (s ? 0.25 : 0) });
  }
  all.sort((a, b) => b.score - a.score);

  const out = [];
  const used = new Map();
  while (out.length < count && all.length) {
    // 同じ服ばかりが並ばないよう、もう使った服は少しずつ点を下げて選び直す。
    let bi = 0;
    let bs = -Infinity;
    for (let i = 0; i < all.length; i++) {
      const s = all[i].score - all[i].parts.reduce((n, p) => n + (p.id === base?.id ? 0 : (used.get(p.id) || 0) * 0.35), 0);
      if (s > bs) { bs = s; bi = i; }
    }
    const best = all[bi];
    out.push(best);
    for (const p of best.parts) used.set(p.id, (used.get(p.id) || 0) + 1);
    const key = core(best.parts);
    for (let i = all.length - 1; i >= 0; i--) if (core(all[i].parts) === key) all.splice(i, 1);
  }
  return out;
};

const q = (p) => `「${p.name}」`;

/** コーデの理由。点になったことだけを、2〜3 文で書く。 */
export const explain = (parts, req, liked = new Set()) => {
  const main = parts.filter((p) => ['tops', 'bottoms', 'dress', 'outer', 'shoes'].includes(p.slot) && p.color);
  const out = [];
  const bright = main.filter((p) => p.slot !== 'shoes' && !isNeutral(p.color));
  const colors = [...new Set(main.map((p) => p.color))];
  const [a, b] = [...pairsOf(main)].sort((x, y) => colorFit(y[0].color, y[1].color) - colorFit(x[0].color, x[1].color))[0] || [];
  if (main.length >= 2 && colors.length === 1) out.push(`${colors[0]}でそろえた、すっきりした組み合わせです。`);
  else if (main.length >= 2 && !bright.length) out.push(`${[...new Set(main.filter((p) => p.slot !== 'shoes' || isNeutral(p.color)).map((p) => p.color))].join('・')}の落ち着いた色でまとめています。`);
  else if (new Set(bright.map((p) => p.color)).size === 1 && colors.length > 1) out.push(`${q(bright[0])}の${bright[0].color}を主役にして、ほかは${colors.filter((c) => c !== bright[0].color).join('・')}でおさえています。`);
  else if (a && colorFit(a.color, b.color) >= 0.9) out.push(`${q(a)}の${a.color}と${q(b)}の${b.color}は、相性のよい色どうしです。`);

  const shoe = main.find((p) => p.slot === 'shoes' && !isNeutral(p.color));
  if (shoe && !bright.length) out.push(`足元の${q(shoe)}が、ほどよい差し色になります。`);

  const pat = parts.filter((p) => p.pattern !== 'solid' && p.pattern !== 'print');
  if (pat.length === 1) out.push(`${PATTERNS[pat[0].pattern]}は1着だけにして、うるさく見えないようにしました。`);

  const outer = parts.find((p) => p.slot === 'outer');
  const occasion = { formal: 'きちんとした場', date: 'お出かけ', casual: '気軽に過ごす日' }[req.occasion];
  if (occasion && parts.every((p) => Math.abs(p.formal - req.formal) < 1.3)) out.push(`${occasion}に合う服を選んでいます。`);
  if (outer && (req.cold || req.season === '冬')) out.push(`寒さには${q(outer)}で備えられます。`);
  else if (outer && req.season !== '夏') out.push(`${q(outer)}は、気温に合わせて脱ぎ着できます。`);
  else if (parts.every((p) => p.seasons.includes(req.season))) out.push(`どれも${req.season}に着られる服です。`);
  if (pairsOf(parts).some(([x, y]) => liked.has([x.id, y.id].sort().join()))) out.push('高く評価したコーデの組み合わせも生かしました。');

  const off = parts.filter((p) => !p.seasons.includes(req.season));
  if (off.length) out.push(`${off.map(q).join('と')}は${req.season}向きの服ではないので、気温を見て決めてください。`);
  return [...out.slice(0, off.length ? 2 : 3), ...(off.length ? out.slice(-1) : [])].filter((s, i, a) => a.indexOf(s) === i).join('') || '手持ちの服の中で、色と季節がいちばん合う組み合わせです。';
};
