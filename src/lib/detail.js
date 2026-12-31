/**
 * 服の詳細と、手放した服の画面で使う計算。
 */
import { ymd } from './date.js';
import { wornByDay } from './days.js';
import { filterItems, sortItems, wearCount } from './items.js';

/** 選べる、手放し方。選ばなくてもよい。 */
export const HOWS = ['売った', '譲った', '寄付した', '捨てた'];

/** 2026年11月21日。何年もたってから見返すものなので、いつも年を付ける。 */
export const fullDate = (time) => { const d = new Date(time); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };

/**
 * その服の記録を、日ごとにまとめる。{ planned … 着る予定（近い順）, worn … 着た日（新しい順） }
 *   1 日ぶんは { date, logs … その日の記録そのもの, others … いっしょに記録した服の ID }
 * 同じ日に 2 回記録してあっても 1 日と数え、消すときは 2 つとも消せるように logs にまとめておく。
 */
export const daysOf = (id, wearLogs, today = ymd()) => {
  const byDay = wornByDay(wearLogs);
  const mine = new Map();
  for (const l of wearLogs) if (l.itemId === id) mine.set(l.date, [...(mine.get(l.date) || []), l]);
  const list = [...mine].map(([date, logs]) => ({ date, logs, others: byDay.get(date).filter((x) => x !== id) })).sort((a, b) => (a.date < b.date ? 1 : -1));
  return { planned: list.filter((d) => d.date > today).reverse(), worn: list.filter((d) => d.date <= today) };
};

/**
 * 一覧のいまの並び（しぼりこみと並べかえ）での、服の ID。
 * 詳細を開いたときに 1 度だけ作り、「次の服」へ進んでいる間は、作り直さない。
 * 「長く着ていない順」で見ながら着たことを記録すると、並びが変わって、次の服へ進めなくなるため。
 */
export const orderOf = ({ active, query, wears, today }) => sortItems(filterItems(active, query, wears, today), query.sort, wears).map((i) => i.id);

/** 並びの中の、いまの場所。{ at … 何番目か, total, prev, next }。並びに無い服なら null。 */
export const placeIn = (order, id) => {
  const n = order.indexOf(id);
  return n < 0 ? null : { at: n + 1, total: order.length, prev: order[n - 1], next: order[n + 1] };
};

/**
 * 記録ごと消すと、いっしょに無くなるもの。消す前の窓に書く。
 * 分け方は closet.jsx の removeItem と同じ（残りが 1 着になるコーデは消える）。
 * 「合わない」の印だけのもの（hidden）は、本人には見えていないので数えない。
 */
export const lostWith = (id, { wearLogs, coords, today = ymd() }) => {
  const { planned, worn } = daysOf(id, wearLogs, today);
  const hit = coords.filter((c) => !c.hidden && c.itemIds.includes(id));
  return { worn: worn.length, planned: planned.length, coordsCut: hit.filter((c) => c.itemIds.length > 2).length, coordsLost: hit.filter((c) => c.itemIds.length <= 2).length };
};

/** 手放した服のまとめ。priced … 値段の分かる服の数（total は、その分だけの合計）。 */
export const goneTotals = (items, wears) => {
  const priced = items.filter((i) => i.price !== null);
  return { count: items.length, priced: priced.length, total: priced.reduce((n, i) => n + i.price, 0), wears: items.reduce((n, i) => n + wearCount(wears, i.id), 0) };
};

/** 手放した年ごとに分ける。items は、手放したのが新しい順に並んでいるもの。 */
export const byGoneYear = (items) => {
  const map = new Map();
  for (const i of items) { const y = new Date(i.disposedAt).getFullYear(); map.set(y, [...(map.get(y) || []), i]); }
  return [...map].map(([year, list]) => ({ year, items: list }));
};
