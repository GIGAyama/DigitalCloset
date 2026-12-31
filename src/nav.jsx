/**
 * 画面の行き来。
 *
 * 端末の「戻る」（Android の戻る・ブラウザの戻る・iPhone の端からのスワイプ）を、
 * アプリの中で 1 つ戻る操作にする。以前は履歴を使っていなかったので、詳細を見ているときに
 * 「戻る」を押すと、アプリごと閉じていた。
 *
 * 履歴の 1 件に、次のものを入れておく。
 *   i     … 履歴の何番目か
 *   layer … その画面の上に重ねたもの（確認の窓・大きい写真）の段数。0 なら画面そのもの
 *   home  … クローゼットの一覧が何番目にあるか。まだ無ければ -1
 *   route … どの画面か。{ tab, view, id, … }
 *
 * ⚠️ 重ねたものを画面のボタンで閉じても、履歴の 1 件はその場で消えない（消すのは、後から届く
 *    処理になる）。跡として残しておき、「戻る」では飛ばし、次の画面へ進む前に片づける。
 */
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const KEY = 'closet';
export const HOME = { tab: 'closet', view: 'main' };
// 触らないうちに足した履歴を、「戻る」で飛ばすブラウザ（Safari と、iPhone・iPad の中のブラウザすべて）。
const SKIPS = /^Apple/.test(navigator.vendor);
const isHome = (r) => r.tab === HOME.tab && r.view === 'main';

const Nav = createContext(null);
/** { route, go, back, setTab, scroller } */
export const useNav = () => useContext(Nav);

