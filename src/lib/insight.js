/**
 * ダッシュボードの数字と文。画面にもデータベースにも触らないので、そのまま確かめられる。
 *
 * 記録が足りないときは、数を作らずに null や空を返す。着ていないのか、書いていないだけなのかが
 * 分からないまま「着ていません」と出すと、よく着る服を手放すきっかけになってしまう。
 */
import { ago, daysBetween, fromYmd, ymd } from './date.js';
import { IDLE_DAYS, NONE, SEASONS, costPerWear, daysUnworn, isAtHand, isIdle, moneyByYear, monthlyWears, seasonNow, sortItems, wearCount, yen } from './items.js';
import { saved } from './wishes.js';

export const YEAR_DAYS = 365;
/** 内わけの図を出すのに要る服の数。2〜3 着では、図にしても分かることが無い。 */
export const MIN_ITEMS = 5;
/** 「よく着る服」の順番や、1 回あたりの「真ん中の値」を出すのに要る服の数。 */
export const MIN_WORN = 3;
/** この日数、記録が無ければ、記録の続きをすすめる。 */
const GAP_DAYS = 7;

// --- 着ていない服 -------------------------------------------------------------
/**
 * 「この days 日は着ていない」と言えるだけの記録があるか。
 * 日数ではなく週で数える。2 週間だけ毎日書いて、あとは空いている、というときに言えることは少ない。
 */
export const canTell = (logs, days, today = ymd()) => {
  const weeks = new Set(logs.map((l) => daysBetween(l.date, today)).filter((n) => n >= 0 && n < days).map((n) => Math.floor(n / 7)));
  return weeks.size * 2 >= Math.ceil(days / 7);
};

/**
 * 長く着ていない服。一覧の「長く着ていない順」と同じ並び。記録が足りなくて言えないときは null。
 *   idle … いまの季節の服で、3 か月以上着ていないもの（一覧の「しばらく着ていない服」と同じ数え方）
 *   long … 1 年以上着ていないもの。季節がひとめぐりしたので、どの季節の服も入れる
 */
export const unworn = (active, logs, wears, today = ymd()) => {
  const pick = (days, test) => (canTell(logs, days, today) ? sortItems(active.filter(test), 'worn_long_ago', wears) : null);
  return { idle: pick(IDLE_DAYS, (i) => isIdle(i, wears, today)), long: pick(YEAR_DAYS, (i) => daysUnworn(i, wears, today) >= YEAR_DAYS) };
};

/** 「98日ぶり」「1年2か月ぶり」。着た記録が無ければ空文字。 */
export const rested = (last, today = ymd()) => {
  if (!last) return '';
  const n = daysBetween(last, today);
  if (n < YEAR_DAYS) return `${n}日ぶり`;
  const months = Math.floor((n % YEAR_DAYS) / 30.4);
  return `${Math.floor(n / YEAR_DAYS)}年${months ? `${months}か月` : ''}ぶり`;
};

// --- 着た回数 ---------------------------------------------------------------
/** 月ごとの着た回数と日数。12 か月まで。記録を始める前の月は、0 回とはかぎらないので出さない。 */
export const monthsKept = (logs, today = ymd()) => {
  const list = monthlyWears(logs, 12, today);
  if (logs.some((l) => l.date < list[0].month)) return list;
  const from = list.findIndex((m) => m.days);
  return from < 0 ? [] : list.slice(from);
};

/**
 * よく着た順。days を渡すと、その日数の間に着た回数で数える。
 * そのときは、登録する前に着た回数（いつのことか分からない）を入れない。
 */
export const ranking = (items, wears, { days = 0, today = ymd() } = {}) => {
  const count = (w) => (!w ? 0 : days ? w.dates.filter((d) => daysBetween(d, today) < days).length : w.count);
  const last = (x) => wears.get(x.item.id).last;
  return items.map((item) => ({ item, count: count(wears.get(item.id)) })).filter((x) => x.count)
    .sort((a, b) => b.count - a.count || (last(a) < last(b) ? 1 : last(a) > last(b) ? -1 : 0));
};

// --- 1 回あたり --------------------------------------------------------------
/**
 * 1 回あたりが分かる服を、安い順に。{ item, count, cost, next }。next は、次に 1 回着たあとの値。
 * もらった服（0 円）は、何回着ても変わらないので入れない。
 */
export const byCost = (items, wears) => items.filter((i) => i.price && wearCount(wears, i.id))
  .map((item) => { const count = wearCount(wears, item.id); return { item, count, cost: costPerWear(item, wears), next: Math.round(item.price / (count + 1)) }; })
  .sort((a, b) => a.item.price / a.count - b.item.price / b.count);

