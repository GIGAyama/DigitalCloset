/**
 * 「きょうのおすすめ」で見せた組み合わせの控え。日にちごとに、端末に残す。
 * 着た記録が変わらなければ、いちばん点の高い組も変わらないので、控えないと、毎日同じ組から始まる。
 */
import { daysBetween } from '../../lib/date.js';

const KEY = 'giga_closet_shown';
const DAYS = 3;   // 1 日に 3 組ずつ見せるので、これより長く休ませると、服の少ない人では出すものが無くなる
const read = () => { try { const all = JSON.parse(localStorage.getItem(KEY)); return all && typeof all === 'object' ? all : {}; } catch { return {}; } };
const near = (d, date) => Math.abs(daysBetween(d, date)) <= DAYS;

/** date のほかの日（前後 3 日）に見せた組を、古い順に。[[服の ID]] */
export const shownNear = (date) => Object.entries(read()).sort().filter(([d, sets]) => d !== date && near(d, date) && Array.isArray(sets)).flatMap(([, sets]) => sets.filter(Array.isArray));
/** date に見せた組を足す。sets … [[服の ID]] */
export const rememberShown = (date, sets) => {
  const all = Object.fromEntries(Object.entries(read()).filter(([d]) => near(d, date)));
  const now = new Set(sets.map(String));
  const same = (Array.isArray(all[date]) ? all[date] : []).filter((x) => !now.has(String(x)));
  try { localStorage.setItem(KEY, JSON.stringify({ ...all, [date]: [...same, ...sets] })); } catch { /* 覚えられなくても、選ぶことはできる */ }
};
