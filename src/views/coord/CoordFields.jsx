import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Field, Stars, cx, inputClass } from '../../ui/index.jsx';

/**
 * コーデの名前・評価・メモ。どれも書かなくてよいので、スマホでは畳んでおき、服を選ぶ一覧を先に見せる。
 * opened … はじめから開いておくか（前に書いたものがあるとき）
 */
export function CoordFields({ value, onChange, opened }) {
  const [open, setOpen] = useState(opened);
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="lg:hidden w-full min-h-[48px] flex items-center justify-between gap-2 px-4 py-2 rounded-xl bg-white border border-gray-300 text-sm font-bold text-gray-700 text-left">
        <span>名前・評価・メモ</span><ChevronDown size={18} className={cx('shrink-0 transition', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <div id={id} className={cx('space-y-3 pt-3 lg:pt-0 lg:block', !open && 'hidden')}>
        <Field label="名前"><input value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="例: 懇談会の日" className={inputClass} /></Field>
        <div>
          <p className="text-xs font-bold text-gray-700 ml-1" aria-hidden="true">評価</p>
          <Stars value={value.rating} onChange={(rating) => onChange({ rating })} />
        </div>
        <Field label="メモ"><textarea rows={2} value={value.memo} onChange={(e) => onChange({ memo: e.target.value })} placeholder="例: 黒い靴下を忘れない" className={inputClass} /></Field>
      </div>
    </div>
  );
}
