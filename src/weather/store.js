/**
 * 天気予報の都市と、取ってきた予報の置き場所。どの画面からも useWeather() で使う。
 *
 * ⚠️ 外へ出るのは、都市を選んであるときに、ここから予報を取りに行く 1 本だけ（forecast.js）。
 *    選んでいなければ、このアプリは外へ何も送らない。
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ymd } from '../lib/date.js';
import { dayWeather, forecastUrl, readForecast } from './forecast.js';

const PLACE = 'giga_closet_place';         // { pref, name, lat, lng }
const FORECAST = 'giga_closet_forecast';   // { lat, lng, at 取ってきた時刻, days }
const HOUR = 3600_000;
const OLD_MS = 3 * HOUR;        // これより前の予報は、取り直す
const WAIT_MS = 10_000;
const PATIENT_MS = 2500;        // 前の予報があるときに、新しい予報を待つ長さ。過ぎたら、前の予報で見せる
const AGAIN_MS = 5 * 60_000;    // うまくいかなかったあと、ひとりでに取り直すまでの長さ

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* 覚えられなくても、開いている間は使える */ } };
const same = (a, b) => Boolean(a && b) && a.lat === b.lat && a.lng === b.lng;
const recall = () => {
  const place = read(PLACE);
  if (typeof place?.name !== 'string' || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return { place: null, forecast: null };
  const forecast = read(FORECAST);
  return { place, forecast: same(forecast, place) && forecast.days && Number.isFinite(forecast.at) ? forecast : null };
};

// busy … 取りに行っている / patient … まだ待たせてよい / failed … '' | 'offline' 圏外 | 'blocked' 取れなかった
let state = { ...recall(), busy: false, patient: false, failed: '' };
let turn = 0;
let failedAt = 0;
const watchers = new Set();
const set = (patch) => { state = { ...state, ...patch }; watchers.forEach((fn) => fn()); };
export const weatherNow = () => state;

/** 取り直すころか。新しいものがあるか、うまくいかなかったばかりなら、まだ行かない。 */
const isDue = ({ forecast }, now = Date.now()) => {
  const age = forecast ? now - forecast.at : Infinity;
  return !(age >= 0 && age < OLD_MS && forecast.days[ymd()]) && now - failedAt >= AGAIN_MS;
};

const load = async (place) => {
  if (navigator.onLine === false) { set({ failed: 'offline' }); return; }
  turn += 1;
  const mine = turn;
  const stop = new AbortController();
  const timers = [setTimeout(() => stop.abort(), WAIT_MS), setTimeout(() => { if (turn === mine) set({ patient: false }); }, PATIENT_MS)];
  set({ busy: true, patient: true, failed: '' });
  try {
    const res = await fetch(forecastUrl(place), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: stop.signal });
    if (!res.ok) throw new Error(`天気予報の返事が ${res.status} でした`);
    const days = readForecast(await res.json());
    if (turn !== mine) return;   // 待っている間に、都市が変わった
    const next = { lat: place.lat, lng: place.lng, at: Date.now(), days };
    write(FORECAST, next);
    failedAt = 0;
    set({ forecast: next, busy: false });
  } catch (err) {
    if (turn !== mine) return;
    console.warn('天気予報を取れませんでした', err);
    failedAt = Date.now();
    set({ busy: false, failed: navigator.onLine === false ? 'offline' : 'blocked' });
  } finally {
    timers.forEach(clearTimeout);
  }
};
let loading = Promise.resolve();
/** 予報を取りに行く。まだ行くころでなければ、何もしない。取りに行っている途中なら、それを待つ。force … 押して頼まれたとき */
export const loadForecast = (force = false) => {
  const { place, busy } = state;
  if (!busy) loading = place && (force || isDue(state)) ? load(place) : Promise.resolve();
  return loading;
};

/** 都市を決める。null なら、天気予報を使うのをやめて、都市も予報も端末から消す。 */
export const setPlace = (place) => {
  turn += 1;
  failedAt = 0;
  write(PLACE, place);
  const forecast = same(state.forecast, place) ? state.forecast : null;
  if (!forecast) write(FORECAST, null);
  set({ place, forecast, busy: false, failed: '' });
  return loadForecast();
};

// 開いたままにしておいても古くならないよう、画面に戻ったときと、つながったときに見直す。ほかのタブで都市を変えたときも合わせる。
const onShow = () => { if (document.visibilityState === 'visible') loadForecast(); };
const onLine = () => loadForecast(state.failed !== '');
const onOther = (e) => { if (e.key === PLACE || e.key === FORECAST || e.key === null) set(recall()); };
const subscribe = (fn) => {
  if (!watchers.size) { document.addEventListener('visibilitychange', onShow); window.addEventListener('online', onLine); window.addEventListener('storage', onOther); }
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
    if (!watchers.size) { document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', onLine); window.removeEventListener('storage', onOther); }
  };
};

// きょうの分は、いまより後の雨だけを数える。
const hourOf = (date) => (date === ymd() ? new Date().getHours() : 0);

/** その日の予報を { name 都市, day } で返す。相談の答えのように、画面の外で 1 度だけ使うとき。古ければ取りに行くが、長くは待たない。無ければ null。 */
export const forecastOn = async (date) => {
  await Promise.race([loadForecast(), new Promise((r) => { setTimeout(r, PATIENT_MS); })]);
  const raw = state.forecast?.days[date];
  return raw ? { name: state.place.name, day: dayWeather(raw, hourOf(date)) } : null;
};

/**
 * その日の天気。
 *   place  … 選んである都市。まだなら null
 *   status … 'none' 都市を選んでいない（か、7 日より先の日） / 'loading' 待っている / 'ready' ある / 'failed' 取れなかった
 *   day    … dayWeather() のまとめ。無ければ null / at … その予報を取ってきた時刻
 *   failed … 取れなかったわけ（'offline' か 'blocked'）。前の予報を見せているときも入る / retry() … もう一度取りに行く
 */
export const useWeather = (date) => {
  const now = useSyncExternalStore(subscribe, weatherNow);
  const { place, forecast, busy, patient, failed } = now;
  const today = ymd();
  useEffect(() => { loadForecast(); }, [today]);
  const hour = hourOf(date);   // 1 時間たつごとに、まとめ直す
  const raw = forecast?.days[date];
  const day = useMemo(() => (raw ? dayWeather(raw, hour) : null), [raw, hour]);
  // 古い予報で 1 度見せてから入れかえると、ちらつく。これから取りに行くときも、待っていることにする。
  const waiting = busy ? patient || !day : !failed && isDue(now);
  const status = !place ? 'none' : waiting ? 'loading' : day ? 'ready' : failed ? 'failed' : 'none';
  return { place, status, day: status === 'ready' ? day : null, at: forecast?.at || 0, failed, busy, retry: () => loadForecast(true) };
};
