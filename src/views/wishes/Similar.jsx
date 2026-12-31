import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago } from '../../lib/date.js';
import { useNav } from '../../nav.jsx';
import { Name, Photo } from '../../ui/index.jsx';

/** 似ている手持ちの服。写真のそばに、着た回数と最後に着た日を出す。よく着ているかどうかが、買うかを決める手がかりになる。 */
export function Similar({ items, nav }) {
  const { wears, today } = useCloset();
  const { go } = useNav();
  const worn = (i) => {
    const w = wears.get(i.id);
    if (!w?.count) return 'まだ着た記録がありません';
    return `これまでに${w.count}回${w.last ? `・最後は${ago(w.last, today)}` : ''}`;
  };
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.id}>
          <button type="button" data-nav={`${nav}-${i.id}`} onClick={() => go({ view: 'detail', id: i.id })}
            className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 p-2 pr-3 text-left rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 transition active:scale-[0.98]">
            <Photo src={i.imageUrl} className="shrink-0 w-14 h-14 rounded-xl" />
            <span className="flex-[1_1_7rem] min-w-0">
              <Name text={i.name} className="block text-sm font-bold text-gray-900 leading-snug" />
              <span className="block text-xs text-gray-700 mt-0.5">{worn(i)}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 ml-auto text-gray-600 max-[279px]:hidden" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