export function NavProvider({ first, children }) {
  const saved = first ? null : history.state?.[KEY];
  const [route, setRoute] = useState(saved?.route || first || HOME);
  const at = useRef(null);
  at.current ||= saved || { i: 0, layer: 0, home: isHome(route) ? 0 : -1, route };

  const scroller = useRef(null);      // 中身をスクロールする <main>
  const layers = useRef([]);          // 開いている重なり。下から順に
  const after = useRef(null);         // 履歴を戻し終えたら行うこと
  const moving = useRef(0);           // 「戻る」を始めた時刻。2 回押しで 2 つ戻らないように
  const memory = useRef(new Map());   // 画面の番号 → { top, focus, kept }。戻ってきたときに合わせる
  const tapped = useRef('');          // さいごに押したものの data-nav。Safari では、押してもフォーカスが移らない

  const nav = useMemo(() => {
    const here = () => {
      const k = at.current.i - at.current.layer;
      if (!memory.current.has(k)) memory.current.set(k, { top: 0, focus: '', kept: {} });
      return memory.current.get(k);
    };
    const remember = () => {
      Object.assign(here(), { top: scroller.current?.scrollTop || 0, focus: document.activeElement?.dataset?.nav || tapped.current });
      tapped.current = '';
    };
    const put = (entry, replace) => {
      at.current = entry;
      history[replace ? 'replaceState' : 'pushState']({ [KEY]: entry }, '');
    };
    const show = (r, i, replace, home) => {
      memory.current.delete(i);
      put({ i, layer: 0, home: isHome(r) ? i : home === i ? -1 : home, route: r }, replace);
      setRoute(r);
    };
    /** 履歴を n 件戻してから then を行う。戻る途中の画面は見せない。 */
    const rewind = (n, then) => {
      layers.current = [];
      if (n > 0) { after.current = then; history.go(-n); } else then();
    };
    /** 入力の途中なら、見はり（LeaveGuard）に「やめてよいか」を聞いてもらう。 */
    const asked = (go) => { const guard = layers.current.find((l) => l.ask); guard?.ask(go); return Boolean(guard); };

    /** 次の画面へ。タブを書かなければ、いまのタブのまま。replace は、いまの画面と入れかえる。 */
    const go = (next, { replace = false, force = false } = {}) => {
      if (!force && asked(() => go(next, { replace, force: true }))) return;
      const { i, layer, home, route: from } = at.current;
      const r = { tab: from.tab, view: 'main', ...next };
      const k = i - layer;
      remember();
      rewind(layer, () => show(r, replace ? k : k + 1, replace, home));
    };

    /** 1 つ戻る。重なりが開いていれば、それを閉じる。force は、見はりに聞かずに画面ごと戻る。 */
    const back = ({ force = false } = {}) => {
      if (Date.now() - moving.current < 500) return;
      const { i, layer } = at.current;
      const n = layers.current.length && !force ? 1 : layer + 1;
      if (n > i) { rewind(layer, () => show(HOME, 0, true, -1)); return; }
      if (force) layers.current = [];
      moving.current = Date.now();
      history.go(-n);
    };

    /** タブを変える。どのタブで「戻る」を押しても、まずクローゼットへ戻るようにしておく。 */
    const setTab = (tab, { force = false } = {}) => {
      if (!force && asked(() => setTab(tab, { force: true }))) return;
      const { i, home, route: now } = at.current;
      if (now.tab === tab && now.view === 'main') {
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        scroller.current?.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
        return;
      }
      remember();
      const root = Math.max(home, 0);
      if (tab === HOME.tab) {
        layers.current = [];
        if (home >= 0) history.go(home - i); else rewind(i, () => show(HOME, 0, true, -1));
        return;
      }
      rewind(i - root, () => {
        if (home < 0) put({ i: 0, layer: 0, home: 0, route: HOME }, true);
        show({ tab, view: 'main' }, root + 1, false, root);
      });
    };

    /**
     * 開いている重なりの数まで、履歴を足す。
     * ⚠️ 人が触った直後に足すこと。Safari の「戻る」は、触らないうちに足された履歴を、その前の画面ごと飛ばす。
     *    写真を選んでいる間に 10 秒たつと、届いたときに足した見はりが飛ばされ、書きかけのまま画面が閉じていた。
     */
    const deepen = () => {
      while (at.current.layer < layers.current.length) { const now = at.current; put({ ...now, i: now.i + 1, layer: now.layer + 1 }, false); }
    };
    /** 重なりを 1 つ足す。返り値は、閉じたときに呼ぶ関数。 */
    const addLayer = (layer) => {
      layers.current = [...layers.current, layer];
      if (!SKIPS || navigator.userActivation?.isActive !== false) deepen();   // のこりは、次に触ったときに足す（下の onTouch）
      return () => { layers.current = layers.current.filter((l) => l !== layer); };
    };

    const onPop = (e) => {
      const next = e.state?.[KEY];
      if (!next) return;
      const now = at.current;
      at.current = next;
      moving.current = 0;
      const then = after.current;
      if (then) { after.current = null; then(); return; }
      if (next.i - next.layer !== now.i - now.layer) {
        layers.current = [];
        if (next.i > now.i) memory.current.delete(next.i - next.layer);
        setRoute(next.route);
        return;
      }
      const open = layers.current;
      if (open.length > next.layer) {
        layers.current = open.slice(0, next.layer);
        open.slice(next.layer).reverse().forEach((l) => l.close());
      } else if (next.i < now.i) {
        // 閉じた重なりの跡だった。何も起きないと「戻る」が効かないように見えるので、もう 1 つ戻る。
        history.back();
      } else {
        // 「進む」で跡に来た。閉じた窓は開き直せないので、元の画面へ返す。
        after.current = () => {};
        history.go(open.length - next.layer);
      }
    };
    return { go, back, setTab, addLayer, deepen, onPop, here };
  }, []);

  useEffect(() => {
    // 開いたときの宛名（?go=add など）は、役目が終わったら消す。残すと、読みこみ直すたびに同じ画面へ飛ぶ。
    history.replaceState({ [KEY]: at.current }, '', location.pathname);
    window.addEventListener('popstate', nav.onPop);
    return () => window.removeEventListener('popstate', nav.onPop);
  }, [nav]);

  // 新しい画面は先頭から、戻ったときは元の場所から見せる。フォーカスも同じ。
  // 何もしないと、一覧の下のほうから開いた詳細が、途中から表示される。
  const shown = useRef(route);
  useLayoutEffect(() => {
    if (shown.current === route) return;
    shown.current = route;
    const { top, focus } = nav.here();
    if (scroller.current) scroller.current.scrollTop = top;
    const target = (focus && document.querySelector(`[data-nav="${CSS.escape(focus)}"]`)) || scroller.current;
    target?.focus({ preventScroll: true });
  }, [route, nav]);
  useEffect(() => {
    // 画面のボタンが動くより先に、足りない履歴を足しておく。
    const onTouch = (e) => {
      nav.deepen();
      if (e.type === 'click') tapped.current = e.target.closest?.('[data-nav]')?.dataset.nav || '';
    };
    window.addEventListener('click', onTouch, true);
    window.addEventListener('keydown', onTouch, true);
    return () => { window.removeEventListener('click', onTouch, true); window.removeEventListener('keydown', onTouch, true); };
  }, [nav]);
  // はじめて開いたときも、中身から始める。Tab を 5 回押さなくても、一覧へ行ける。
  useEffect(() => { if (document.activeElement === document.body) scroller.current?.focus({ preventScroll: true }); }, []);

  const value = useMemo(() => ({ route, scroller, ...nav }), [route, nav]);
  return <Nav.Provider value={value}>{children}</Nav.Provider>;
}

/**
 * useState と同じ。ただし、次の画面へ進んで戻ってきたときに、値が残っている。
 * 選んでいる日・開いているタブ・AI の答えなど、消えると困るものに使う。
 */
export const useKept = (name, initial) => {
  const { here } = useNav();
  const [bag] = useState(() => here().kept);
  const [value, setValue] = useState(() => (name in bag ? bag[name] : typeof initial === 'function' ? initial() : initial));
  useEffect(() => { bag[name] = value; }, [bag, name, value]);
  return [value, setValue];
};

/** 重ねて出すもの（確認の窓・大きい写真など）を、端末の「戻る」で閉じられるようにする。 */
export const useBackToClose = (open, onClose) => {
  const { addLayer } = useNav();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => (open ? addLayer({ close: () => close.current() }) : undefined), [open, addLayer]);
};
