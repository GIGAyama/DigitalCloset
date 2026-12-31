/**
 * 日ごとの記録に関わる計算。その日に着た服・行事・暑さ寒さ。
 */
import { daysBetween, ymd } from './date.js';

/** 行事のはじめの候補。使ったものは、その人の順で前に出す。 */
export const EVENTS = ['仕事', '授業参観', '懇談会', '式典', '出張', '会食', 'お出かけ', '旅行'];
/** その日の服の感想。[残す値, 見せる文字] */
export const FEELS = [['cold', '寒かった'], ['ok', 'ちょうどよかった'], ['hot', '暑かった']];
export const feelText = (v) => FEELS.find(([k]) => k === v)?.[1] || '';

const text = (v) => (typeof v === 'string' ? v : '');
export const tidyNote = (raw) => ({
  date: raw.date,
  events: Array.isArray(raw.events) ? [...new Set(raw.events.filter((e) => typeof e === 'string' && e.trim()).map((e) => e.trim()))] : [],
  feel: feelText(raw.feel) ? raw.feel : '',
  memo: text(raw.memo),
  updatedAt: Number(raw.updatedAt) || 0,
});
export const isEmptyNote = (n) => !n || (!n.events.length && !n.feel && !n.memo.trim());

/** 日付 → その日の服の ID（記録した順）。 */
export const wornByDay = (logs) => {
  const map = new Map();
  for (const l of logs) {
    if (!map.has(l.date)) map.set(l.date, []);
    if (!map.get(l.date).includes(l.itemId)) map.get(l.date).push(l.itemId);
  }
  return map;
};

/** 使ったことのある行事を、多い順に。そのあとに、はじめの候補を続ける。 */
export const eventChoices = (notes) => {
  const count = new Map();
  for (const n of notes) for (const e of n.events) count.set(e, (count.get(e) || 0) + 1);
  return [...new Set([...[...count.keys()].sort((a, b) => count.get(b) - count.get(a)), ...EVENTS])];
};

/** 同じ行事があった、前のいちばん近い日。{ date, itemIds }。無ければ null。 */
export const lastTime = (event, date, notes, byDay) => {
  const hit = notes.filter((n) => n.date < date && n.events.includes(event) && byDay.has(n.date)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return hit ? { date: hit.date, itemIds: byDay.get(hit.date) } : null;
};

/** 去年の今ごろ（前後 within 日）に着ていた服。同じ日に近い順。 */
export const lastYear = (byDay, today = ymd(), within = 7) => {
  const [y, m, d] = today.split('-').map(Number);
  const same = ymd(new Date(y - 1, m - 1, d));
  const far = (date) => Math.abs(daysBetween(same, date));
  return [...byDay].filter(([date]) => far(date) <= within).sort((a, b) => far(a[0]) - far(b[0]) || (a[0] < b[0] ? 1 : -1)).map(([date, itemIds]) => ({ date, itemIds }));
};
