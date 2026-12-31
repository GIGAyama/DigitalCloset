import { useRef } from 'react';

/**
 * 続けて 2 回押したときの、2 回目の見はり。
 *
 * 押したとたんに、その場所のものが入れかわることがある（次の画面・窓・知らせの「元に戻す」・くり上がった次の行）。
 * 2 回押すくせのある人や、手がふるえる人の 2 回目がそこに当たると、見てもいないものを押したことになる。
 * 「保存する」の 2 回目が下のタブに当たって別の画面へ移り、「きょう着た」の 2 回目が「元に戻す」に当たって、
 * 記録が気づかないうちに消えていた。
 *
 * すぐあとに、ほぼ同じ場所を押したのに、そこにあるものが変わっていたら、2 回目とみなして受けつけない。
 * 同じボタンを続けて押すこと（− ＋・次の服）と、離れた所をすばやく押すことは、じゃましない。
 */
const AGAIN = 400;   // 押して中身が変わってから、次に押しはじめるまでが、これより短ければ 2 回目とみなす（ミリ秒）
const PAUSE = 400;   // shield() のあと、受けつけない長さ（ミリ秒）
const NEAR = 32;     // 同じ場所とみなす広さ（px）

let press = null;                                          // いま押した所。まだ click になっていない
let last = { at: -AGAIN, x: 0, y: 0, el: null, nav: '' };   // 前に受けつけたもの。at は、指をはなした（click になった）とき
let until = 0;

const down = (e) => { press = { at: e.timeStamp, x: e.clientX, y: e.clientY }; };
const drop = () => { press = null; };
const click = (e) => {
  // キーボードで押したものと、label が中の欄に伝えたものには、押した所が無い。
  if (!press || !(e.target instanceof Element)) return;
  const { at, x, y } = press;
  press = null;
  const el = e.target.closest('button, a, label, input, select, textarea') || e.target;
  const nav = el.dataset.nav || '';
  // 画面ごと入れかわっても、同じ役目のボタンなら（詳細の「次の服」など）、続けて押せる。
  const changed = at - last.at < AGAIN && el !== last.el && !(nav && nav === last.nav);
  if (Math.hypot(x - last.x, y - last.y) < NEAR && (changed || at < until)) {
    last.at = e.timeStamp;
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  last = { at: e.timeStamp, x, y, el, nav };
};

/** 見はりを始める。アプリの枠（App.jsx）で 1 度だけ使う。返り値は、やめる関数。 */
export const watchPresses = () => {
  // 押したまま外へずらすと、click が来ないまま終わる。そのあとキーで押したものを、指で押したと取りちがえない。
  const list = [['pointerdown', down], ['pointercancel', drop], ['keydown', drop], ['click', click]];
  list.forEach(([type, fn]) => window.addEventListener(type, fn, true));
  return () => list.forEach(([type, fn]) => window.removeEventListener(type, fn, true));
};

/**
 * 少しの間、いま押した所をもう 1 度押しても受けつけない。
 * ボタンはそのままで、はたらきだけが変わるとき（「着た」→「取り消す」・消した行のあとに次の行が来る）に、
 * 操作のすぐあとで呼ぶ。ものが入れかわるときは、呼ばなくても見分けられる。
 */
export const shield = () => { until = performance.now() + PAUSE; };

/** 続けて 2 回押したときの、2 回目かどうかを返す。もう 1 度押すと元に戻るボタンで、2 回押す人が選べなくならないように。 */
export const useTwice = () => {
  const before = useRef(-PAUSE);
  return () => { const at = performance.now(); const twice = at - before.current < PAUSE; before.current = at; return twice; };
};
