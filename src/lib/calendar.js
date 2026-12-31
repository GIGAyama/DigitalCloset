/**
 * カレンダーの計算。月の表・月の移り方・その日の服の並べ方・すぐ入れられる服の組。
 */
import { slotInText } from '../ai/catalog.js';
import { daysBetween, fromYmd, shiftDays, ymd } from './date.js';
import { lastTime, lastYear } from './days.js';
import { isAtHand, seasonNow, wearCount } from './items.js';

const two = (n) => String(n).padStart(2, '0');

// --- 月 ---------------------------------------------------------------------
/** 月は '2026-12' の形で持つ。 */
export const monthOf = (date) => date.slice(0, 7);
const split = (month) => month.split('-').map(Number);
const lastDay = (month) => { const [y, m] = split(month); return new Date(y, m, 0).getDate(); };
export const shiftMonth = (month, n) => { const [y, m] = split(month); return monthOf(ymd(new Date(y, m - 1 + n, 1))); };
export const jpMonth = (month) => { const [y, m] = split(month); return `${y}年${m}月`; };

/**
 * その月に移ったとき、どの日を選ぶか。いま選んでいるのと同じ日。無ければ月の終わり。今月なら、きょう。
 * 前の月の日を選んだままにすると、見えている月とちがう日に記録してしまう。
 */
export const dayIn = (month, date, today) => (month === monthOf(today) ? today : `${month}-${two(Math.min(Number(date.slice(8)), lastDay(month)))}`);

/** 月の表。{ blanks: 1 日の前の空き, days: 日付の並び, rest: 終わりの空き, weeks: 週の数 }。日曜から始まる。 */
export const monthDays = (month) => {
  const days = Array.from({ length: lastDay(month) }, (_, n) => `${month}-${two(n + 1)}`);
  const blanks = fromYmd(days[0]).getDay();
  const weeks = Math.ceil((blanks + days.length) / 7);
  return { blanks, days, rest: weeks * 7 - blanks - days.length, weeks };
};

const STEPS = new Map([['ArrowLeft', -1], ['ArrowRight', 1], ['ArrowUp', -7], ['ArrowDown', 7]]);
/** 日の表でキーを押したとき、次に選ぶ日。関わりのないキーなら null。 */
export const dayByKey = (key, date, today) => {
  if (STEPS.has(key)) return shiftDays(date, STEPS.get(key));
  const month = monthOf(date);
  if (key === 'PageUp' || key === 'PageDown') return dayIn(shiftMonth(month, key === 'PageUp' ? -1 : 1), date, today);
  if (key !== 'Home' && key !== 'End') return null;
  // 週のはじめ・終わり。その月の外へは出ない。
  const edge = shiftDays(date, (key === 'End' ? 6 : 0) - fromYmd(date).getDay());
  return monthOf(edge) === month ? edge : `${month}-${key === 'End' ? two(lastDay(month)) : '01'}`;
};

/** その月に着た服の、日数とのべの着数。先の日付のもの（着る予定）は planDays に日数だけを数える。 */
export const monthSummary = (month, byDay, today) => {
  const sum = { days: 0, wears: 0, planDays: 0 };
  for (const [date, ids] of byDay) {
    if (monthOf(date) !== month) continue;
    if (date > today) sum.planDays += 1; else { sum.days += 1; sum.wears += ids.length; }
  }
  return sum;
};

// --- その日の服 -------------------------------------------------------------
const ORDER = ['dress', 'tops', 'outer', 'bottoms', 'shoes', 'bag', 'hat', 'acc'];
const ranks = new WeakMap();
const rankOf = (item) => {
  if (!ranks.has(item)) {
    const n = ORDER.indexOf(slotInText(item.category) || slotInText(item.name));
    ranks.set(item, n < 0 ? ORDER.length : n);
  }
  return ranks.get(item);
};
/** 着ていて目に入る服か。靴やかばんは、毎日同じでも気にならない。 */
export const isMain = (item) => rankOf(item) < ORDER.indexOf('shoes');

/**
 * 服の ID の並びを、服の並びにする。上に着るものから順に。
 * 月の表には先頭の 1 枚だけが出るので、その日の印象を決める服を前にする。
 */
export const dressed = (ids, byId) => (ids || []).map((id) => byId.get(id)).filter(Boolean).sort((a, b) => rankOf(a) - rankOf(b) || b.createdAt - a.createdAt);

export const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * 行事ごとの、前のいちばん近い同じ行事の日。[{ date, events, itemIds }]。新しい順。
 * 2 つの行事が同じ日にあったときは、1 つにまとめる。
 */
