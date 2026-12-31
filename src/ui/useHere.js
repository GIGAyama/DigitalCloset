import { useEffect, useRef } from 'react';

/**
 * まだこの画面にいるか（here.current）。
 * 保存を待つ間に、端末の「戻る」で離れていることがある。そのあとで back() や go() をすると、もう 1 つ余計に動いてしまう。
 */
export const useHere = () => {
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return here;
};
