/**
 * カレンダーの中で、いくつもの所に使う小さな部品。
 */
import React, { useState } from 'react';
import { Check, Shirt } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { Button, cx } from '../../ui/index.jsx';

/**
 * 服の小さな写真。名前は、そばの文か、囲んでいるボタンの名前で伝える。
 * Photo とちがい、読めたかどうかを覚えない。月の表には何十枚も並ぶので、軽くしておく。
 */
export const Thumb = ({ item, className }) => (
  <span className={cx('shrink-0 flex items-center justify-center overflow-hidden rounded-lg bg-gray-200 text-gray-500', className)}>
    {item.imageUrl ? <img src={item.imageUrl} alt="" width={64} height={64} loading="lazy" decoding="async" className="w-full h-full object-cover" /> : <Shirt size={16} aria-hidden="true" />}
  </span>
);

/** 小さな写真を、少し重ねて並べる。入りきらない分は「+2」と書く。 */
export function Thumbs({ items, max = 4, className = 'w-10 h-10' }) {
  const shown = items.slice(0, items.length > max ? max - 1 : max);
  return (
    <span aria-hidden="true" className="shrink-0 flex items-center">
      {shown.map((i, n) => <Thumb key={i.id} item={i} className={cx(className, 'ring-2 ring-white', n > 0 && '-ml-3')} />)}
      {items.length > shown.length && <span className="ml-1.5 text-xs font-bold text-gray-700">+{items.length - shown.length}</span>}
    </span>
  );
}

const PILL = 'tap-44 max-w-full py-2 rounded-full';
const BOX = 'min-h-[48px] px-1.5 py-1.5 rounded-xl';
/**
 * 押すたびに入る・切れるを変えるボタンの並び。children は、並びの最後に足すもの。
 * even … 同じ幅でならべる（数が決まっているとき）
 *
 * ⚠️ 入れても切っても、ボタンの幅を変えない。印の分だけ広がると、となりのボタンが次の行へ動き、
 *    続けて押そうとした指が、ちがうものを押す。
 */
export function Toggles({ label, options, values, onToggle, even = false, children }) {
  return (
    <div role="group" aria-label={label} className={even ? 'grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-2' : 'flex flex-wrap gap-x-2 gap-y-2.5'}>
      {options.map(([v, text]) => {
        const on = values.includes(v);
        return (
          <button key={v} type="button" aria-pressed={on} onClick={() => onToggle(v)}
            className={cx('text-xs font-bold transition active:scale-95 border', even ? BOX : cx(PILL, on ? 'px-2.5' : 'px-[1.1875rem]'), on ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50')}>
            <span className="flex items-center justify-center gap-1">{on && <Check strokeWidth={3} className="shrink-0 w-3.5 h-3.5" aria-hidden="true" />}<span className={cx('min-w-0 break-words', even ? 'text-balance' : 'text-left')}>{text}</span></span>
          </button>
        );
      })}
      {children}
    </div>
  );
}

/** 服を選ぶ窓の下の帯。選んだ服の小さな写真と、記録するボタン。 */
export function RecordBar({ ids, plan, onRecord }) {
  const { byId } = useCloset();
  const [busy, setBusy] = useState(false);
  const [missed, setMissed] = useState(false);
  const record = async () => {
    if (!ids.length) { setMissed(true); return; }
    setBusy(true);
    await onRecord(ids);
    setBusy(false);
  };
  return (
    <div className="flex items-center gap-3">
      {ids.length > 0
        ? <Thumbs items={ids.map((id) => byId.get(id)).filter(Boolean).reverse()} max={3} className="w-10 h-10 max-[359px]:w-8 max-[359px]:h-8" />
        : <p role={missed ? 'alert' : undefined} className={cx('flex-1 text-sm leading-snug', missed ? 'font-bold text-red-700' : 'text-gray-700')}>{missed ? '服を1着以上選んでください' : '写真を押して選びます'}</p>}
      <Button kind="main" busy={busy} data-save onClick={record} className="flex-1">{ids.length ? `${ids.length}着を${plan ? '予定に入れる' : '記録する'}` : plan ? '予定に入れる' : '記録する'}</Button>
    </div>
  );
}
