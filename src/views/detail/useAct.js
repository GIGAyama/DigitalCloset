import { useCallback, useEffect, useRef, useState } from 'react';
import { shield } from '../../ui/press.js';

/**
 * 押すと、そのボタンや行が消える操作のための見はり。
 *   const act = useAct();
 *   act(() => removeWears(ids), '[data-log="2026-12-30"]', '[data-log-title]');
 * 1 つめは、できたときに true（や元に戻す関数）を返す操作。あとは、消えたあとにフォーカスを置く所（先に書いたものから探す）。
 * 行き先を決めないと、キーボードの人は、画面の先頭からやり直しになる。
 */
export const useAct = () => {
  const [next, setNext] = useState([]);
  const busy = useRef(false);
  useEffect(() => {
    // iPhone では、押してもボタンにフォーカスが付かず、画面の中身（main）に残っている。
    if (!next.length || !/^(BODY|MAIN)$/.test(document.activeElement?.tagName || 'BODY')) return;
    next.map((s) => document.querySelector(s)).find(Boolean)?.focus({ preventScroll: true });
  }, [next]);
  return useCallback(async (run, ...then) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (await run()) setNext(then.filter(Boolean));
    } finally {
      busy.current = false;
      shield();
    }
  }, []);
};
