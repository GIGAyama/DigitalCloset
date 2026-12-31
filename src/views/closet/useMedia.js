import { useCallback, useSyncExternalStore } from 'react';

// 並べかえなどの道具を、さがす欄と同じ行に置ける画面 / しぼりこみの帯を、折り返して全部見せる画面。
// どちらも、横向きのスマホ（高さが無い）はのぞく。
export const WIDE = '(min-width: 1024px) and (min-height: 481px)';
export const ROOMY = '(min-width: 640px) and (min-height: 481px)';
// 横向きのスマホのうち、さがす欄のとなりに、きょうの帯も並ぶ幅のあるもの。
export const LOW = '(orientation: landscape) and (max-height: 480px) and (min-width: 780px)';

/** 画面の大きさなどが、その条件に合っているか。向きを変えたときも、すぐ変わる。 */
export const useMedia = (query) => useSyncExternalStore(
  useCallback((tell) => { const m = matchMedia(query); m.addEventListener('change', tell); return () => m.removeEventListener('change', tell); }, [query]),
  () => matchMedia(query).matches,
);
