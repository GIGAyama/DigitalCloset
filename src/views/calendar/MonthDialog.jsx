import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpMonth, monthOf, shiftMonth } from '../../lib/calendar.js';
import { countBy } from '../../lib/items.js';
import { Button, Dialog, IconButton, cx } from '../../ui/index.jsx';

/** 年と月を選ぶ窓。記録のある月には日数を出すので、どこに記録があるかも分かる。 */
export function MonthDialog({ month, byDay, onPick, onClose }) {
  const { today } = useCloset();
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const count = useMemo(() => countBy([...byDay.keys()], monthOf), [byDay]);
  return (
    <Dialog open onClose={onClose} title="年と月を選ぶ">
      <div className="flex items-center justify-between mb-3">
        <IconButton label="前の年" icon={ChevronLeft} onClick={() => setYear(year - 1)} />
        <p aria-live="polite" className="text-lg font-bold text-gray-900">{year}年</p>
        <IconButton label="次の年" icon={ChevronRight} onClick={() => setYear(year + 1)} />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-2">
        {Array.from({ length: 12 }, (_, n) => `${year}-${String(n + 1).padStart(2, '0')}`).map((m, n) => {
          const [on, days] = [m === month, count.get(m)];
          return (
            <button key={m} type="button" data-first={on || undefined} aria-pressed={on} aria-label={`${jpMonth(m)}${days ? `、${days}日分の記録` : ''}`} onClick={() => onPick(m)}
              className={cx('min-h-[52px] px-1 py-1.5 rounded-xl border leading-tight transition active:scale-95', on ? 'cal-on bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-800 hover:bg-gray-50')}>
              <span className={cx('block text-sm font-bold', m === monthOf(today) && 'underline underline-offset-4')}>{n + 1}月</span>
              <span className={cx('block text-xs mt-0.5', on ? 'text-gray-200' : 'text-gray-600')}>{days ? `${days}日分` : '－'}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-2 mt-4">
        <Button onClick={() => onPick(shiftMonth(month, -12))}>1年前の{Number(month.slice(5))}月</Button>
        <Button onClick={() => onPick(monthOf(today))}>今月</Button>
      </div>
    </Dialog>
  );
}
