/**
 * 日付の計算。
 *
 * ⚠️ 日付の文字列は、必ずこの端末の時刻で作る。toISOString() は世界標準時なので、
 *    日本の朝 9 時より前に開くと、前の日が「今日」になってしまう。
 */
const two = (n) => String(n).padStart(2, '0');

/** 2026-12-31 の形。着用記録の日付は、すべてこの形で持つ。 */
export const ymd = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

const parts = (s) => String(s).split('-').map(Number);
export const fromYmd = (s) => { const [y, m, d] = parts(s); return new Date(y, m - 1, d); };

/** a から b までの日数。夏時間のある地域でもずれないよう、世界標準時の 0 時どうしで引く。 */
export const daysBetween = (a, b) => {
  const day = (s) => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 86400000; };
  return Math.round(day(b) - day(a));
};

/** date から n 日ずらした日。 */
export const shiftDays = (s, n) => { const [y, m, d] = parts(s); return ymd(new Date(y, m - 1, d + n)); };

/** その日のある週の、はじめの日曜日。 */
export const weekStart = (s) => shiftDays(s, -fromYmd(s).getDay());

/** 「きのう」「3週間前」のような言い方。 */
export const ago = (s, today = ymd()) => {
  const n = daysBetween(s, today);
  if (n < 0) return n === -1 ? 'あした' : `${-n}日後`;
  if (n === 0) return 'きょう';
  if (n === 1) return 'きのう';
  if (n < 14) return `${n}日前`;
  if (n < 61) return `${Math.floor(n / 7)}週間前`;
  if (n < 365) return `${Math.floor(n / 30.4)}か月前`;
  return `${Math.floor(n / 365)}年前`;
};

/** 12月31日（木）。年がちがうときは、年も付ける。 */
export const jpDate = (s, today = ymd()) => {
  const d = fromYmd(s);
  const year = s.slice(0, 4) === today.slice(0, 4) ? '' : `${d.getFullYear()}年`;
  return `${year}${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`;
};

/** その時刻の年。購入年のはじめの値に使う。 */
export const yearOf = (time = Date.now()) => String(new Date(time).getFullYear());
