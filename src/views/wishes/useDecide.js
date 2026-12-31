import { useMemo } from 'react';
import { useCloset } from '../../closet.jsx';
import { jpDate, ymd } from '../../lib/date.js';
import { askDay } from '../../lib/deciding.js';
import { yen } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { useToast } from '../../ui/toast.jsx';

/** 聞く日の書き方。「1月7日（木）」。いつも 1 週間のうちなので、年をまたいでも年は付けない。 */
export const dayOf = (time) => { const day = ymd(new Date(time)); return jpDate(day, day); };
const skippedText = (w) => (w.price ? `見送りました。${yen(w.price)}使わずにすみました` : '見送りました');

/**
 * 買うか迷っている服を、どうするか。AI相談室と、考え中の服で使う。
 * wish は、もう入れてあるもの（一覧のもの）でも、これから入れるもの（{ id, imageUrl, name, … }）でもよい。
 * どれも、できたら true を返す。
 *   quiet … 知らせを出さない。AI相談室では、押した所に結果と「元に戻す」が出るので、重ねない
 */
export const useDecide = ({ quiet = false } = {}) => {
  const { wishes, saveWish, removeWish } = useCloset();
  const { go } = useNav();
  const showToast = useToast();
  return useMemo(() => {
    const put = async (wish, patch, say) => {
      const old = wishes.find((w) => w.id === wish.id);
      const w = await saveWish({ ...wish, ...patch });
      if (w && say && !quiet) showToast(say(w), 'success', { action: { label: '元に戻す', run: () => (old ? saveWish(old) : removeWish(w.id)) } });
      return Boolean(w);
    };
    const thinking = () => ({ state: 'thinking', closedAt: 0, askAt: askDay() });
    return {
      wait: (wish) => put(wish, thinking(), (w) => `${dayOf(w.askAt)}に、まだほしいかを聞きます`),
      skip: (wish) => put(wish, { state: 'skipped', closedAt: Date.now() }, skippedText),
      /** 考え中に入れてから、登録の画面へ。登録をやめて戻っても、考え中に残る。 */
      buy: async (wish) => {
        const ok = wishes.some((w) => w.id === wish.id) || await put(wish, thinking());
        if (ok) go({ view: 'add', wish: wish.id });
        return ok;
      },
      remove: async (wish) => {
        const undo = await removeWish(wish.id);
        if (undo) showToast(`「${wish.name}」を消しました`, 'success', { action: { label: '元に戻す', run: undo } });
        return Boolean(undo);
      },
    };
  }, [wishes, saveWish, removeWish, go, showToast, quiet]);
};
