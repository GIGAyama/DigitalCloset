import React, { useEffect, useMemo, useRef } from 'react';
import { History, Trash2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago, jpDate } from '../../lib/date.js';
import { daysOf } from '../../lib/detail.js';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Card, Heading, IconButton, Photo, cx } from '../../ui/index.jsx';
import { shield } from '../../ui/press.js';
import { useToast } from '../../ui/toast.jsx';
import { useAct } from './useAct.js';

const FIRST = 5;
const MORE = 20;

/** 1 日ぶん。押すと、カレンダーのその日を開く。 */
function Day({ date, others, planned, onRemove }) {
  const { byId, noteOf, today } = useCloset();
  const { go } = useNav();
  const day = jpDate(date, today);
  const events = noteOf(date)?.events || [];
  const mates = others.map((id) => byId.get(id)).filter(Boolean);
  const name = [day, planned && '着る予定', ...events, mates.length && `いっしょに着た服は、${mates.map((i) => i.name).join('、')}`].filter(Boolean).join('、');
  return (
    <li className="flex items-center py-1 border-t border-gray-100 first:border-t-0">
      <button type="button" data-nav={`day-${date}`} data-day={date} onClick={() => go({ tab: 'calendar', view: 'main', date })} aria-label={`${name}。カレンダーで開く`}
        className="flex-1 min-w-0 min-h-[52px] py-1.5 pl-1.5 pr-1 -ml-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-left rounded-xl hover:bg-gray-50 transition">
        <span className="flex-[1_1_6.5rem] min-w-0">
          <span className="block text-sm font-bold text-gray-900 leading-snug">{day}</span>
          <span className="block text-xs text-gray-600 leading-snug mt-0.5">
            {planned && <span className="inline-block mr-1.5 px-1.5 rounded border border-dashed border-blue-700 text-blue-700 font-bold">着る予定</span>}
            {[ago(date, today), ...events].join('・')}
          </span>
        </span>
        {/* ふつうのスマホでは、3 着までにすると 1 日が 1 行に収まる。もっとせまい画面では、どのみち 2 行になる。 */}
        {mates.length > 0 && (
          <span className="flex items-center gap-1 text-xs text-gray-600">
            {mates.slice(0, 4).map((i, n) => <Photo key={i.id} src={i.imageUrl} className={cx('w-8 h-8 md:w-10 md:h-10 rounded-lg', n === 3 && 'min-[360px]:max-sm:hidden')} />)}
            {mates.length > 3 && <span className="hidden min-[360px]:max-sm:inline">+{mates.length - 3}</span>}
            {mates.length > 4 && <span className="min-[360px]:max-sm:hidden">+{mates.length - 4}</span>}
          </span>
        )}
      </button>
      <IconButton label={`${day}の${planned ? '予定' : '記録'}を消す`} icon={Trash2} size={18} data-log={date} onClick={onRemove} className="text-gray-600 hover:bg-red-50 hover:text-red-700" />
    </li>
  );
}

/** 着た記録。先の日付のもの（着る予定）を上に、着た日を新しい順に並べる。 */
export function WearLog({ item }) {
  const { wearLogs, today, removeWears } = useCloset();
  const showToast = useToast();
  const act = useAct();
  const [limit, setLimit] = useKept('days', FIRST);
  const { planned, worn } = useMemo(() => daysOf(item.id, wearLogs, today), [item.id, wearLogs, today]);
  const list = [...planned.map((d) => ({ ...d, planned: true })), ...worn];
  const show = list.slice(0, limit);

  // ［もっと見る］のあとは、足したうちのはじめの行から読めるようにする。
  const from = useRef('');
  useEffect(() => {
    if (from.current) document.querySelector(`[data-day="${from.current}"]`)?.focus({ preventScroll: true });
    from.current = '';
  }, [limit]);

  const remove = async (day) => {
    const undo = await removeWears(day.logs.map((l) => l.id));
    if (undo) showToast(`${jpDate(day.date, today)}の${day.planned ? '予定' : '記録'}を消しました`, 'success', { action: { label: '元に戻す', run: undo } });
    return undo;
  };
  const near = (n) => { const d = list[n + 1] || list[n - 1]; return d && `[data-log="${d.date}"]`; };
  return (
    <Card>
      <Heading icon={History} action={worn.length > 0 && <span className="text-sm text-gray-600 whitespace-nowrap">{worn.length}日</span>}><span tabIndex={-1} data-log-title className="outline-none">着た記録</span></Heading>
      {!list.length && <p className="text-sm text-gray-600 leading-relaxed">{item.disposedAt ? '着た記録はありません。' : 'まだ記録がありません。「きょう着た」を押すと、ここに並びます。'}</p>}
      <ul>{show.map((d, n) => <Day key={d.date} {...d} onRemove={() => act(() => remove(d), near(n), '[data-log-title]')} />)}</ul>
      {list.length > limit && <Button full className="mt-2" onClick={() => { from.current = list[limit].date; setLimit(limit + MORE); shield(); }}>もっと見る（のこり{list.length - limit}日）</Button>}
    </Card>
  );
}
