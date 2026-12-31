import { useEffect, useRef, useState } from 'react';

/**
 * アプリが裏へ回るときと、閉じられるときに、flush を呼ぶ。返り値は、やめる関数（useEffect からそのまま返せる）。
 *
 * ⚠️ メモリの少ない端末でタブが捨てられるときは pagehide も届かないので、画面が隠れた時点（visibilitychange）でも呼ぶ。
 *    beforeunload を使わないのは、iPhone の Safari が飛ばさないことがあるため。
 */
export const onLeave = (flush) => {
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onHide);
  };
};

/**
 * 打ちかけの入力を控えておき、画面を開き直したときに続きから始められるようにする。
 *
 * メモリの少ない Chromebook やスマホは、カメラなど別のアプリへ移ったすきにタブを捨てる。
 * 戻ってくると画面は読みこみ直しになり、入力していたものが消えてしまう。
 *
 * key … 画面ごとの名前 / value … 控える値（JSON にできるもの）/ when … 控える値があるか
 * 返り値は、前に控えたもの。無ければ null。
 */
export const useDraft = (key, value, when) => {
  const name = `giga_closet_draft_${key}`;
  const [draft] = useState(() => { try { return JSON.parse(sessionStorage.getItem(name)); } catch { return null; } });
  const now = useRef(null);
  now.current = when ? value : null;
  useEffect(() => {
    const stop = onLeave(() => {
      try {
        if (now.current) sessionStorage.setItem(name, JSON.stringify(now.current)); else sessionStorage.removeItem(name);
      } catch { /* 大きすぎて控えられなくても、いまの入力はそのまま続けられる */ }
    });
    return () => {
      stop();
      // ふつうに画面を離れたら、控えはもう要らない。
      try { sessionStorage.removeItem(name); } catch { /* 使えない設定の端末 */ }
    };
  }, [name]);
  return draft;
};
