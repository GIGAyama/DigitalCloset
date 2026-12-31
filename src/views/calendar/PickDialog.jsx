import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate } from '../../lib/date.js';
import { dressed, pickOrder } from '../../lib/calendar.js';
import { Dialog, cx } from '../../ui/index.jsx';
import { ItemPicker } from '../../ui/ItemPicker.jsx';
import { NeedItems } from '../../ui/NeedItems.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { RecordBar, Thumbs } from './parts.jsx';

export const wearTitle = (day, today) => `${jpDate(day, today)}に${day > today ? '着る' : '着た'}服`;

/** 服を選ぶ窓。上に、前の同じ行事やきのうの服など、まとめて選べる組を出す。 */
export function PickDialog({ day, plan, chosen, onChoose, done, sets, onRecord, onClose }) {
  const { today, active, byId, wears } = useCloset();
  const say = useAnnounce();
  const items = useMemo(() => pickOrder(active, wears, day), [active, wears, day]);
  const choose = (next) => { onChoose(next); say(`${next.length}着を選んでいます`); };
  const toggle = (id) => choose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <Dialog open sheet onClose={onClose} title={wearTitle(day, today)} footer={active.length > 0 && <RecordBar ids={chosen} plan={plan} onRecord={onRecord} />}>
      <NeedItems text="服を登録すると、着た日を記録できます。">
        {sets.length > 0 && (
          <div role="group" aria-label="まとめて選ぶ" className="flex sm:flex-wrap gap-2 overflow-x-auto sm:overflow-visible scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 -my-1 py-1 mb-3">
            {sets.map((s) => {
              const on = s.itemIds.every((id) => chosen.includes(id));
              return (
                <button key={s.date} type="button" aria-pressed={on} aria-label={`${s.name}、${jpDate(s.date, today)}、${s.itemIds.length}着`}
                  onClick={() => choose(on ? chosen.filter((id) => !s.itemIds.includes(id)) : [...new Set([...chosen, ...s.itemIds])])}
                  className={cx('shrink-0 min-h-[56px] max-w-full flex flex-wrap items-center gap-x-2.5 gap-y-1 p-2 pr-3 rounded-2xl border text-left transition active:scale-95', on ? 'cal-on bg-blue-50 border-blue-700 ring-1 ring-blue-700' : 'bg-white border-gray-300 hover:bg-gray-50')}>
                  <Thumbs items={dressed(s.itemIds, byId)} max={3} />
                  <span className="min-w-0 leading-snug">
                    <span className="flex items-center gap-1 text-xs font-bold text-gray-900">{on && <Check size={14} strokeWidth={3} className="shrink-0 text-blue-700" aria-hidden="true" />}{s.name}</span>
                    <span className="block text-xs text-gray-600">{jpDate(s.date, today)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {/* 並びはこちらで決めてあるので、並べかえの名前は渡さない。--pad は、窓の余白（index.jsx の Dialog）。 */}
        <ItemPicker items={items} stick="bg-white" className="[--pad:1rem] sm:[--pad:1.25rem]" sort="" selected={chosen} onToggle={toggle} done={done} doneNote={plan ? '予定ずみ' : '記録ずみ'} />
      </NeedItems>
    </Dialog>
  );
}
