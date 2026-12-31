import { typing } from './shortcuts.js';

/**
 * キーボードで動かしているとき、フォーカスが見えない所へ移ったら、見える所まで送る。
 *
 * 消す・決めるなどで押したものが無くなると、となりや見出しへフォーカスを移している。そのとき画面は動かさない（preventScroll）。
 * 指やマウスの人は、動くと、次に押す所を見失うから。
 * キーボードの人は逆で、画面が動かないと、いまどこにいるのか分からなくなる。画面を拡大して使っていると、とくに起きやすい。
 * 上に貼りついた帯や、下の知らせの後ろに隠れたときも、同じように送る。
 */
const WAIT = 120;   // 位置が止まったかを確かめる間（ミリ秒）。画面がなめらかに送られている途中で、じゃまをしない

const seen = (el) => {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  return [[(left + right) / 2, (top + bottom) / 2], [left + 4, top + 4], [right - 4, bottom - 4]].some(([x, y]) => el.contains(document.elementFromPoint(x, y)));
};

/** 見はりを始める。アプリの枠（App.jsx）で 1 度だけ使う。返り値は、やめる関数。 */
export const watchFocus = () => {
  let id = 0;
  let keys = false;   // 前の操作が、キーだったか。:focus-visible は、指で押したあとにも付くブラウザがあるので、使わない
  const look = (el, before) => {
    if (document.activeElement !== el) return;
    const { top } = el.getBoundingClientRect();
    if (top !== before) id = setTimeout(look, WAIT, el, top);
    else if (!seen(el)) el.scrollIntoView({ block: el.offsetHeight > window.innerHeight / 2 ? 'start' : 'center' });
  };
  const note = (e) => { keys = e.type === 'keydown'; };
  const follow = ({ target }) => {
    clearTimeout(id);
    // 文字の欄は、のぞく。画面の下から出るキーボードに合わせて、ブラウザが送る。
    if (keys && !typing(target)) id = setTimeout(look, WAIT, target);
  };
  const list = [['keydown', note], ['pointerdown', note], ['focusin', follow]];
  list.forEach(([type, fn]) => document.addEventListener(type, fn, true));
  return () => { clearTimeout(id); list.forEach(([type, fn]) => document.removeEventListener(type, fn, true)); };
};
