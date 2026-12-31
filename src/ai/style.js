/**
 * 手持ちの服からコーデを組み立てる。
 *
 * 決まりごと（色の相性・季節・きちんとした度合い・柄の数）で点をつけ、
 * 点の高いものを選ぶ。理由の文は、実際に点になったことだけから書く。
 * 端末の中の計算だけなので、何回使っても無料で、待ち時間もない。
 */
import { countBy, daysUnworn, isAtHand, seasonNow } from '../lib/items.js';
import { daysBetween, ymd } from '../lib/date.js';
import { SLOTS, TYPES, PATTERNS, SEASONS, groupInText, isType, slotInText, typeHits, typeInText, typesInText } from './catalog.js';
import { NEUTRALS, canonicalColor, colorInText, colorsInText } from './color.js';

// 名前に書いてある、きちんとした服・動きやすい服のことば。種類だけでは分からない差を足す。
const CEREMONY = /フォーマル|礼服|喪服|式典|セレモニー/;
const STIFF = /スーツ|ビジネス|ワイシャツ|ドレスシャツ/;
const SPORTY = /ジャージ|速乾|スポーツ|ランニング|トレーニング|体操|体育館|上履き|内履き|部屋着|パジャマ|作業/;

/** 服 1 着を、組み合わせを考えるための形にする。利用者の書いたことを AI の見立てより優先する。 */
export const profile = (item, look = null) => {
  const seen = look ? Object.entries(look.types).sort((a, b) => b[1] - a[1])[0][0] : null;
  const named = typeInText(item.name) || typeInText(item.category);
  const slot = slotInText(item.category) || TYPES[named]?.slot || TYPES[seen]?.slot || 'acc';
  const type = [named, seen].find((t) => TYPES[t]?.slot === slot) || null;
  const pattern = Object.keys(PATTERNS).find((k) => PATTERNS[k] && (item.name || '').includes(PATTERNS[k]))
    || (look && Object.entries(look.patterns).find(([, p]) => p > 0.6)?.[0]) || 'solid';
  const formal = TYPES[type]?.formal ?? { dress: 2, outer: 1.6, shoes: 1.3 }[slot] ?? 1.4;
  return {
    id: item.id, name: item.name || '名称未設定', slot, type, pattern,
    color: canonicalColor(item.color) || canonicalColor(item.name) || look?.colors[0].name || null,
    seasons: item.seasons?.length ? item.seasons : (TYPES[type]?.seasons || SEASONS),
    formal: STIFF.test(item.name) || CEREMONY.test(item.name) ? Math.max(formal, 2.8) : SPORTY.test(item.name) ? Math.min(formal, 0.4) : formal,
    ceremony: CEREMONY.test(item.name),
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
// 場面。上から順に見る。[名前, ことば, ほしい「きちんとした度合い」, 説明に使うことば]
const OCCASIONS = [
  ['ceremony', /卒業|入学式|入園|卒園|始業式|終業式|修了式|離任式|着任式|成人式|結婚式|披露宴|表彰|式典|葬|通夜|告別|法事|法要|四十九日|一周忌|七五三|フォーマル|礼服|喪服/, 3, '式典'],
  ['active', /体育|運動|水泳|プール|校外学習|遠足|修学旅行|社会科見学|宿泊学習|林間|臨海|野外|持久走|マラソン|球技|避難訓練|図工|書写|習字|掃除|大掃除|畑|キャンプ|スポーツ|登山|ハイキング|バーベキュー|引っ越し|動きやす|動く|汚れ(?:る|ても|そう)/, 0.5, '動く日'],
  ['formal', /仕事|通勤|出勤|会議|オフィス|授業|保護者会|説明会|PTA|総会|研究会|音楽会|学芸会|文化祭|合唱|家庭訪問|出張|研修|式|面接|参観|懇談|面談|発表|顔合わせ|きちん|きれいめ|会食/i, 2.4, 'きちんとした場'],
  ['casual', /休日|休みの日|公園|散歩|カジュアル|楽な|ラフ|買い物|旅行|普段|帰省/, 0.9, '気軽に過ごす日'],
  ['date', /デート|お出かけ|おでかけ|出かけ|外出|食事|ディナー|カフェ|お茶会|女子会|飲み会|忘年会|新年会|歓迎会|送別会|歓送迎会|懇親会|親睦会|打ち上げ|同窓会|パーティー|初詣|美術館|(?:映画|ランチ|ライブ|コンサート)(?=に|へ|で|会|館|デート|の日)|おしゃれ/, 1.9, 'お出かけ'],
];
// お葬式など。明るい色と、黒くない靴をすすめない。
const MOURNING = /葬|通夜|告別|法事|法要|四十九日|一周忌|喪服/;

/** 「暖かい日」「涼しくなってきた」。気温が書いてなくても、だいたいの暖かさは分かる。[ことば, 見せる言葉, 気温の目安] */
const MILD = [[/(?:暖か|温か|あたたか)(?:い日|くな)|ぽかぽか|過ごしやす/, '暖かい日', 19], [/涼し(?:い日|くな)|肌寒/, '涼しい日', 15]];
/** 文の中の気温。「最高 28 度、最低 15 度」のように 2 つあるときは、昼に合わせて高いほうにする。 */
const degrees = (t) => {
  // 「1度も着ていない」「1度だけ着た」は、気温ではない。
  const all = [...t.matchAll(/(マイナス|氷点下|-)?\s*(\d{1,2})(?:\.\d)?\s*(?:度(?!目|も[着履使な]|だけ|と[着履])|℃|°)/g)].map((m) => Number(m[2]) * (m[1] ? -1 : 1)).filter((n) => n <= 45);
  return all.length ? Math.max(...all) : null;
};

// 打ち消す言葉。「スカートじゃない」「黒以外」「革靴は避けたい」「ニットは着たくない」「赤はやめて」
const NOT = /(?:じゃ|では)な[いく]て?|以外|なし|無し|抜き|避け(?:て|たい|る)?|使わ(?:な[いく]|ず)[でて]?|(?:着|履き|はき|使い)たくな[いく]て?|(?:着|履か|はか|入れ)な[いく][でて]?|(?:着られ|着れ|履け|はけ)な[いく]て?|(?:いら|要ら)な[いく]て?|やめ(?:て|たい|とく)?|だめ|ダメ|(?:^|[^A-Za-z])NG(?![A-Za-z])|禁止|無理|苦手|いや|嫌/;
/**
 * 文に出てくる服を、すぐ前にある色といっしょに、出てきた順に。
 * 「黒いシャツに白いパンツ」→ [{ type: 'shirt', slot: 'tops', color: 'ブラック' }, { type: 'pants', slot: 'bottoms', color: 'ホワイト' }]
 */
export const thingsIn = (text) => {
  const hits = typeHits(text);
  if (!hits.length) { const slot = groupInText(text); return slot ? [{ type: null, slot, color: colorInText(text) }] : []; }
  return hits.map(({ key, at }, n) => {
    const before = text.slice(n ? hits[n - 1].end : 0, at).split(/[、。,.!?！？\s]/).pop();
    return { type: key, slot: TYPES[key].slot, color: colorsInText(before).pop() || (hits.length === 1 ? colorInText(text) : null) };
  });
};

/**
 * 入れたいもの（want）と避けたいもの（avoid）を分ける。どちらも、色・種類・着る場所の名前の並び。
 * plain は、避けたいものを取りのぞいた文。「スカートじゃないコーデ」の主役に、スカートを選ばないために使う。
 * things は、色と種類がそろって書いてある服。「黒いスカートに青いシャツ」で、青いスカートを選ばないために使う。
 */
const readWishes = (t) => {
  const want = [];
  const avoid = [];
  const plain = [];
  for (const part of t.split(/[、。,!?\s]/)) {
    let s = part;
    for (let m = s.match(NOT); m; m = s.match(NOT)) {
      // 打ち消されるのは、すぐ前の言葉だけ。「白いシャツに黒以外のパンツ」で、シャツまで避けない。
      const cut = Math.max(...['に', 'で', 'を', 'が'].map((c) => s.lastIndexOf(c, Math.max(0, m.index - 2)))) + 1;
      const target = s.slice(Math.max(cut, m.index - 14), m.index);
      const types = typesInText(target);
      const group = groupInText(target);
      const found = types.length ? types : group ? [group] : colorsInText(target);
      avoid.push(...found);
      plain.push(found.length ? s.slice(0, cut) : s.slice(0, m.index + m[0].length));
      s = s.slice(m.index + m[0].length);
    }
    plain.push(`${s} `);
  }
  want.push(...colorsInText(plain.join('')), ...typesInText(plain.join('')));
  const rest = plain.join('').trim();
  return { want: want.filter((w) => !avoid.includes(w)), avoid: [...new Set(avoid)], plain: rest, things: thingsIn(rest).filter((x) => x.type && x.color) };
};

/** 要望を読みとった内容を、短い言葉にする。読みちがえたときに、使う人が気づけるようにするため。 */
export const readAs = (req) => {
  // 「帽子」と書いた人に「ハット」と返すと、伝わらなかったように見える。
  const names = (list) => [...new Set(list.map((k) => (k === 'hat' ? SLOTS.hat : TYPES[k] || SLOTS[k])?.name || k))].join('・');
  return [
    req.mourning ? 'お葬式など' : OCCASIONS.find(([k]) => k === req.occasion)?.[3],
    req.mild || req.temp !== null ? req.mild || `${req.temp}度` : req.freezing ? 'とても寒い日' : req.cold ? '寒い日' : req.hot ? '暑い日' : req.named ? req.season : null,
    req.rain && '雨', req.avoid.length && `${names(req.avoid)}は使わない`, req.want.length && `${names(req.want)}を使う`,
  ].filter(Boolean);
};

/** 要望の文から、分かることだけを取り出す。分からないことは勝手に決めない。 */
export const readRequest = (text = '', today = new Date()) => {
  const t = String(text).normalize('NFKC');
  // 気温が書いてあれば、月よりも確か。25度から夏の服、12度より下はコート、5度より下はダウンを目安にする。
  const said = degrees(t);
  const mild = said === null ? MILD.find(([re]) => re.test(t)) : null;
  const temp = said ?? mild?.[2] ?? null;
  // 「暖かい服がいい」は寒い日の、「涼しい服がいい」は暑い日のこと。「暖かい日」「涼しくなった」は、そうとは限らない。
  const cold = temp !== null ? temp < 12 : /寒|冷え|雪|防寒|(?:暖|温|あたた)か(?:い(?=服|格好|コーデ|の[がを])|く(?!な))|もっと(?:暖|温|あたた)/.test(t);
  const hot = temp !== null ? temp >= 25 : /暑|蒸し|猛暑|涼し(?:い(?=服|格好|コーデ|の[がを])|く(?!な))|もっと涼し/.test(t);
  const now = seasonNow(today);
  const byTemp = temp === null ? null : hot ? '夏' : cold ? '冬' : today.getMonth() < 7 ? '春' : '秋';
  // 「秋冬」のように 2 つあるときは、いまの季節を先にする。
  const seasons = SEASONS.filter((s) => t.includes(s));
  const season = (seasons.includes(now) ? now : seasons[0]) || byTemp || (hot ? '夏' : null) || (cold && now === '夏' ? '秋' : null) || now;
  const [occasion, , formal] = OCCASIONS.find(([, re]) => re.test(t)) || [null, null, null];
  return {
    season, cold, hot, temp, mild: mild?.[1] || '', occasion, formal, ...readWishes(t),
    // 文に季節が書いてあったか。書いてなければ、いまの季節で考えている。
    named: seasons.length > 0,
    rain: /雨|台風/.test(t),
    mourning: MOURNING.test(t),
    freezing: temp !== null ? temp < 5 : /雪|凍|極寒/.test(t),
    // 上着がいらないくらい。コートは、寒い日か冬だけにする。
    warm: hot || (temp !== null && temp >= 20) || (temp === null && !cold && season === '夏'),
    early: !cold && season === '秋' && (temp !== null || today.getMonth() < 10),
  };
};

/**
 * 続きの質問（「雨の日なら？」「ほかには？」）を、前の要望に重ねる。新しく書いてあったことだけを置きかえる。
 * 雨だけを足したときは、前の寒さや場面を残す。
 */
export const mergeRequest = (old, next) => {
  const heat = next.temp !== null || next.cold || next.hot || next.freezing || next.named;
  const { season, cold, hot, temp, mild, named, freezing, warm, early } = heat ? next : old;
  const { occasion, formal, mourning } = next.occasion ? next : old;
  const both = (a, b, not) => [...new Set([...a, ...b])].filter((w) => !not.includes(w));
  return {
    season, cold, hot, temp, mild, named, freezing, warm, early, occasion, formal, mourning,
    rain: next.rain || (old.rain && !heat), want: both(old.want, next.want, next.avoid), avoid: both(old.avoid, next.avoid, next.want), plain: `${old.plain} ${next.plain}`.trim(), things: [...old.things, ...next.things],
  };
};

// --- 組み合わせ -------------------------------------------------------------
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pairsOf = (a) => a.flatMap((x, i) => a.slice(i + 1).map((y) => [x, y]));

const DARK = ['ブラック', 'ネイビー', 'グレー'];
// 上に羽織れば、冬でも着られる服。半袖や麻のものと、夏だけの服にしてあるものはのぞく。
const underLayer = (p, req) => req.season === '冬' && ['shirt', 'blouse'].includes(p.type) && p.seasons.includes('秋') && !/半袖|リネン|麻/.test(p.name);
/** 季節に合わない服か。カーディガンの中に着る服は、季節を問わない。 */
const isOff = (p, req, parts = []) => !p.inner && !p.seasons.includes(req.season) && !(underLayer(p, req) && parts.some((x) => x.slot === 'outer'));
const avoided = (p, req) => [p.color, p.type, p.slot].some((k) => k && req.avoid.includes(k));
/** 式典で、目立たない服か。 */
const isQuiet = (p) => DARK.includes(p.color) || (p.color === 'ホワイト' && ['shirt', 'blouse'].includes(p.type));
const single = (p, req) => {
  if (p.inner) return 0.3;
  let s = p.seasons.includes(req.season) ? 0.5 : underLayer(p, req) ? 0.1 : -0.8;
  if (req.formal !== null) s -= Math.abs(p.formal - req.formal) * 0.8;
  if (req.want.includes(p.color) || req.want.includes(p.type)) s += 0.9;
  if (req.things.some((x) => x.color === p.color && isType(p, x.type))) s += 1.5;
  if (avoided(p, req)) s -= 5;
  if (req.rain && ['leathershoes', 'heels', 'sandals', 'leatherjacket'].includes(p.type)) s -= 0.8;
  if (p.type === 'coat' && (req.warm || req.early || req.season === '春')) s -= 0.6;
  if (['knit', 'sweatshirt', 'hoodie', 'boots'].includes(p.type) && (req.warm || req.early)) s -= 0.3;
  if (p.slot === 'outer' && req.freezing) s += { down: 0.7, coat: 0.3 }[p.type] ?? -0.6;
  else if (p.slot === 'outer' && req.cold) s += { down: 0.2, coat: 0.3, tailored: -0.4 }[p.type] ?? 0;
  // 礼服やフォーマルの服は、式典のほかではすすめない。
  if (p.ceremony && req.occasion !== 'ceremony') s -= 2;
  if (req.occasion === 'formal' && p.type === 'tailored') s += 0.5;
  if (req.occasion === 'ceremony') {
    // 式典は、黒・紺・グレーの上着と黒い靴。茶色い靴や柄物は、あるなら後まわしにする。
    if (p.slot === 'outer') s += p.type === 'tailored' ? (DARK.includes(p.color) ? 1.2 : 0.6) : -0.6;
    if (p.slot === 'shoes') s += p.formal < 2 ? -1 : p.color === 'ブラック' ? 0.8 : 0;
    if (['shirt', 'blouse'].includes(p.type) && p.color === 'ホワイト') s += 0.3;
    if (p.pattern !== 'solid') s -= 0.5;
    if (!isQuiet(p)) s -= req.mourning ? 3 : 0.6;
    if (req.mourning) s += p.color === 'ブラック' ? 0.6 : p.slot === 'shoes' ? -3 : 0;
  }
  if (req.occasion === 'active') {
    if (p.slot === 'shoes') s += p.type === 'sneakers' ? 0.4 : -1;
    if (['sweatpants', 'shorts'].includes(p.type)) s += 0.5;
    if (['tailored', 'coat', 'skirt', 'dress', 'jeans', 'slacks'].includes(p.type)) s -= 0.8;
  }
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
  const off = main.filter((p) => isOff(p, req, parts)).length;
  const asked = req.want.filter((w) => parts.some((p) => p.color === w || p.type === w)).length;
  const love = pairsOf(parts).filter(([a, b]) => liked.has([a.id, b.id].sort().join())).length;
  return colors * 2 + mean(parts.map((p) => single(p, req))) * 1.6
    - Math.max(0, gap - 1.1) * 0.5 - Math.max(0, patterned - 1) * 0.7 - Math.max(0, loud - 2) * 0.5 + Math.min(love, 2) * 0.25 + asked * 0.8 - off * 0.7;
};

/** ジャケットの上に重ねるコートか。寒いときに足すもので、同じ組み合わせかどうかには関わらない。短いダウンは、すそからジャケットが出るので選ばない。 */
const isOver = (p, parts) => (p.type === 'coat' || (p.type === 'down' && /コート|ロング/.test(p.name))) && parts.some((x) => x.type === 'tailored');
/** コーデの中心になる服。靴や小物と、上に重ねるコートをのぞく。 */
const mainOf = (parts) => parts.filter((p) => ['tops', 'bottoms', 'dress', 'outer'].includes(p.slot) && !isOver(p, parts));
/** 中心になる服の ID。同じ組み合わせかどうかを比べるのに使う。 */
export const core = (parts) => mainOf(parts).map((p) => p.id).sort().join();

/** ★4 以上のコーデで、いっしょに使われている 2 着の組。 */
export const likedPairs = (coords = []) => new Set(coords.filter((c) => c.rating >= 4)
  .flatMap((c) => pairsOf(c.itemIds).map((p) => p.sort().join())));

/**
 * ★1〜2 を付けたコーデの、中心の服の ID。同じ組み合わせは、もうすすめない。
 * 中心の服がそろっていない組は、数えない。1 着が洗濯中か、手放しただけで、残りの服の組み合わせまで出なくなってしまう。
 *   byId … いま使える服 / of … 服の ID → 服（profile の形）。使えない服の分も答えられるものを渡す
 */
export const dislikedSets = (coords = [], byId, of = (id) => byId.get(id)) => coords.filter((c) => c.rating === 1 || c.rating === 2)
  .map((c) => mainOf(c.itemIds.map(of).filter(Boolean)).map((p) => p.id))
  .filter((ids) => ids.length >= 2 && ids.every((id) => byId.has(id)));

const LONG_DAYS = 30;
/**
 * 着た記録から、出番を考える。
 *   tired … この 1 週間に着た服の ID → 点を下げる分。靴と羽織りは毎日使うものなので、入れない
 *   idle  … いまの季節に着られるのに、30 日以上着ていない服の ID → 日数
 */
export const turnsOf = (closet, items, wears, req, today = ymd()) => {
  const slot = new Map(closet.map((p) => [p.id, p]));
  const tired = new Map();
  const idle = new Map();
  for (const i of items) {
    const p = slot.get(i.id);
    const last = wears?.get(i.id)?.last;
    if (!p || !wears) continue;
    // 登録する前の日付で記録した服も、着た日から数える。
    const days = last ? daysBetween(last, today) : daysUnworn(i, wears, today);
    if (last && days <= 7 && ['tops', 'bottoms', 'dress'].includes(p.slot)) tired.set(i.id, days <= 3 ? 0.5 : 0.25);
    if (days >= LONG_DAYS && p.seasons.includes(req.season)) idle.set(i.id, last ? days : 0);
  }
  return { tired, idle };
};

/**
 * 点の高い順に、互いに違うコーデを返す。base を渡すと、必ずその服を含める。
 * tired … 最近着た服の ID → 下げる点。ほかに合う服があれば、そちらを先にする。
 * idle  … 長く着ていない服の ID → 日数。合うときは、少しだけ前に出す。
 */
export const buildOutfits = (closet, { base = null, req: asked = readRequest(), liked, count = 3, skip = () => false, tired = new Map(), idle = new Map() } = {}) => {
  // 主役の服の色や種類は「入れたいもの」ではない。入れたままだと、グレーのスラックスに合う服が全身グレーになる。
  const req = base ? { ...asked, want: asked.want.filter((w) => w !== base.color && w !== base.type) } : asked;
  const pick = (slot, n) => (base?.slot === slot ? [base] : closet.filter((p) => p.slot === slot && p.id !== base?.id)
    .map((p) => ({ p, s: single(p, req) + (base ? colorFit(p.color, base.color) : 0) }))
    .filter((x) => x.s > -3).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.p));
  const optional = (slot, n) => { const list = pick(slot, n); return base?.slot === slot ? list : [null, ...list]; };
  // カーディガンは 1 枚では着ないので、中に着る服を足す。
  const inners = closet.filter((p) => ['tshirt', 'longtee', 'shirt', 'blouse', 'polo', 'tank'].includes(p.type) && p.id !== base?.id && !avoided(p, req));
  const withInner = (top, bottom) => {
    if (top.type !== 'cardigan' || !inners.length) return [top];
    const best = inners.map((p) => ({ p, s: colorFit(p.color, top.color) + colorFit(p.color, bottom?.color) - Math.abs(p.formal - top.formal) * 0.3 - (p.pattern === 'solid' ? 0 : 0.4) - (['polo', 'tank'].includes(p.type) ? 0.4 : 0) - (req.occasion === 'ceremony' && !isQuiet(p) ? 1 : 0) - (tired.get(p.id) || 0) })).sort((a, b) => b.s - a.s)[0].p;
    return [top, { ...best, inner: true }];
  };

  const bodies = [];
  if (base?.slot !== 'dress') {
    const tops = pick('tops', 10);
    const bottoms = pick('bottoms', 10);
    if (tops.length && bottoms.length) for (const t of tops) for (const b of bottoms) bodies.push([...withInner(t, b), b]);
    // どちらかが無いクローゼットでも、いまある分で組む。
    else for (const p of [...tops, ...bottoms]) bodies.push(withInner(p));
  }
  if (!['tops', 'bottoms'].includes(base?.slot)) for (const d of pick('dress', 6)) bodies.push([d]);
  if (!bodies.length) bodies.push([]);

  const outers = optional('outer', 5);
  const shoes = optional('shoes', 4);
  const outerBonus = req.occasion === 'ceremony' && !req.hot ? 0.9 : req.cold || req.season === '冬' ? 0.8 : req.hot || req.season === '夏' ? -0.8 : req.warm ? -0.3 : 0.15;
  const extra = base && ['bag', 'hat', 'acc'].includes(base.slot) ? [base] : [];
  const all = [];
  for (const body of bodies) for (const o of outers) for (const s of shoes) {
    const parts = [...body, o, s, ...extra].filter(Boolean);
    if (parts.length < 2 || skip(parts)) continue;
    const turn = (body.some((p) => idle.has(p.id) && p.seasons.includes(req.season)) ? 0.2 : 0) - body.reduce((n, p) => n + (p.inner ? 0 : tired.get(p.id) || 0), 0);
    all.push({ parts, score: scoreOutfit(parts, req, liked) + (o ? outerBonus : 0) + (s ? 0.25 : 0) + turn });
  }
  all.sort((a, b) => b.score - a.score);

  const out = [];
  const used = new Map();
  while (out.length < count && all.length) {
    // 同じ服ばかりが並ばないよう、もう使った服は少しずつ点を下げて選び直す。
    let bi = 0;
    let bs = -Infinity;
    for (let i = 0; i < all.length; i++) {
      const s = all[i].score - all[i].parts.reduce((n, p) => n + (p.id === base?.id ? 0 : (used.get(p.id) || 0) * (p.slot === 'shoes' || p.inner ? 0.12 : 0.35)), 0);
      if (s > bs) { bs = s; bi = i; }
    }
    const best = all[bi];
    out.push(best);
    for (const p of best.parts) used.set(p.id, (used.get(p.id) || 0) + 1);
    const key = core(best.parts);
    for (let i = all.length - 1; i >= 0; i--) if (core(all[i].parts) === key) all.splice(i, 1);
  }
  return out.map((o) => ({ ...o, parts: withWished(withCoat(o.parts, closet, req), closet, req) }));
};

/** 冬や寒い日の行き帰りに、ジャケットだけでは寒い。手持ちにコートがあれば、いちばん合う 1 着を上に重ねる。式典では、目立つ色のものは選ばない。 */
const withCoat = (parts, closet, req) => {
  const at = parts.findIndex((p) => p.type === 'tailored') + 1;
  if (!at || req.warm || !(req.cold || req.season === '冬')) return parts;
  // いちばん広く見える 1 着なので、迷ったら、何にでも合う落ち着いた色にする。
  const fit = (p) => single(p, req) + mean(mainOf(parts).map((x) => colorFit(p.color, x.color))) + (isNeutral(p.color) ? 0.2 : 0);
  const [best] = closet.filter((p) => isOver(p, parts) && !isOff(p, req) && !avoided(p, req) && (req.occasion !== 'ceremony' || isQuiet(p))).sort((a, b) => fit(b) - fit(a));
  return best ? [...parts.slice(0, at), best, ...parts.slice(at)] : parts;
};

/**
 * 頼まれた帽子とバッグ（「帽子をかぶりたい」「バッグも」）を、できた 1 組に足す。いちばん色の合うものを 1 つずつ。
 * いつも入れると、持ち物の話まで広がって組み合わせが選びにくいので、書いてあったときだけにする。
 */
const withWished = (parts, closet, req) => ['hat', 'bag'].reduce((all, slot) => {
  const kinds = req.want.filter((w) => TYPES[w]?.slot === slot);
  if (!kinds.length || all.some((p) => p.slot === slot)) return all;
  const fit = (p) => single(p, req) + mean(parts.filter((x) => x.slot !== 'acc').map((x) => colorFit(p.color, x.color)));
  // 「帽子」「バッグ」は広い言葉。ニット帽やリュックも当てはまる。
  const best = closet.filter((p) => p.slot === slot && !avoided(p, req) && kinds.some((k) => k === slot || k === p.type)).map((p) => [p, fit(p)]).sort((a, b) => b[1] - a[1])[0];
  return best ? [...all, best[0]] : all;
}, parts);

const q = (p) => `「${p.name}」`;

/** 季節に合わない服を使うときの、ひとこと。 */
const offNote = (list, req) => `${list.map(q).join('と')}は${req.season}向きの服ではないので、気温を見て決めてください。`;

/**
 * コーデの理由。点になったことだけを、2〜3 文で書く。
 * base … 自分で選んだ主役の服の ID。その服が季節に合わないことは、案ごとにくり返さない（suggest が 1 回だけ伝える）。
 */
export const explain = (parts, req, liked = new Set(), idle = new Map(), base = null) => {
  const coat = parts.find((p) => isOver(p, parts));
  const main = parts.filter((p) => ['tops', 'bottoms', 'dress', 'outer', 'shoes'].includes(p.slot) && p.color && p !== coat);
  const out = [];
  const bright = main.filter((p) => p.slot !== 'shoes' && !isNeutral(p.color));
  const colors = [...new Set(main.map((p) => p.color))];
  const [a, b] = [...pairsOf(main)].sort((x, y) => colorFit(y[0].color, y[1].color) - colorFit(x[0].color, x[1].color))[0] || [];
  if (main.length >= 2 && colors.length === 1) out.push(`${colors[0]}でそろえた、すっきりした組み合わせです。`);
  else if (main.length >= 2 && !bright.length) out.push(`${[...new Set(main.filter((p) => p.slot !== 'shoes' || isNeutral(p.color)).map((p) => p.color))].join('・')}の落ち着いた色でまとめています。`);
  // 自分で選んだ「主役の服」がほかにあるときに、別の服を主役と言うと、どちらのことか分からない。
  else if (new Set(bright.map((p) => p.color)).size === 1 && colors.length > 1) out.push(`${q(bright[0])}の${bright[0].color}${!base || bright[0].id === base ? 'を主役にして' : 'が目を引くように'}、ほかは${colors.filter((c) => c !== bright[0].color).join('・')}でおさえています。`);
  else if (a && colorFit(a.color, b.color) >= 0.9) out.push(`${q(a)}の${a.color}と${q(b)}の${b.color}は、相性のよい色どうしです。`);

  const shoe = main.find((p) => p.slot === 'shoes' && !isNeutral(p.color));
  if (shoe && !bright.length && req.occasion !== 'ceremony') out.push(`足元の${q(shoe)}が、ほどよい差し色になります。`);

  const pat = parts.filter((p) => p.pattern !== 'solid' && p.pattern !== 'print');
  if (pat.length === 1) out.push(`${PATTERNS[pat[0].pattern]}は1着だけにして、うるさく見えないようにしました。`);

  const outer = parts.find((p) => p.slot === 'outer');
  const occasion = OCCASIONS.find(([k]) => k === req.occasion)?.[3];
  if (req.mourning && parts.some((p) => p.color !== 'ブラック' && !(p.color === 'ホワイト' && isQuiet(p)))) out.unshift('黒でない服が入っています。お葬式では、黒の礼服と黒い靴を選んでください。');
  const plain = req.occasion === 'ceremony' && !parts.some((p) => p.slot === 'dress' || p.type === 'tailored');
  if (plain) out.unshift('式典向きの上着（テーラードジャケットなど）は、手持ちに見つかりませんでした。');
  else if (occasion && parts.every((p) => p === coat || Math.abs(p.formal - req.formal) < 1.3)) out.push(`${occasion}に合う服を選んでいます。`);
  const inner = parts.find((p) => p.inner);
  if (inner) out.splice(1, 0, `中には${q(inner)}を着ます。`);
  const wished = parts.filter((p) => ['hat', 'bag'].includes(p.slot) && p.id !== base && req.want.some((w) => TYPES[w]?.slot === p.slot));
  if (wished.length) out.splice(1, 0, `${wished.map(q).join('と')}も合わせます。`);
  const rested = parts.find((p) => p.slot !== 'shoes' && !p.inner && idle.get(p.id) > 0);
  if (rested) out.splice(1, 0, `${q(rested)}は${idle.get(rested.id)}日ぶりです。`);
  // 気をつけることは、前のほうに置く。文が多いと、うしろから切るため。
  if (coat) out.splice(1, 0, `上に${q(coat)}を重ねます。`);
  else if (outer?.type === 'tailored' && (req.cold || req.season === '冬')) out.splice(1, 0, '寒ければ、上にコートを重ねてください。');
  else if (outer && (req.cold || req.season === '冬')) out.push(`寒さには${q(outer)}で備えられます。`);
  else if (outer && req.season !== '夏') out.push(`${q(outer)}は、気温に合わせて脱ぎ着できます。`);
  else if (parts.every((p) => p.seasons.includes(req.season))) out.push(`どれも${req.season}に着られる服です。`);
  if (req.rain && !parts.some((p) => p.slot === 'shoes')) out.splice(1, 0, '靴は、雨にぬれてもよいものを選んでください。');
  if (pairsOf(parts).some(([x, y]) => liked.has([x.id, y.id].sort().join()))) out.push('高く評価したコーデの組み合わせも生かしました。');

  const off = parts.filter((p) => p.id !== base && isOff(p, req, parts));
  if (off.length) out.push(offNote(off, req));
  return [...out.slice(0, off.length ? 2 : 3), ...(off.length ? out.slice(-1) : [])].filter((s, i, a) => a.indexOf(s) === i).join('') || '手持ちの服の中で、色と季節がいちばん合う組み合わせです。';
};

/**
 * 手持ちの服からコーデを選ぶ、いちばん外側の入口。相談・AI スタイリスト・きょうのおすすめで使う。
 *   request … 「寒い日の仕事」のような要望。読みとったもの（readRequest の返り値）でもよい
 *   items … 服。手放したものも入れて渡す（すすめないが、「合わない」と答えた組に何が入っていたかを見る）
 *   base  … 必ず入れる服（profile の形）。無ければ null
 *   seen  … もう見せた組み合わせ（服の ID の並び）。同じものを 2 度出さない
 *   past  … 前の日までに見せた組み合わせ。ほかにあれば、そちらを先にする（着た記録が同じだと、毎日同じ組から始まってしまう）
 * 「合わない」と答えた組み合わせ（coords の hidden）も、もう出さない。
 * 洗濯中やしまってある服は使わない（base に選んだ服は別）。
 * 返り値は [{ parts, itemIds, reason }]。どの案にも当てはまる注意があれば、配列の note に入れる。
 */
export const suggest = ({ request = '', items, coords = [], wears = null, today = ymd(), base = null, seen = [], past = [], count = 3, looks = new Map(), now = new Date() }) => {
  const usable = items.filter((i) => isAtHand(i) || i.id === base?.id);
  const closet = usable.map((i) => profile(i, looks.get(i.id)));
  const byId = new Map(closet.map((p) => [p.id, p]));
  const from = base && (byId.get(base.id) || base);
  const req = typeof request === 'string' ? readRequest(request, now) : request;
  const liked = likedPairs(coords);
  const { tired, idle } = turnsOf(closet, usable, wears, req, today);
  for (const [id, n] of countBy(past, (ids) => ids)) if (['tops', 'bottoms', 'dress'].includes(byId.get(id)?.slot)) tired.set(id, Math.max(tired.get(id) || 0, Math.min(n * 0.15, 0.5)));
  const all = new Map(items.map((i) => [i.id, i]));
  const of = (id) => byId.get(id) || (all.has(id) ? profile(all.get(id)) : null);
  // 靴やコートだけが洗濯中でも、「合わない」と答えた組は出さない。
  const refused = coords.filter((c) => c.hidden && mainOf(c.itemIds.map(of).filter(Boolean)).every((p) => byId.has(p.id))).map((c) => c.itemIds);
  const cores = (sets) => sets.map((ids) => core(ids.map((id) => byId.get(id) || (from?.id === id ? from : null)).filter(Boolean)));
  const shown = new Set(cores([...seen, ...refused]));
  const before = new Set(cores(past));
  const disliked = dislikedSets(coords, byId, of);
  const skip = (parts) => shown.has(core(parts)) || disliked.some((ids) => ids.every((id) => parts.some((p) => p.id === id)));
  const build = (no) => buildOutfits(closet, { base: from, req, liked, count, tired, idle, skip: no });
  const fresh = before.size ? build((parts) => skip(parts) || before.has(core(parts))) : [];
  const list = (fresh.length ? fresh : build(skip)).map(({ parts }) => ({ parts, itemIds: parts.map((p) => p.id), reason: explain(parts, req, liked, idle, from?.id) }));
  const off = from && list.length && list.every((o) => isOff(from, req, o.parts));
  return Object.assign(list, { note: off ? offNote([from], req) : '' });
};
