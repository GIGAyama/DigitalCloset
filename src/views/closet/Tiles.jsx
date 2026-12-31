import React, { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Check, Heart, Sparkles } from 'lucide-react';
import { phrases } from '../../lib/shelf.js';
import { Photo, cx } from '../../ui/index.jsx';
import { moveInGrid } from '../../ui/shortcuts.js';

const TODO = { read: '読みとり待ち', check: '確かめ待ち' };
// 写真のどんな色にも負けないよう、青い線の内側に白い線を添える。線は写真の上に描く（外に出すと、角で切れる）。
const RING = 'outline-none after:absolute after:inset-0 after:rounded-2xl after:pointer-events-none focus-visible:after:border-[3px] focus-visible:after:border-blue-700 focus-visible:after:shadow-[inset_0_0_0_3px_white]';
const round = 'w-8 h-8 rounded-full bg-white/90 shadow flex items-center justify-center';
/** 服の名前。なるべく言葉の切れ目で折り返し、2 行に入れる。とても長い名前は 3 行で止める（全部は、詳細と title で読める）。 */
function Name({ text, small }) {
  const tight = phrases(text);
  // 10 文字入る広さのカードでだけ、切れ目で折り返せる名前もある。せまいカードでは 3 行になるので、どこで切れてもよいことにする。
  const wide = !tight && !small && phrases(text, 10);
  const parts = tight || wide;
  // title は、名前の字だけに付ける。ボタンに付けると、読み上げで同じ名前が 2 回読まれる。
  const name = (
    <span title={text.length > 24 ? text : undefined} className={cx('font-bold text-gray-900 leading-snug break-words [text-wrap:balance]', small ? 'text-xs' : 'text-sm', tight ? '[word-break:keep-all]' : '[word-break:normal]', wide && '[@container_(min-width:143px)]:[word-break:keep-all]', text.length > 24 ? 'line-clamp-3' : 'block')}>
      {parts ? parts.map((p, n) => <React.Fragment key={n}>{n > 0 && <wbr />}{p}</React.Fragment>) : text}
    </span>
  );
  return wide ? <span className="block [container-type:inline-size]">{name}</span> : name;
}

/**
 * 1 着のカード。詳細・お気に入り・AI の 3 つが押せる。
 * ボタンの中にボタンは入れられないので、入れ物の中に並べ、写真の上に重ねて見せる。
 *   picked … まとめて選んでいるときの、選んだかどうか。選んでいないときは undefined
 *   reach  … Tab で入れるカードか（一覧の中で 1 枚だけ）
 */
