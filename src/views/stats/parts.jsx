/**
 * ダッシュボードの中だけで使う、小さな部品。図は HTML と CSS だけで描く。
 */
import React, { useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { EMPTY_QUERY } from '../../lib/items.js';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Name, Photo, cx } from '../../ui/index.jsx';

/** しぼった一覧をひらく。タブを押したのとちがい、「戻る」でこのダッシュボードへ帰ってこられる。 */
export const useOpenList = () => {
  const { setQuery } = useCloset();
  const { go } = useNav();
  return (query) => { setQuery({ ...EMPTY_QUERY, ...query }); go({ tab: 'closet', view: 'main' }); };
};

/** その囲みで、いちばん伝えたいこと。図や一覧の上に、1〜2 文で。 */
export const Lead = ({ children, className }) => <p className={cx('text-sm text-gray-700 leading-relaxed', className)}>{children}</p>;

/** 棒と帯の、ぬった所。色を使わない表示（forced-colors）では地の色が消えるので、文字と同じ色でぬる。 */
export const FILL = 'bg-blue-700 border border-blue-700 forced-color-adjust-none forced-colors:bg-[CanvasText] forced-colors:border-[CanvasText]';

/**
 * 横の帯。長さは、並びの中でいちばん大きいもの（max）とくらべた割合。
 * light は、そのうち「うすい所」にする数。色だけで見分けなくてすむよう、うすい所は枠を見せる。
 */
export const Bar = ({ value, max, light = 0 }) => (
  <span aria-hidden="true" className="flex gap-0.5 h-2" style={{ width: `${value ? Math.max((value / max) * 100, 2) : 0}%` }}>
    {value > light && <span className={cx(FILL, !light && 'rounded-r')} style={{ flexGrow: value - light }} />}
    {light > 0 && <span className="border border-blue-700 bg-blue-100 rounded-r" style={{ flexGrow: light }} />}
  </span>
);

/** 服の写真を横に並べて送る列。詳細から戻ってきたときに、送った所から見せる。 */
export function Strip({ name, label, children }) {
  const [at] = useKept(name, () => ({ left: 0 }));
  const box = useRef(null);
  useLayoutEffect(() => { box.current.scrollLeft = at.left; }, [at]);
  return (
    // 左右は囲みの端まで伸ばし、続きがあることが見えるようにする。上下の余白は、押す所と枠が切れないため。
    <ul ref={box} aria-label={label} onScroll={(e) => { at.left = e.currentTarget.scrollLeft; }} className="flex gap-3 overflow-x-auto scrollbar-hide -mx-5 px-5 -mb-1.5 pt-1.5 pb-1.5">
      {children}
    </ul>
  );
}

/** 横に送る列の 1 着。押すと詳細。children は、写真の下に置くボタン。 */
export function StripItem({ item, nav, note, children }) {
  const { go } = useNav();
  return (
    <li className="shrink-0 w-28 sm:w-32 flex flex-col gap-2">
      <button type="button" data-nav={nav} onClick={() => go({ view: 'detail', id: item.id })} className="block w-full text-left rounded-2xl transition active:scale-95 forced-colors:p-1">
        <Photo src={item.imageUrl} className="aspect-square w-full rounded-2xl border border-gray-200" />
        <Name text={item.name} className="text-xs font-bold text-gray-900 mt-1.5 leading-snug line-clamp-2" />
        <span className="block text-xs text-gray-600 mt-0.5">{note}</span>
      </button>
      {children && <span className="mt-auto">{children}</span>}
    </li>
  );
}

/**
 * 服 1 着の行。押すと詳細。
 *   value … 右はしの大きな数 / note … 名前の下の小さな文 / bar … 名前の下の帯
 * 文字を大きくしたときは、数が次の行へ回る。名前の幅が 0 になって消えないように。
 */
export function ItemRow({ item, nav, rank, value, note, bar }) {
  const { go } = useNav();
  return (
    <li>
      <button type="button" data-nav={nav} onClick={() => go({ view: 'detail', id: item.id })} className="w-[calc(100%+1rem)] -mx-2 px-2 py-2 min-h-[56px] flex flex-wrap items-center gap-x-3 gap-y-1 text-left rounded-xl transition hover:bg-gray-50 active:bg-gray-100">
        {rank && <span className="min-w-[1.25rem] text-center text-sm font-bold text-gray-600"><span className="sr-only">第</span>{rank}<span className="sr-only">位</span></span>}
        <Photo src={item.imageUrl} className="shrink-0 w-12 h-12 rounded-xl border border-gray-200" />
        <span className="flex-1 min-w-[6rem]">
          <span className="text-sm font-bold text-gray-900 leading-snug break-words line-clamp-3">{item.name}</span>
          {bar && <span className="block mt-1.5">{bar}</span>}
          {note && <span className="block text-xs text-gray-600 mt-1 leading-snug">{note}</span>}
        </span>
        <span className="ml-auto text-base font-bold text-gray-900 whitespace-nowrap">{value}</span>
      </button>
    </li>
  );
}

/** 数の単位。数より小さく、うすく。 */
export const Unit = ({ children }) => <span className="text-xs font-medium text-gray-600 ml-0.5">{children}</span>;

/** 並びの続きを開く・たたむ。同じボタンのまま変えるので、押したあともフォーカスが残る。 */
export const More = ({ open, onToggle, more, less }) => (
  <Button full aria-expanded={open} onClick={onToggle} icon={open ? ChevronUp : ChevronDown} className="mt-3">{open ? less : more}</Button>
);