/** 並びの両はしから n 個ずつ。少ないときは、同じ服が両方に出ないように減らす。 */
export const bothEnds = (list, n) => {
  const k = Math.min(n, Math.floor(list.length / 2));
  return { low: list.slice(0, k), high: list.slice(list.length - k).reverse() };
};

/** 真ん中の値。平均だと、1 着の高い服に引っぱられる。 */
export const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

// --- 内わけ -----------------------------------------------------------------
/**
 * 持っている服の内わけ。kind は 'category' | 'color' | 'seasons'。{ name, count, idle }。
 * 数の多い順。季節だけは、春夏秋冬の順。値が空のものは、最後に NONE としてまとめる。
 * 「白」と「ホワイト」はまとめない。押した先の一覧は、入っている名前でしぼるので、数が合わなくなる。
 */
export const breakdown = (items, kind, idle = null) => {
  const resting = new Set((idle || []).map((i) => i.id));
  const rows = new Map();
  for (const i of items) {
    const names = [i[kind]].flat().filter(Boolean);
    for (const name of names.length ? names : [NONE]) {
      const row = rows.get(name) || { name, count: 0, idle: 0 };
      rows.set(name, { ...row, count: row.count + 1, idle: row.idle + (resting.has(i.id) ? 1 : 0) });
    }
  }
  const place = (r) => (r.name === NONE ? Infinity : kind === 'seasons' ? SEASONS.indexOf(r.name) : 0);
  return [...rows.values()].sort((a, b) => (place(a) === place(b) ? b.count - a.count : place(a) - place(b)));
};

/** 着ていない服が、いちばんたまっている所。3 着か 3 分の 1 に届かなければ、言うほどではないので null。 */
export const mostIdle = (rows) => rows.filter((r) => r.name !== NONE && r.idle >= 3 && r.idle * 3 >= r.count)
  .sort((a, b) => b.idle - a.idle || a.count - b.count)[0] || null;

export const percent = (n, total) => { const p = (n / total) * 100; return p > 0 && p < 1 ? '1%未満' : `${Math.round(p)}%`; };

// --- お金 -------------------------------------------------------------------
/**
 * これまでに使った金額。手放した服も入れる（手放しても、払ったお金は変わらない）。値段の無い服は数えない。
 * years と categories は { name, total, count }。どちらも、足すと total になる。
 */
export const spending = (items) => {
  const priced = items.filter((i) => i.price !== null);
  const sum = (list) => list.reduce((n, i) => n + i.price, 0);
  const row = (name, list) => ({ name, total: sum(list), count: list.length });
  const noYear = priced.filter((i) => !i.purchaseYear);
  const names = [...new Set(priced.map((i) => i.category))];
  return {
    count: priced.length, total: sum(priced), kept: sum(priced.filter((i) => !i.disposedAt)), gone: sum(priced.filter((i) => i.disposedAt)),
    years: [...moneyByYear(priced).map((y) => ({ name: `${y.year}年`, total: y.total, count: y.count })), ...(noYear.length ? [row('買った年が分からない', noYear)] : [])],
    categories: names.map((c) => row(c || NONE, priced.filter((i) => i.category === c))).sort((a, b) => (a.name === NONE) - (b.name === NONE) || b.total - a.total),
  };
};

// --- きょうの一言 -------------------------------------------------------------
/** 1 回あたりがこの金額を下回ったら、知らせる。 */
const STEPS = [10000, 5000, 3000, 2000, 1000, 500, 300, 200, 100, 50];
/** この 1 週間に着て、1 回あたりが区切りの金額を下回った服。いちばん大きな区切りのもの。 */
const steppedDown = (costs, wears, today) => costs.map((c) => {
  const before = c.count - wears.get(c.item.id).dates.filter((d) => daysBetween(d, today) < 7).length;
  return { ...c, step: before > 0 ? STEPS.find((s) => c.item.price / before > s && c.item.price / c.count <= s) || 0 : 0 };
}).filter((c) => c.step).sort((a, b) => b.step - a.step)[0];

/** いまの季節に着られる服か。季節の入っていない服は、いつでも着られるものとする。 */
export const inSeason = (item, today = ymd()) => !item.seasons.length || item.seasons.includes(seasonNow(fromYmd(today)));

/** いま着られて、1 回着るだけで、1 回あたりがいちばん下がる服。 */
const bestToWear = (costs, today) => costs.filter(({ item, cost, next }) => isAtHand(item) && inSeason(item, today) && cost - next >= 500)
  .sort((a, b) => (b.cost - b.next) - (a.cost - a.next))[0];

