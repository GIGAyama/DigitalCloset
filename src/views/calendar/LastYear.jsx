import React from 'react';
import { ChevronRight, History } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate } from '../../lib/date.js';
import { feelText, lastYear } from '../../lib/days.js';
import { dressed } from '../../lib/calendar.js';
import { Card, Heading } from '../../ui/index.jsx';
import { Thumbs } from './parts.jsx';

const SHOW = 3;

/** 1 年前の、同じころに着ていた服。押すと、その日を開く。記録が無ければ、何も出さない。 */
export function LastYear({ day, worn, onDay }) {
  const { today, byId, noteOf } = useCloset();
  const list = lastYear(worn, day).slice(0, SHOW);
  if (!list.length) return null;
  return (
    <Card aria-label="1年前の今ごろ" className="!p-4 lg:!p-5">
      <Heading icon={History} className="!mb-1">1年前の今ごろ</Heading>
      <ul className="divide-y divide-gray-100">
        {list.map(({ date, itemIds }) => {
          const [items, note] = [dressed(itemIds, byId), noteOf(date)];
          const more = [...(note?.events || []), feelText(note?.feel)].filter(Boolean).join('・');
          return (
            <li key={date}>
              <button type="button" data-nav={`year-${date}`} onClick={() => onDay(date)} aria-label={`${jpDate(date, today)}をひらく。${items.length}着${more && `、${more}`}`} className="w-full min-h-[52px] py-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-left rounded-xl hover:bg-gray-50">
                <span className="shrink-0 w-[6.75rem]"><Thumbs items={items} className="w-9 h-9" /></span>
                <span className="flex-1 min-w-[5.5rem] leading-snug">
                  <span className="block text-sm font-medium text-gray-900">{jpDate(date, date)}</span>
                  {more && <span className="block text-xs text-gray-600">{more}</span>}
                </span>
                <ChevronRight size={18} className="shrink-0 ml-auto text-gray-500" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
