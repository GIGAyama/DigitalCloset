import React, { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { Photo, cx } from '../../ui/index.jsx';

// 広い画面の板では、4 着までが 1 行に収まる幅にする。幅 320px の端末では、横に続きがあると分かるよう、5 つめの端が見える幅にする。
const SIZE = 'w-16 max-[359px]:w-14 lg:w-[calc(25%-0.375rem)] short:w-14';

/**
 * 選んだ服。どこまで下へ送っても、いまの組み合わせが見えるようにする。
 * まだ足りない分は、点線のます目で見せる。高さが変わらないので、1 着選んでも、下の一覧が動かない。
 * head … 見出しに付ける ref（足りないときに、ここへ戻す） / children … 見出しの右に置くボタン
 * onAdd … 服を選ぶ一覧へ送る。一覧が画面の下に隠れているときに渡す
 */
export function Plate({ ids, onRemove, onAdd, head, children }) {
  const { byId } = useCloset();
  const list = useRef(null);
  const count = useRef(ids.length);
  // 足した服は右の端に入る。はみ出していても見えるよう、そこまで送る。
  useEffect(() => {
    if (ids.length > count.current) list.current?.scrollTo({ left: list.current.scrollWidth });
    count.current = ids.length;
  }, [ids.length]);
  // 外したボタンは消えるので、となりの服へフォーカスを移しておく。「服を足す」は、広い画面と、足りなくなったときに消えるので、行き先にしない。
  const remove = (e, id) => {
    const all = [...list.current.querySelectorAll('[data-off]')];
    const at = all.indexOf(e.currentTarget);
    (all[at + 1] || all[at - 1] || head.current)?.focus({ preventScroll: true });
    onRemove(id);
  };
  const lack = 2 - ids.length;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 min-h-9 mb-2">
        <h2 ref={head} tabIndex={-1} className="font-bold text-gray-900 rounded short:text-sm">選んだ服<span className="ml-1.5 text-sm font-medium text-gray-700">{ids.length}着</span></h2>
        {children}
      </div>
      <ul ref={list} className={cx('flex gap-2 overflow-x-auto scrollbar-hide lg:flex-wrap short:flex-wrap', lack > 0 && 'flex-wrap')}>
        {ids.map((id) => {
          const item = byId.get(id);
          const name = `${item.disposedAt ? '手放した服：' : ''}${item.name}`;
          return (
            <li key={id} className={`shrink-0 ${SIZE}`}>
              <button type="button" data-off aria-label={`「${name}」を外す`} title="外す" onClick={(e) => remove(e, id)} className="relative block w-full text-left rounded-2xl active:scale-95 transition">
                <Photo src={item.imageUrl} className={`aspect-square w-full rounded-2xl border border-gray-200 ${item.disposedAt ? 'opacity-50 grayscale' : ''}`} />
                <span className="absolute top-1 right-1 w-6 h-6 rounded-full bg-gray-900 text-white flex items-center justify-center shadow"><X size={14} strokeWidth={3} aria-hidden="true" /></span>
                <span className="block text-xs text-gray-700 mt-1 truncate lg:whitespace-normal lg:line-clamp-2">{name}</span>
              </button>
            </li>
          );
        })}
        {onAdd && lack <= 0 && (
          <li className={`shrink-0 ${SIZE} lg:hidden short:hidden`}>
            <button type="button" onClick={onAdd} className="block w-full text-center rounded-2xl active:scale-95 transition">
              <span className="aspect-square flex items-center justify-center rounded-2xl border-2 border-dashed border-gray-400 text-gray-700"><Plus size={22} aria-hidden="true" /></span>
              <span className="block text-xs text-gray-700 mt-1 whitespace-nowrap">服を足す</span>
            </button>
          </li>
        )}
        {lack > 0 && (
          <>
            {Array.from({ length: lack }, (_, n) => (
              <li key={n} className={`shrink-0 ${SIZE}`} aria-hidden="true">
                <span className="block aspect-square rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50" />
                <span className="block text-xs mt-1">&nbsp;</span>
              </li>
            ))}
            <li className="flex-1 min-w-24 self-center text-sm text-gray-700 leading-snug short:flex-none short:w-full">{lack === 2 ? '2着以上選んでください' : 'あと1着選んでください'}</li>
          </>
        )}
      </ul>
    </div>
  );
}