/**
 * いちばん上に出す一言。{ text, note, label, route } か { text, note, label, query }。
 * 記録が止まっているときは、まずそれを。下の数字が、どれも正しくなくなるため。
 * ほかは、言えることの中から日替わりで。毎日同じ文だと、読まれなくなる。
 */
export const headline = ({ today, active, logs, wears, wishes, idle, costs }) => {
  const last = logs.reduce((a, l) => (l.date > a ? l.date : a), '');
  const record = { tab: 'calendar', view: 'main', date: today, pick: true };
  if (!last) return { text: '着た日を記録すると、よく着る服や、1回あたりの金額が分かります', note: 'カレンダーで、着た服を選ぶだけです。', label: 'きょう着た服を記録する', route: record };
  if (daysBetween(last, today) >= GAP_DAYS) return { text: `着た服の記録が、${ago(last, today)}で止まっています`, note: '覚えている日だけでも入れると、下の数字が正しくなります。', label: '着た服を記録する', route: record };

  const resting = { idle: true, sort: 'worn_long_ago' };
  const many = idle && mostIdle(breakdown(active, 'category', idle));
  const step = steppedDown(costs, wears, today);
  const best = bestToWear(costs, today);
  const skipped = saved(wishes);
  const sofar = ({ item, count }) => `${yen(item.price)}の服を、これまでに${item.wornBefore ? '約' : ''}${count}回着ました。`;
  const list = [
    idle?.length > 0 && { text: `しばらく着ていない服が${idle.length}着あります`, note: 'いまの季節の服で、3か月以上着ていないものです。', label: 'どの服か見る', query: resting },
    best && { text: `「${best.item.name}」は、次に着ると1回あたりが${yen(best.cost)}から${yen(best.next)}に下がります`, note: sofar(best), label: 'この服でコーデを考える', route: { view: 'stylist', base: best.item.id } },
    many && { text: `${many.name}は${many.count}着のうち${many.idle}着を、しばらく着ていません`, note: '似た服を買う前に、持っている服を見てみませんか。', label: `その${many.idle}着を見る`, query: { ...resting, category: many.name } },
    step && { text: `「${step.item.name}」は、1回あたり${yen(step.cost)}まで下がりました`, note: sofar(step), label: 'この服を見る', route: { view: 'detail', id: step.item.id } },
    skipped.total > 0 && { text: `買うのを見送って、${yen(skipped.total)}を使わずにすみました`, note: `考え中に入れてから見送った服は、${skipped.count}着です。`, label: '考え中の服を見る', route: { view: 'wishes' } },
  ].filter(Boolean);

  // 次にすることへつながらない文は、ほかに言えることが少ないときだけ混ぜる。
  if (list.length < 3) {
    const [before, now] = monthlyWears(logs, 2, today).map((m) => m.days);
    const next = last === today ? { label: 'カレンダーを見る', route: { tab: 'calendar', view: 'main' } } : { label: 'きょう着た服を記録する', route: record };
    if (now >= 5) list.push({ text: `今月は${now}日、着た服を記録しました`, note: before > 0 ? `先月は${before}日でした。` : '', ...next });
    if (idle?.length === 0) list.push({ text: 'いまの季節の服に、3か月以上着ていないものはありません', note: '手持ちの服を、よく使えています。', ...next });
    if (!list.length) list.push({ text: `着た服の記録は、いま${new Set(logs.map((l) => l.date)).size}日ぶんです`, note: '続けると、しばらく着ていない服や、よく着る服が分かってきます。', ...next });
  }
  return list[daysBetween('2020-01-01', today) % list.length];
};

/** ダッシュボードに出すものを、ひとまとめに。closet は useCloset() の値。 */
export const summary = ({ today, items, active, wearLogs, wears, wishes }) => {
  const logs = wearLogs.filter((l) => l.date <= today);   // 先の日付は「着る予定」
  const { idle, long } = unworn(active, logs, wears, today);
  const costs = byCost(active, wears);
  const counts = active.map((i) => wearCount(wears, i.id)).filter(Boolean);
  const [lastMonth, thisMonth] = monthlyWears(logs, 2, today).map((m) => m.days);
  return {
    idle, long, costs, thisMonth, lastMonth,
    wearable: active.filter((i) => inSeason(i, today)).length,
    often: counts.length >= MIN_WORN && Math.max(...counts) > 1,
    middle: costs.length >= MIN_WORN ? median(costs.map((c) => c.cost)) : null,
    months: monthsKept(logs, today),
    money: spending(items),
    unpriced: active.filter((i) => i.price === null).length,
    skipped: saved(wishes),
    line: headline({ today, active, logs, wears, wishes, idle, costs }),
  };
};