export const lastTimes = (events, date, notes, worn) => {
  const days = new Map();
  for (const event of events) {
    const hit = lastTime(event, date, notes, worn);
    if (hit) days.set(hit.date, { ...hit, events: [...(days.get(hit.date)?.events || []), event] });
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
};

const NEAR_DAYS = 7;
/**
 * 服を選ぶときに、すぐ入れられる組。[{ name, date, itemIds }]
 * 前の同じ行事・いちばん近い前の日・去年の今ごろの順。can(id) が false の服（手放した服など）は入れない。
 */
export const quickSets = ({ date, today, events, notes, worn, can }) => {
  const near = Array.from({ length: NEAR_DAYS }, (_, n) => shiftDays(date, -n - 1)).find((d) => worn.has(d));
  const nearName = near === today ? 'きょうの服' : near === shiftDays(today, -1) ? 'きのうの服' : near === shiftDays(date, -1) ? '前の日の服' : '前に着た服';
  const list = [
    ...lastTimes(events, date, notes, worn).map((past) => ({ ...past, name: `前の${past.events.join('・')}` })),
    ...(near ? [{ name: nearName, date: near, itemIds: worn.get(near) }] : []),
    ...lastYear(worn, date).slice(0, 1).map((past) => ({ ...past, name: '去年の今ごろ' })),
  ];
  // 同じ服の組が 2 つ並ぶと、片方を押したときに両方が選ばれて見える。先に出るほうだけを残す。
  return list.map(({ name, date: d, itemIds }) => ({ name, date: d, itemIds: itemIds.filter(can) }))
    .filter((s, n, all) => s.itemIds.length && all.findIndex((x) => sameSet(x.itemIds, s.itemIds)) === n);
};

// --- 選ぶ一覧の並び ----------------------------------------------------------
const byKeys = (keys) => (a, b) => { const [x, y] = [keys.get(a.id), keys.get(b.id)]; const n = x.findIndex((v, i) => v !== y[i]); return n < 0 ? 0 : x[n] - y[n]; };
const suits = (item, season) => !item.seasons.length || item.seasons.includes(season);

const AROUND = 45;
/**
 * 服を選ぶ一覧の並び。その日の季節の服と、その日のころに着ている服を前に。その中では、手元にあって、よく着ている順にする。
 * 季節だけで分けると、3 月 1 日になったとたん、きのうまで着ていた冬の服が、春の服ぜんぶの後ろへ回る。
 */
export const pickOrder = (items, wears, date) => {
  const season = seasonNow(fromYmd(date));
  const [from, to] = [shiftDays(date, -AROUND), shiftDays(date, AROUND)];
  const often = (i) => (wears.get(i.id)?.dates || []).filter((d) => d >= from && d <= to).length;
  return [...items].sort(byKeys(new Map(items.map((i) => {
    const n = often(i);
    return [i.id, [n || suits(i, season) ? 0 : 1, isAtHand(i) ? 0 : 1, -n, -wearCount(wears, i.id), -i.createdAt]];
  }))));
};

/** コーデを選ぶ一覧の並び。その日の季節に合うもの、★の多いもの、新しいものの順。 */
export const coordOrder = (coords, byId, date) => {
  const season = seasonNow(fromYmd(date));
  const fits = (c) => c.itemIds.every((id) => !byId.has(id) || suits(byId.get(id), season));
  return [...coords].sort(byKeys(new Map(coords.map((c) => [c.id, [fits(c) ? 0 : 1, -c.rating, -c.createdAt]]))));
};

// --- 日ごとに見る ------------------------------------------------------------
const weekStart = (date) => shiftDays(date, -fromYmd(date).getDay());
/** 日付を、日曜から始まる週ごとにまとめる。[{ from: 週のはじめの日, dates }]。どちらも新しい順。 */
export const byWeek = (dates) => {
  const map = new Map();
  for (const d of [...new Set(dates)].sort().reverse()) map.set(weekStart(d), [...(map.get(weekStart(d)) || []), d]);
  return [...map].map(([from, list]) => ({ from, dates: list }));
};
/** 「先週（12月20日〜26日）」のような、週の名前。 */
export const weekName = (from, today) => {
  const to = shiftDays(from, 6);
  const short = (s, base) => `${s.slice(0, 4) === base.slice(0, 4) ? '' : `${Number(s.slice(0, 4))}年`}${s.slice(0, 7) === base.slice(0, 7) && s !== from ? '' : `${Number(s.slice(5, 7))}月`}${Number(s.slice(8))}日`;
  const range = `${short(from, today)}〜${short(to, from)}`;
  const near = { 7: '先週', 0: '今週', '-7': '来週' }[daysBetween(from, weekStart(today))];
  return near ? `${near}（${range}）` : range;
};
