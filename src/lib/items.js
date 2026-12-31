/**
 * 服の一覧に関わる計算。画面にもデータベースにも触らないので、そのまま確かめられる。
 */
import { daysBetween, fromYmd, shiftDays, yearOf, ymd } from './date.js';
import { finder } from './search.js';

export { fold } from './search.js';

export const SEASONS = ['春', '夏', '秋', '冬'];
/** 服選びのための季節。9 月の前半は、まだ夏の服を着る。 */
export const seasonNow = (date = new Date()) => (date.getMonth() === 8 && date.getDate() <= 15 ? '夏' : ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'][date.getMonth()]);

/** いまの季節の服で、この日数より長く着ていないものを「眠っている服」とよぶ。 */
export const IDLE_DAYS = 90;

/** いまは着られない服の、置き場所。手元にあるときは空文字。おすすめのコーデには入れない。 */
export const PLACES = ['洗濯中', 'クリーニング中', 'しまってある', 'ほかの場所'];

// --- 入力の値 ---------------------------------------------------------------
const text = (v) => (v === null || v === undefined ? '' : String(v));

/** 「1.5万」「1万2000」「3千」を数にする。 */
const count = (s) => {
  const m = s.match(/^(?:(\d+(?:\.\d+)?)万)?(?:(\d+(?:\.\d+)?)千)?(\d+(?:\.\d+)?)?/);
  return m[0] ? Math.round(Number(m[1] || 0) * 10000 + Number(m[2] || 0) * 1000 + Number(m[3] || 0)) : null;
};
/**
 * 値段の文字を、円の数にする。読めないときは null（0 円にはしない）。
 * 「¥3,990」「３９９０円」「1万2000」「1.5万円」「4,980（税込5,478）」のような書き方を読む。
 * 数がいくつもあるときは税込みのほう、それも無ければ最初のものを使う。「20%OFF」「2点」の数は、値段とみなさない。
 */
export const toPrice = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = text(v).normalize('NFKC').replace(/(\d),(?=\d)/g, '$1').replace(/(\d)\s+(?=[万千円])/g, '$1')
    // 「12 800」のように、3 けたごとに空けた数だけをつなぐ。「3990 2点」までつなぐと、39,902 円になる。
    .replace(/\d+(?:\s\d{3}(?!\d))+/g, (m) => (/^\d{1,3}\s/.test(m) ? m.replace(/\s/g, '') : m));
  const found = [...s.matchAll(/\d[\d.万千]*/g)].map((m) => ({ n: count(m[0]), before: s.slice(0, m.index), after: s.slice(m.index + m[0].length) })).filter((x) => x.n !== null && !/^\s*[%点個着枚]/.test(x.after));
  const taxed = found.find((x) => /税込(?:み|価格)?[^\d]{0,3}$/.test(x.before)) || found.find((x) => /^\s*円?\s*[（(]?税込/.test(x.after));
  return (taxed || found[0])?.n ?? null;
};

const ERAS = { 令和: 2018, R: 2018, 平成: 1988, H: 1988, 昭和: 1925, S: 1925 };
const AGO = [[/おととし|一昨年/, 2], [/去年|昨年/, 1], [/今年|ことし|本年/, 0]];
/**
 * 購入年を 4 けたの西暦にそろえる。「２０２４」「2024年ごろ」「令和6年」「去年」を読む。
 * 分からないときは空文字。at は、「去年」の「今」にあたる日時（その服を登録した日）。
 */
export const toYear = (v, at = Date.now()) => {
  const s = text(v).normalize('NFKC').trim();
  const west = s.match(/(?:19|20)\d{2}/);
  if (west) return west[0];
  const era = s.match(/(令和|平成|昭和|R|H|S)\s*(元|\d{1,2})/i);
  if (era) return String(ERAS[era[1].toUpperCase()] + (era[2] === '元' ? 1 : Number(era[2])));
  const past = AGO.find(([re]) => re.test(s));
  if (past) return String(Number(yearOf(at)) - past[1]);
  if (!/^'?\d{2}年?$/.test(s)) return '';
  const n = Number(s.match(/\d{2}/)[0]);
  return String(n <= Number(yearOf()) % 100 ? 2000 + n : 1900 + n);
};

/**
 * 購入年のはじめの値。登録した（写真を読みこんだ）年を入れておき、ちがうときだけ直してもらう。
 * すでに書いてある年は変えない。
 */
export const presetYear = (value, at = Date.now()) => toYear(value, at) || yearOf(at);

/** 直さないと保存できない欄。{ price: '…', purchaseYear: '…' }。無ければ空。 */
export const formErrors = (value) => {
  const typed = (k) => text(value[k]).trim();
  const year = toYear(value.purchaseYear, value.createdAt || undefined);
  return {
    ...(typed('price') && toPrice(value.price) === null && { price: '数字で入れてください（例: 3990）' }),
    ...(typed('purchaseYear') && !year && { purchaseYear: '西暦の4けたで入れてください（例: 2024）' }),
    ...(year > yearOf() && { purchaseYear: 'まだ来ていない年です' }),
  };
};

/** 名前の無い服に付ける名前。名前を考えるところで、登録を止めないために。 */
export const NO_NAME = '名称未設定';
export const autoName = ({ color, category } = {}) => [color, category].filter((v) => text(v).trim() && v !== 'その他').join('の') || NO_NAME;

/** 何も書いていない欄か。 */
export const isBlank = (v) => v === null || v === undefined || String(v).trim() === '' || v === NO_NAME;

/**
 * AI の答え（data）を、空の欄だけに入れる。自分で書いたものは変えず、ちがう答えは hints で返す。
 * だまって書きかえると、書いた人が気づけない。
 */
export const fillBlank = (form, data) => {
  const next = { ...form };
  const hints = {};
  for (const [k, v] of Object.entries(data)) {
    if (isBlank(v)) continue;
    if (isBlank(form[k])) next[k] = v; else if (String(form[k]) !== String(v)) hints[k] = v;
  }
  return { next, hints };
};

/**
 * データベースから読んだ服を、画面が安心して使える形にそろえる。
 * 古い書き出しや、手で直したファイルには、項目が足りないものや、値段が文字のものがある。
 * 1 着の形がおかしいだけで、画面全体が真っ白にならないようにする。
 */
export const tidyItem = (raw) => {
  const item = { ...raw };
  for (const k of ['name', 'category', 'color', 'brand', 'size', 'material', 'memo', 'coordinate', 'advice', 'place', 'disposedHow', 'imageUrl', 'todo']) item[k] = text(raw[k]).trim();
  item.name ||= autoName(item);
  // 「Ｍ」と「M」が、別のサイズとして並ばないように。
  item.size = item.size.normalize('NFKC');
  item.price = toPrice(raw.price);
  // 前の版には「春,夏」のような文字で入っているものがある。
  item.seasons = SEASONS.filter((s) => (Array.isArray(raw.seasons) || typeof raw.seasons === 'string') && raw.seasons.includes(s));
  item.createdAt = Number(raw.createdAt) || 0;
  item.purchaseYear = toYear(raw.purchaseYear, item.createdAt || undefined);
  // 前の版の購入年には「10年前」のような文字も書けた。読めないものは、消えてしまわないように、メモへ移す。
  const said = text(raw.purchaseYear).trim();
  if (said && !item.purchaseYear && !/^(不明|なし|未定|わから|分から|[-ー?？]+$)/.test(said)) item.memo = [item.memo, `購入年：${said}`].filter(Boolean).join('\n');
  item.disposedAt = Number(raw.disposedAt) || null;
  item.favorite = Boolean(raw.favorite);
  // 登録する前に着た、だいたいの回数。何年も着てきた服の「1回あたり」が、高く出すぎないように。
  item.wornBefore = Math.max(0, Math.round(Number(raw.wornBefore) || 0));
  // まとめて登録した服の、残りの仕事。'read' … AI がまだ読んでいない / 'check' … 読み終わり、確かめ待ち
  if (item.todo !== 'read' && item.todo !== 'check') item.todo = '';
  return item;
};
/** 着た日を 2026-12-31 の形にそろえる。「2026/1/5」のような書き方も読む。読めなければ空文字。 */
export const toDay = (v) => {
  const m = text(v).normalize('NFKC').match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  return m && m[2] > 0 && m[2] < 13 && m[3] > 0 && m[3] < 32 ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
};
export const isDay = (s) => toDay(s) !== '';
export const tidyLog = (raw) => ({ ...raw, date: toDay(raw.date), createdAt: Number(raw.createdAt) || 0 });
export const tidyCoord = (raw) => ({
  ...raw,
  itemIds: Array.isArray(raw.itemIds) ? [...new Set(raw.itemIds)] : [],
  rating: Math.min(5, Math.max(0, Math.round(Number(raw.rating) || 0))),
  name: text(raw.name), reason: text(raw.reason), memo: text(raw.memo), createdAt: Number(raw.createdAt) || 0,
  // 「合わない」と答えた組み合わせ。もうすすめないための印で、一覧には出さない。
  hidden: Boolean(raw.hidden),
});

// --- 着た回数 ---------------------------------------------------------------
/**
 * 服の ID → { count, logged, last, dates, next }
 *   count  … 着た回数。登録する前に着た、だいたいの回数（wornBefore）も足す
 *   logged … 記録した回数 / dates … 着た日（新しい順）/ last … 最後に着た日
 *   next   … 次に着る予定の日。無ければ空文字
 * 同じ日に 2 回記録してあっても、1 回と数える。先の日付のものは「着る予定」なので、着た回数に入れない。
 */
export const wearStats = (logs, items = [], today = ymd()) => {
  const days = new Map(items.filter((i) => i.wornBefore).map((i) => [i.id, new Set()]));
  for (const l of logs) {
    if (!days.has(l.itemId)) days.set(l.itemId, new Set());
    days.get(l.itemId).add(l.date);
  }
  const before = new Map(items.map((i) => [i.id, i.wornBefore || 0]));
  return new Map([...days].map(([id, set]) => {
    const all = [...set].sort();
    const dates = all.filter((d) => d <= today).reverse();
    return [id, { count: dates.length + (before.get(id) || 0), logged: dates.length, last: dates[0] || '', dates, next: all.find((d) => d > today) || '' }];
  }));
};
export const wearCount = (wears, id) => wears.get(id)?.count || 0;

/** 1 回あたりの値段。まだ着ていない服は、値段そのものを出しても意味がないので null。 */
export const costPerWear = (item, wears) => {
  const n = wearCount(wears, item.id);
  return item.price !== null && n ? Math.round(item.price / n) : null;
};

/** 着ていない日数。1 度も着ていなければ、登録した日から数える。 */
export const daysUnworn = (item, wears, today = ymd()) => {
  const since = [wears.get(item.id)?.last || '', ymd(new Date(item.createdAt))].sort()[1];
  return daysBetween(since, today);
};

const WARM_UP = 30;
/**
 * 眠っている服か。冬に夏服を着ていないのは当たり前なので、いまの季節の服だけを見る。
 * 着る季節になったばかりの服も、1 か月は待つ。待たないと、3 月 1 日になったとたん、しまってあった春の服がぜんぶ入る。
 */
export const isIdle = (item, wears, today = ymd()) => daysUnworn(item, wears, today) >= IDLE_DAYS
  && (!item.seasons.length || [0, 1 - WARM_UP].every((n) => item.seasons.includes(seasonNow(fromYmd(shiftDays(today, n))))));

/** 同じ服の組み合わせか。服の ID の並びで比べ、順は問わない。 */
export const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/** おすすめや AI の提案に使ってよい服か。 */
export const isAtHand = (item) => !item.disposedAt && !item.place;

// --- 検索・絞り込み・並べ替え -------------------------------------------------
export const ALL = 'すべて';
/** カテゴリや色などが空の服を選ぶときの値。 */
export const NONE = '（なし）';
// onlySeason … 季節でしぼるとき、いまも着る服をのぞく（isForSeason の only）
export const EMPTY_QUERY = { text: '', category: ALL, color: ALL, season: ALL, onlySeason: false, year: ALL, brand: ALL, place: ALL, favorite: false, idle: false, sort: 'new' };

export const isAllYear = (item) => item.seasons.length === SEASONS.length;
/**
 * 衣がえで、しまわずに残す服か。いまの季節（now）でしぼっているときは 1 年中着る服、ほかの季節なら、いまの季節にも着る服。
 * 春に「冬」の服をしまうとき、のぞくのが 1 年中着る服だけだと、いま着ている「春・秋・冬」の服までしまってしまう。
 */
const stays = (item, season, now) => (season === now ? isAllYear(item) : item.seasons.includes(now));
/** その季節の服か。only … 衣がえで残す服をのぞく。 */
export const isForSeason = (item, season, only = false, now = seasonNow()) => item.seasons.includes(season) && !(only && stays(item, season, now));

export const filterItems = (items, query, wears, today = ymd()) => {
  const q = { ...EMPTY_QUERY, ...query };
  const found = finder(q.text);
  const now = seasonNow(fromYmd(today));
  const same = (want, value) => want === ALL || want === (value || NONE);
  return items.filter((i) => found(i)
    && same(q.category, i.category) && same(q.color, i.color) && same(q.year, i.purchaseYear) && same(q.brand, i.brand) && same(q.place, i.place)
    && (q.season === ALL || (q.season === NONE ? !i.seasons.length : isForSeason(i, q.season, q.onlySeason, now)))
    && (!q.favorite || i.favorite) && (!q.idle || isIdle(i, wears, today)));
};

/** 絞り込みの数（検索の言葉と並び順は数えない）。 */
export const countFilters = (q) => ['category', 'color', 'season', 'year', 'brand', 'place'].filter((k) => q[k] !== ALL).length + (q.favorite ? 1 : 0) + (q.idle ? 1 : 0);

export const SORTS = {
  new: '登録が新しい順', old: '登録が古い順',
  worn_long_ago: '長く着ていない順', worn_recent: '最近着た順', wears_many: '着た回数が多い順', wears_few: '着た回数が少ない順',
  cpw_low: '1回あたりが安い順', price_high: '値段が高い順', price_low: '値段が安い順', name: '名前順',
};

/**
 * 並べかえる。sort は SORTS のどれか。服を選ぶ窓では 'often'（この 90 日でよく着た順）を使う。
 * 毎日の記録で選ぶのは、たいてい最近よく着ている服なので、先頭にあれば探さずに済む。
 */
export const sortItems = (items, sort, wears, today = ymd()) => {
  const since = shiftDays(today, -90);
  const last = (i) => wears.get(i.id)?.last || '';
  const count = (i) => wearCount(wears, i.id);
  // 値の無いものは、どちらの向きでも後ろへ回す。先頭に並ぶと、見たいものが見えない。
  const by = (value, dir) => (a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return (x === null) - (y === null);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  };
  const rule = {
    new: by((i) => i.createdAt, -1), old: by((i) => i.createdAt, 1),
    // 1 度も着ていない服は、登録した日から数える（daysUnworn と同じ）。きのう登録した服が、いちばん上に来ないように。
    worn_long_ago: by((i) => last(i) || ymd(new Date(i.createdAt)), 1), worn_recent: by((i) => last(i) || null, -1),
    often: by((i) => (wears.get(i.id)?.dates || []).filter((d) => d > since).length, -1),
    wears_many: by(count, -1), wears_few: by(count, 1),
    cpw_low: by((i) => costPerWear(i, wears), 1), price_high: by((i) => i.price, -1), price_low: by((i) => i.price, 1),
    name: (a, b) => a.name.localeCompare(b.name, 'ja'),
  }[sort];
  return rule ? [...items].sort((a, b) => rule(a, b) || b.createdAt - a.createdAt) : [...items];
};

/**
 * 出てくる値を、数の多い順に並べる。choices の順がわかっているものは、その順にする。
 * none … 値が空の服もあるときに、最後に NONE を足す（絞り込みの候補にするとき）。
 */
export const valuesOf = (items, key, choices = [], { none = false } = {}) => {
  const seen = countBy(items, (i) => i[key]);
  const known = choices.filter((c) => seen.has(c));
  return [...known, ...[...seen.keys()].filter((v) => !known.includes(v)).sort((a, b) => seen.get(b) - seen.get(a)), ...(none && items.some((i) => !i[key]) ? [NONE] : [])];
};

// --- まとめ（ダッシュボード） -------------------------------------------------
/** 値 → 件数の Map。空の値は数えない。 */
export const countBy = (list, pick) => {
  const map = new Map();
  for (const x of list) for (const v of [pick(x)].flat()) if (v) map.set(v, (map.get(v) || 0) + 1);
  return map;
};

/** さかのぼって months か月ぶんの、着た服の数と記録した日数。古い月が先。 */
export const monthlyWears = (logs, months = 6, today = ymd()) => {
  const [y, m] = today.split('-').map(Number);
  const keys = Array.from({ length: months }, (_, i) => ymd(new Date(y, m - 1 - (months - 1 - i), 1)).slice(0, 7));
  return keys.map((key) => {
    // 先の日付は「着る予定」なので、まだ数えない。
    const list = logs.filter((l) => l.date.startsWith(key) && l.date <= today);
    return { month: key, wears: new Set(list.map((l) => `${l.date} ${l.itemId}`)).size, days: new Set(list.map((l) => l.date)).size };
  });
};

/** 買った年 → 金額と点数。値段の無い服は点数だけに入る。新しい年が先。 */
export const moneyByYear = (items) => {
  const map = new Map();
  for (const i of items) {
    if (!/^\d{4}$/.test(i.purchaseYear)) continue;
    const v = map.get(i.purchaseYear) || { year: i.purchaseYear, total: 0, count: 0 };
    v.total += i.price || 0; v.count += 1;
    map.set(i.purchaseYear, v);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
};

export const yen = (n) => (n === null || n === undefined ? '－' : `¥${Number(n).toLocaleString('ja-JP')}`);
