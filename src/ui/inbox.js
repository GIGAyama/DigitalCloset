import { useEffect, useRef } from 'react';

/**
 * 写真の受け渡し。貼りつけた写真・画面に落とした写真を、いま開いている画面に届ける。
 * 受けとる画面が無ければ取っておき、次に受けとる画面が開いたときに渡す。
 */
let waiting = [];
const takers = [];

/** 届ける。受けとる画面が開いていれば true。 */
export const deliver = (files) => {
  const taker = takers[takers.length - 1];
  if (taker) taker.current(files); else waiting = files;
  return Boolean(taker);
};

/** 次に開く画面に渡す。いまの画面が写真を受けとる画面でも、そこへは届けない。このあとすぐ go() で画面を開く。 */
export const leave = (files) => { waiting = files; };

/** 取っておいた写真を捨てる。画面を開くのをやめたとき。残すと、あとで開いた別の画面に、いきなり入る。 */
export const forget = () => { waiting = []; };

/** 写真を受けとる。fn には File の並びが届く。画面が開いている間だけ効く。 */
export const useInbox = (fn) => {
  const taker = useRef(fn);
  taker.current = fn;
  useEffect(() => {
    takers.push(taker);
    if (waiting.length) { const files = waiting; waiting = []; taker.current(files); }
    return () => { takers.splice(takers.indexOf(taker), 1); };
  }, []);
};
