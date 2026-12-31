import { useMemo } from 'react';
import { useCloset } from '../closet.jsx';
import { jpDate, ymd } from '../lib/date.js';
import { useToast } from './toast.jsx';

/**
 * いくつもの画面にある操作。どこで押しても、同じ文の知らせと「元に戻す」を出す。
 * どれも、できたら true を返す。できなかったときの知らせは、中で出してある。
 */
export const useActions = () => {
  const { byId, wearLogs, addWears, removeWears, patchItems } = useCloset();
  const showToast = useToast();
  return useMemo(() => {
    const undo = (run) => ({ action: { label: '元に戻す', run } });
    const count = (ids) => (ids.length > 1 ? `${ids.length}着を` : '');
    return {
      /** 着たことを記録する。date を省くと、きょう。先の日付なら、着る予定に入れる。 */
      wear: async (ids, date = ymd()) => {
        const today = ymd();
        const day = date === today ? 'きょう' : jpDate(date);
        // きょう着ると「洗濯中」などの印が外れる。元に戻すときに、いっしょに返す。
        const away = date === today ? ids.map((id) => byId.get(id)).filter((i) => i?.place).map(({ id, place }) => ({ id, place })) : [];
        const logs = await addWears(ids, date);
        if (!logs) return false;
        if (!logs.length) { showToast(`${day}は、もう${date > today ? '予定に入れて' : '記録して'}あります`); return false; }
        const text = date > today ? `${day}に着る予定に入れました` : `${day}${date === today ? '' : 'に'}着た服に記録しました`;
        showToast(`${count(logs)}${count(logs) && '、'}${text}`, 'success', undo(async () => { await removeWears(logs.map((l) => l.id)); if (away.length) await patchItems(away); }));
        return true;
      },
      /** 手放した服に移す。着た記録とコーデは残る。how … どうしたか（売った・譲った・捨てた）。 */
      dispose: async (ids, how = '') => {
        const back = await patchItems(ids.map((id) => ({ id, disposedAt: Date.now(), disposedHow: how })));
        if (!back) return false;
        // 着る予定は残さない。残すと、その日が来たときに、もう無い服を着たことになる。
        const plans = wearLogs.filter((l) => ids.includes(l.itemId) && l.date > ymd()).map((l) => l.id);
        const backPlans = plans.length > 0 && await removeWears(plans);
        showToast(`${count(ids)}手放した服に移しました`, 'success', undo(async () => { await back(); if (backPlans) await backPlans(); }));
        return true;
      },
      /** 手放した服から、クローゼットに戻す。 */
      restore: async (ids) => {
        const back = await patchItems(ids.map((id) => ({ id, disposedAt: null, disposedHow: '' })));
        if (!back) return false;
        showToast(`${count(ids)}クローゼットに戻しました`, 'success', undo(back));
        return true;
      },
    };
  }, [byId, wearLogs, addWears, removeWears, patchItems, showToast]);
};