const Tile = memo(function Tile({ item, note, small, fresh, picked, reach, on }) {
  const choosing = picked !== undefined;
  const tab = reach ? 0 : -1;
  const mark = [item.place, TODO[item.todo]].filter(Boolean);
  return (
    <li data-id={item.id} className={cx('relative rounded-2xl', (fresh || picked) && 'after:absolute after:inset-0 after:rounded-2xl after:pointer-events-none after:border-4 after:border-blue-700')}>
      <button type="button" data-tile data-nav={`item-${item.id}`} tabIndex={tab} aria-pressed={picked} onClick={() => on.press(item.id)}
        className={cx('relative w-full h-full flex flex-col text-left bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden transition hover:shadow-md active:opacity-80 select-none [-webkit-touch-callout:none] [&_img]:pointer-events-none scroll-mb-4', RING)}>
        <Photo src={item.imageUrl} className="aspect-square w-full" />
        <span className={cx('block', small ? 'px-2 py-1.5' : 'px-3 py-2.5')}>
          <Name text={item.name} small={small} />
          <span className={cx('block mt-0.5 text-xs leading-snug break-words', fresh ? 'font-bold text-blue-700' : 'text-gray-600')}>{fresh ? '登録しました' : note}</span>
        </span>
        <span className="absolute inset-x-0 top-0 aspect-square pointer-events-none">
          <span className={cx('absolute left-1.5 bottom-1.5 flex flex-col items-start gap-1', small ? 'right-1.5' : 'right-11')}>
            {mark.map((text) => <span key={text} className={cx('px-1.5 py-0.5 rounded-lg text-white text-xs font-bold leading-snug', text === item.place ? 'bg-gray-800' : 'bg-blue-700')}>{text}</span>)}
          </span>
          {choosing && <span className={cx('absolute top-1.5 right-1.5 w-7 h-7 rounded-full border-2 shadow flex items-center justify-center', picked ? 'bg-blue-700 border-white text-white' : 'bg-white/90 border-gray-500')}>{picked && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>}
        </span>
      </button>
      {!choosing && (
        <div className="absolute inset-x-0 top-0 aspect-square pointer-events-none">
          <button type="button" tabIndex={tab} aria-pressed={item.favorite} aria-label={`${item.name}をお気に入りに入れる`} title="お気に入り" onClick={() => on.favorite(item)} className="pointer-events-auto absolute top-0 right-0 w-11 h-11 flex items-center justify-center rounded-full focus-inset active:scale-90 transition">
            <span className={round}><Heart size={18} className={item.favorite ? 'fill-red-700 text-red-700' : 'text-gray-700'} aria-hidden="true" /></span>
          </button>
          {!small && (
            <button type="button" tabIndex={tab} data-nav={`ai-${item.id}`} aria-label={`${item.name}に合うコーデをAIに相談する`} title="この服に合うコーデをAIに相談する" onClick={() => on.ask(item.id)} className="pointer-events-auto absolute bottom-0 right-0 w-11 h-11 flex items-center justify-center rounded-full focus-inset active:scale-90 transition">
              <span className={round}><Sparkles size={16} strokeWidth={2.5} className="text-blue-700" aria-hidden="true" /></span>
            </button>
          )}
        </div>
      )}
    </li>
  );
});

const HOLD_MS = 450;
/** 指で長く押したことを見わける。動いたら（画面を送ったら）やめる。onHold が無ければ、何もしない。 */
const useHold = (onHold) => {
  const press = useRef({ timer: 0, x: 0, y: 0, touch: false, held: false });
  useEffect(() => { const p = press.current; return () => clearTimeout(p.timer); }, []);
  const stop = () => {
    const p = press.current;
    clearTimeout(p.timer);
    // 指を離すと「押した」も届く。それを受け流したら、ふつうに戻す。
    if (p.held) setTimeout(() => { p.held = false; }, 300);
  };
  return {
    onPointerDown: (e) => {
      const id = e.target.closest('[data-tile]')?.parentElement.dataset.id;
      const p = press.current;
      clearTimeout(p.timer);
      Object.assign(p, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', held: false });
      if (onHold && id && p.touch && e.isPrimary) p.timer = setTimeout(() => { p.held = true; onHold(id); }, HOLD_MS);
    },
    onPointerMove: (e) => { const p = press.current; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) clearTimeout(p.timer); },
    onPointerUp: stop,
    onPointerCancel: stop,
    // 写真を長押しすると出る、ブラウザの「画像を保存」の窓を出さない。マウスの右クリックは、そのまま。
    onContextMenu: (e) => { if (press.current.touch) e.preventDefault(); },
    onClickCapture: (e) => { if (press.current.held) { press.current.held = false; e.preventDefault(); e.stopPropagation(); } },
  };
};

/**
 * 服の一覧。Tab では 1 回で入って 1 回で出られ、中は矢印・Home・End で動く。
 *   noteOf(item) … 名前の下の 1 行 / fresh … いま足した服の ID / picked … 選んでいる服の ID（Set）。選んでいなければ null
 *   on … { press, favorite, ask }。毎回作りなおさないこと（カードを全部描きなおすことになる）
 *   ref … { focus(options) いまのカードへ, show(id) そのカードが見えるところまで送る, element() 一覧そのもの }
 */
export const Tiles = React.forwardRef(function Tiles({ list, noteOf, small, fresh, picked, on, onHold }, ref) {
  const box = useRef(null);
  const [at, setAt] = useState('');
  const inside = useRef(-1);     // フォーカスのある服の番号。一覧の外にあるときは -1
  const stop = list.some((i) => i.id === at) ? at : list[0].id;
  const tile = (n) => box.current.children[n]?.querySelector('[data-tile]');

  useImperativeHandle(ref, () => ({
    focus: (options) => box.current.querySelector('[data-tile][tabindex="0"]')?.focus(options),
    show: (id) => box.current.querySelector(`[data-nav="item-${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }),
    element: () => box.current,
  }), []);

  // お気に入りだけの一覧で外したときなど、押した服ごと一覧から消える。いた所の近くの服へ、フォーカスを移す。
  useLayoutEffect(() => {
    if (inside.current >= 0 && document.activeElement === document.body) tile(Math.min(inside.current, list.length - 1))?.focus({ preventScroll: true });
  }, [list]);

  return (
    <ul ref={box} role="list" aria-label="服の一覧" className={small ? 'tile-grid-sm max-[279px]:!grid-cols-2' : 'tile-grid'} onKeyDown={(e) => moveInGrid(e, box.current)} {...useHold(onHold)}
      onFocus={(e) => { const li = e.target.closest('[data-id]'); inside.current = [...box.current.children].indexOf(li); setAt(li.dataset.id); }}
      onBlur={() => { inside.current = -1; }}>
      {list.map((item) => <Tile key={item.id} item={item} note={noteOf(item)} small={small} fresh={fresh.includes(item.id)} picked={picked ? picked.has(item.id) : undefined} reach={item.id === stop} on={on} />)}
    </ul>
  );
});
