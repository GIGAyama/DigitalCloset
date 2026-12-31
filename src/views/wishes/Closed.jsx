import React from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { jpDate, ymd } from '../../lib/date.js';
import { yen } from '../../lib/items.js';
import { Button, Card, IconButton, NameTitle, Photo, cx } from '../../ui/index.jsx';
import { useTwice } from '../../ui/press.js';

const STATE = { bought: '買った', skipped: '見送った' };

/** となりの行の、同じボタン。押した行は無くなるので、続けて押せるよう、フォーカスの行き先にする。 */
const beside = (e) => {
  const row = e.currentTarget.closest('li');
  return (row.nextElementSibling || row.previousElementSibling)?.querySelectorAll('button')[[...row.querySelectorAll('button')].indexOf(e.currentTarget)];
};

/** 決めたもの。ふだんは畳んでおく。気が変わったら、考え中に戻せる。 */
export function Closed({ list, open, onToggle, onBack, onRemove }) {
  const twice = useTwice();
  return (
    <Card className="!p-0 overflow-hidden">
      <h2>
        <button type="button" aria-expanded={open} aria-controls="closed-list" onClick={() => !twice() && onToggle()} className="focus-inset w-full min-h-[56px] px-5 py-3 flex items-center gap-2 text-left font-bold text-gray-900 hover:bg-gray-50">
          <span className="flex-1">決めたもの（{list.length}着）</span>
          <ChevronDown size={20} className={cx('shrink-0 text-gray-600 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <ul id="closed-list" className="divide-y divide-gray-200 border-t border-gray-200">
          {list.map((w) => (
            <li key={w.id} className="flex flex-wrap items-start gap-3 px-4 sm:px-5 py-3">
              <Photo src={w.imageUrl} className="shrink-0 w-14 h-14 rounded-xl border border-gray-200" />
              <div className="flex-1 basis-32 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex-1 min-w-[min(12rem,100%)]">
                  <NameTitle text={w.name} className="text-sm font-bold text-gray-900 leading-snug" />
                  <p className="text-xs text-gray-700 mt-0.5">{[STATE[w.state], w.closedAt > 0 && jpDate(ymd(new Date(w.closedAt))), w.price !== null && yen(w.price)].filter(Boolean).join('・')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button size="sm" kind="line" onClick={(e) => onBack(w, beside(e))} aria-label={`考え中に戻す（${w.name}）`}>考え中に戻す</Button>
                  <IconButton label={`消す（${w.name}）`} icon={Trash2} size={18} onClick={(e) => onRemove(w, beside(e))} className="text-gray-700 hover:bg-gray-100" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
