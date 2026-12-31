import { useState } from 'react';
import { useCloset } from '../closet.jsx';
import { ago } from '../lib/date.js';
import { sameSet } from '../lib/items.js';
import { useNav } from '../nav.jsx';
import { useToast } from './toast.jsx';
import { useActions } from './useActions.js';

/**
 * AI が選んだ 1 組を「着る」「保存する」。大きいカード（OutfitCard）と、一覧の上の小さい 3 案で、同じはたらきにする。
 *   when  … 「きょう」「あした」 / isToday … きょうの分か
 *   worn  … その日の記録（先の日なら予定）に、もう入っているか / wear() … 入れる。できたら true
 *   saved … 保存してあるコーデ。無ければ undefined / save() … 保存する / busy … 保存しているところか / open() … 保存したコーデを開く
 */
export const useOutfit = ({ itemIds, reason, memo = reason, date }) => {
  const { coords, wearLogs, today, saveCoord } = useCloset();
  const { go } = useNav();
  const { wear } = useActions();
  const showToast = useToast();
  const [busy, setBusy] = useState(false);
  const day = date || today;
  const saved = coords.find((c) => !c.hidden && sameSet(c.itemIds, itemIds));
  const open = (id) => go({ view: 'coordEdit', id });
  return {
    when: ago(day, today), isToday: day === today, busy, saved,
    worn: itemIds.every((id) => wearLogs.some((l) => l.date === day && l.itemId === id)),
    wear: () => wear(itemIds, day),
    open: () => open(saved.id),
    save: async () => {
      setBusy(true);
      const c = await saveCoord({ itemIds, reason: memo });
      setBusy(false);
      if (c) showToast('自分のコーデに保存しました', 'success', { action: { label: '名前を付ける', run: () => open(c.id) } });
    },
  };
};
