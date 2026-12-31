import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { suggest } from '../../ai/style.js';
import { useCloset } from '../../closet.jsx';
import { sceneOf } from '../../lib/coords.js';
import { NO_SITUATION, requestText } from '../../ui/Situation.jsx';
import { useWeather } from '../../weather/store.js';
import { rememberShown, shownNear } from './shown.js';
import { NO_ANSWERS, useAnswers } from './useAnswers.js';

// 日付 → { situation, answers }。クローゼットの一覧の上と、コーデのタブで、同じ 3 組を見せるために、画面の外に置く。
// 覚えておくのは、アプリを開いている間だけ。
let days = {};
const watchers = new Set();
const subscribe = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
const put = (date, patch) => { days = { ...days, [date]: { ...days[date], ...patch } }; watchers.forEach((fn) => fn()); };

/** 選び直すほど、天気が変わったか。1〜2 度のちがいでは変えない。見ていた 3 組が、予報を取り直すたびに入れかわってしまう。 */
const changed = (a, b) => !a !== !b || Boolean(a && b && (a.rain !== b.rain || a.snow !== b.snow || Math.abs(a.max - b.max) > 2 || Math.abs(a.low - b.low) > 2));

/**
 * その日に着るコーデを、天気予報に合わせて 3 組ずつ選ぶ。開くと、押さなくても出る。予報が無ければ、季節に合わせる。
 * 相談や写真の AI（ai.js）は大きいので、ここでは読まない。一覧を開くたびに使うので、服を選ぶ計算だけで済ませる。
 *   weather … useWeather() の返り値 / situation・change(場面) … どんな日か。変えると選び直す
 *   waiting … まだ見せるものが無く、選んでいるか、予報を待っている
 *   again() … はじめから / ほかは useAnswers() のとおり
 */
export const usePicks = (date) => {
  const closet = useCloset();
  const weather = useWeather(date);
  const { situation = { ...NO_SITUATION, scene: sceneOf(closet.noteOf(date)?.events || []) }, answers = NO_ANSWERS } = useSyncExternalStore(subscribe, () => days)[date] || {};
  const latest = useRef(closet);
  latest.current = closet;
  const setAnswers = useCallback((next) => put(date, { answers: typeof next === 'function' ? next(days[date]?.answers || NO_ANSWERS) : next }), [date]);
  const list = useAnswers(answers, setAnswers, (cond, before, count) => {
    const { items, coords, wears } = latest.current;
    const found = suggest({ request: requestText(cond.situation), weather: cond.weather, count, seen: before.map((o) => o.itemIds), past: shownNear(date), items, coords, wears, today: date });
    const outfits = found.map(({ itemIds, rows, reason, memo }) => ({ itemIds, rows, reason, memo }));
    if (outfits.length) rememberShown(date, outfits.map((o) => o.itemIds));
    return { outfits, note: found.note };
  });
  const { page, shown, broken } = list;
  const pending = weather.status === 'loading';
  // 予報を取り直している間に場面を変えたら、前の予報で選んでおく。
  const again = () => list.think({ situation, weather: pending ? page?.cond.weather || null : weather.day });

  // はじめの 3 組は、予報がそろってから選ぶ。見せていた服を手放したり、場面や天気が変わったりしたら、選び直す。
  const due = page ? broken || requestText(page.cond.situation) !== requestText(situation) || (!pending && changed(page.cond.weather, weather.day)) : !pending;
  const start = useRef(null);
  start.current = () => { if (due) again(); };
  useEffect(() => {
    if (!due) return undefined;
    // 選ぶ計算は、遅い端末では 0.2 秒ほどかかる。先に画面を描かせてから始める。
    let id = requestAnimationFrame(() => { id = setTimeout(() => start.current()); });
    return () => { cancelAnimationFrame(id); clearTimeout(id); };
  }, [due]);

  return { weather, situation, ...list, again, waiting: !shown.length && (pending || due), change: (next) => put(date, { situation: next }) };
};
