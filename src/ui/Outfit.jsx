import React from 'react';
import { useCloset } from '../closet.jsx';
import { useNav } from '../nav.jsx';
import { Name, Photo, cx } from './index.jsx';

/**
 * コーデの服を横に並べる。押すと、その服の詳細を開く。
 * もう手元に無い服は、うすくして「手放した服」と書く。完全に消した服は出さない。
 * wrap … 4 着で 1 行にして、多ければ次の行へ送る。横に送る形だと、はみ出した服に気づかず、マウスでは送りにくい。
 *         幅の狭いスマホでは、すき間と字の間をつめる。そのままだと「ベージュの」が 1 行に入らず、名前が読めない。
 */
export function Outfit({ ids, wrap = false, size = wrap ? 'w-[calc(25%-0.5rem)] max-[359px]:w-[calc(25%-0.25rem)] min-w-12 max-w-24' : 'w-20', names = true, link = true, className }) {
  const { byId } = useCloset();
  const { go } = useNav();
  const items = ids.map((id) => byId.get(id)).filter(Boolean);
  return (
    <ul className={cx('flex gap-2.5 -my-1 py-1', wrap ? 'flex-wrap max-[359px]:gap-x-[5px] max-[359px]:tracking-tighter' : 'overflow-x-auto scrollbar-hide', className)}>
      {items.map((i) => {
        const inside = (
          <>
            <Photo src={i.imageUrl} className={cx('aspect-square w-full rounded-2xl border border-gray-200', i.disposedAt && 'opacity-50 grayscale')} />
            {names && <Name text={`${i.disposedAt ? '手放した服：' : ''}${i.name}`} className="text-xs text-gray-700 mt-1 leading-snug line-clamp-3" />}
          </>
        );
        return (
          <li key={i.id} className={cx('shrink-0', size)}>
            {link
              // 同じ服が、1 つの画面の何組にも入ることがある。どの組から開いたのかも書いておき、戻ったときに、もとの 1 着へ返す。
              ? <button type="button" data-nav={`outfit-${ids.join()}-${i.id}`} onClick={() => go({ view: 'detail', id: i.id })} aria-label={`${i.name}の詳細をひらく`} className="block w-full text-left rounded-2xl active:scale-95 transition">{inside}</button>
              : inside}
          </li>
        );
      })}
    </ul>
  );
}
