import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { fromYmd, jpDate, shiftDays } from '../../lib/date.js';
import { feelText } from '../../lib/days.js';
import { byWeek, dressed, weekName } from '../../lib/calendar.js';
import { Button, Dialog, cx } from '../../ui/index.jsx';
import { Thumb } from './parts.jsx';

const STEP = 8;       // 一度に出す週の数。1 年ぶんを一度に描くと、開くのが遅くなる
const YEAR = 362;     // 「1 年前の今ごろ」。同じ週の終わりのほうの日も入るよう、少し手前から探す

/** 1 日ぶん。日付と、その日に着た服の写真。 */
const Row = ({ date, items, note, plan, on, first, onPick }) => {
  const more = [...(note?.events || []), feelText(note?.feel)].filter(Boolean).join('・');
  return (
    <li>
      <button type="button" data-date={date} data-first={first || undefined} onClick={() => onPick(date)} aria-label={`${jpDate(date, date)}をひらく。${plan ? '着る予定 ' : ''}${items.length}着${more && `、${more}`}`}
        className={cx('w-full min-h-[72px] px-2 py-2 flex items-center gap-3 text-left rounded-xl transition hover:bg-gray-50 active:bg-blue-50', on && 'bg-blue-50 ring-2 ring-inset ring-blue-700')}>
        <span className="shrink-0 w-[3.25rem] leading-tight">
          <span className="block text-base font-bold text-gray-900 tabular-nums">{Number(date.slice(8))}日</span>
          <span className="block text-xs text-gray-700">{'日月火水木金土'[fromYmd(date).getDay()]}曜日</span>
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex flex-wrap gap-1.5">
            {items.map((i) => <Thumb key={i.id} item={i} className={cx('w-14 h-14', plan && 'border-2 border-dashed border-gray-600')} />)}
          </span>
          {(more || plan) && <span className="block text-xs text-gray-700 mt-1">{[plan && '着る予定', more].filter(Boolean).join('・')}</span>}
        </span>
      </button>
    </li>
  );
};

/**
 * 着た服を、日ごとに並べて見る窓。「先週は何を着たか」「去年の今ごろは」を、1 日ずつ押さずに見わたせる。
 *   day … 選んでいる日。そこから見はじめる / onPick(日付) … その日を開く
 */
export function DayRows({ day, byDay, onPick, onClose }) {
  const { today, byId, notes, noteOf } = useCloset();
  const list = useRef(null);
  const weeks = useMemo(() => byWeek([...byDay.keys(), ...notes.filter((n) => n.events.length).map((n) => n.date)]), [byDay, notes]);
  const days = useMemo(() => weeks.flatMap((w) => w.dates), [weeks]);
  const start = days.find((d) => d <= day) || days[days.length - 1];
  const weekAt = (d) => weeks.findIndex((w) => w.dates.includes(d));
  const [count, setCount] = useState(() => Math.max(weekAt(start), 0) + STEP);
  const [jump, setJump] = useState('');
  // 1 年前のころに記録が無いのに「1年前」と言って、もっと前の日へ連れていかない。
  const around = days.find((d) => d <= shiftDays(jump || day, -YEAR));
  const yearAgo = around >= shiftDays(jump || day, -YEAR - 21) ? around : '';
  const goBack = () => { setCount((c) => Math.max(c, weekAt(yearAgo) + STEP)); setJump(yearAgo); };
  useEffect(() => {
    if (!jump) return;
    const row = list.current?.querySelector(`[data-date="${jump}"]`);
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
  }, [jump]);

  return (
    <Dialog open sheet onClose={onClose} title="日ごとに見る" footer={yearAgo && <Button icon={History} onClick={goBack} className="w-full">1年前の今ごろを見る</Button>}>
      <div ref={list} className="max-w-xl mx-auto">
        {weeks.slice(0, count).map(({ from, dates }) => (
          <section key={from} className="mb-3">
            <h3 className="text-xs font-bold text-gray-700 px-2 py-1.5 bg-gray-50 rounded-lg">{weekName(from, today)}</h3>
            <ul>
              {dates.map((date) => <Row key={date} date={date} items={dressed(byDay.get(date), byId)} note={noteOf(date)} plan={date > today} on={date === (jump || day)} first={date === start} onPick={onPick} />)}
            </ul>
          </section>
        ))}
        {weeks.length > count && <Button icon={ChevronDown} onClick={() => setCount(count + STEP)} className="w-full">もっと前の日を見る</Button>}
      </div>
    </Dialog>
  );
}
