import { shiftDays } from '../../lib/date.js';

/** 端末に残す、小さな値。使えない設定の端末では、覚えないだけにして、画面は動かす。 */
const PREFIX = 'giga_closet_';
export const recall = (name) => { try { return localStorage.getItem(PREFIX + name) || ''; } catch { return ''; } };
export const keep = (name, value) => { try { localStorage.setItem(PREFIX + name, value); } catch { /* 次に開いたときに、はじめの形に戻るだけ */ } };

/** 服の数の控え { n, date }。端末に服の記録を消されたことに、気づくために使う。 */
export const recallCount = () => {
  try {
    const { n, date } = JSON.parse(recall('count')) || {};
    return n > 0 && /^\d{4}-\d\d-\d\d$/.test(date) ? { n, date } : null;
  } catch { return null; }
};
export const keepCount = (n, date) => keep('count', JSON.stringify({ n, date }));

const EVENING = 18;
/** 夜か。夜は、もう着たあとなので、あしたの分をすすめる。 */
export const isEvening = () => new Date().getHours() >= EVENING;
/**
 * 一覧の上に、どの日のおすすめを出すか。出さないなら空文字。その日の服がもう決まっていれば、出さない。
 * picks … 'off' なら、いつも出さない（設定） / picks_closed … 閉じた日。その日のうちは出さない
 */
export const pickDay = ({ active, wearLogs, today }) => {
  const date = isEvening() ? shiftDays(today, 1) : today;
  const off = active.length < 2 || recall('picks') === 'off' || recall('picks_closed') === today;
  return off || wearLogs.some((l) => l.date === date) ? '' : date;
};
/** おすすめの囲み。中身が届く前から、同じ高さの場所を取っておく。あとから出ると、下の服が動いて、押しまちがえる。 */
export const PICKS_BOX = 'basis-full min-w-0 min-h-[14.875rem] min-[520px]:min-h-[11.875rem] md:min-h-[10.625rem] lg:min-h-[8.625rem] short:!min-h-[9.125rem] rounded-2xl bg-white border border-gray-100 shadow-sm';
