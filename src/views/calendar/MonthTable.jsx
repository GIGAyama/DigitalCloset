import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { fromYmd, jpDate } from '../../lib/date.js';
import { dayByKey, dressed, jpMonth, monthDays, monthOf, shiftMonth } from '../../lib/calendar.js';
import { Button, IconButton, cx } from '../../ui/index.jsx';
import { DayRows } from './DayRows.jsx';
import { MonthDialog } from './MonthDialog.jsx';
import { Thumb } from './parts.jsx';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const weekColor = (n) => ['text-red-700', '', '', '', '', '', 'text-blue-700'][n] || 'text-gray-700';

/** 1 日のます目。31 個あるので、中身が変わったものだけを描きなおす（memo）。 */
const Day = memo(function Day({ cell: { date, items, events }, isToday, plan, selected, onPick }) {
  const label = [jpDate(date, date), items.length && `${plan ? '着る予定 ' : ''}${items.length}着`, ...events].filter(Boolean).join('、');
  return (
    <button type="button" tabIndex={selected ? 0 : -1} aria-pressed={selected} aria-current={isToday ? 'date' : undefined} aria-label={label} onClick={() => onPick(date)}
      className={cx('cal-day min-w-0 overflow-hidden flex px-0.5 py-px lg:p-1.5 text-left transition focus-visible:relative focus-visible:z-10', selected ? 'cal-on bg-blue-50 ring-2 ring-inset ring-blue-700' : 'bg-white hover:bg-gray-50 active:bg-blue-50')}>
      <span className="cal-in flex-1 min-w-0 flex flex-col justify-between">
        <span className="cal-top flex items-center justify-between gap-0.5">
          <span className={cx('cal-num shrink-0 min-w-[1.375rem] h-[1.375rem] px-0.5 inline-flex items-center justify-center rounded-full text-xs lg:text-sm tabular-nums', selected || isToday ? 'font-bold' : 'font-medium', isToday ? 'bg-blue-700 text-white forced-colors:border' : weekColor(fromYmd(date).getDay()))}>{Number(date.slice(8))}</span>
          {events.length > 0 && (
            <>
              <span className="cal-dot shrink-0 w-2 h-2 mr-1 rounded-full bg-gray-700 forced-colors:border" />
              <span className="cal-short shrink-0 text-xs leading-none font-bold text-gray-800">{events[0].slice(0, 2)}</span>
              <span className="cal-name min-w-0 truncate text-xs font-bold text-gray-800">{events.join('・')}</span>
            </>
          )}
        </span>
        {/* 写真を小さくして全部入れると、どの服か分からない。大きく見せられる分だけを出す。 */}
        {items.length > 0 && (
          <span className="flex flex-wrap items-end gap-0.5 text-xs leading-none font-bold text-gray-700">
            {items.slice(0, 2).map((i, n) => <Thumb key={i.id} item={i} className={cx('cal-thumb', n > 0 && 'cal-second', plan && 'border-2 border-dashed border-gray-600')} />)}
            {items.length > 1 && <span className="cal-more1">+{items.length - 1}</span>}
            {items.length > 2 && <span className="cal-more2">+{items.length - 2}</span>}
          </span>
        )}
      </span>
    </button>
  );
});

/** 画面の高さから表の高さを引いたものを、--spare に入れておく（使い道は calendar.css）。週の数や文字の大きさで変わるので、測る。 */
const useSpare = (box) => useEffect(() => {
  const main = box.current.closest('main');
  const watch = new ResizeObserver(() => box.current?.parentElement.style.setProperty('--spare', `${main.clientHeight - box.current.offsetHeight}px`));
  watch.observe(box.current);
  watch.observe(main);
  return () => watch.disconnect();
}, [box]);

/**
 * 月の表。
 *   day … 選んでいる日 / onDay(日付) … 日を選ぶ / onMonth('2026-11') … 月を移る
 *   byDay … 日付 → 服の ID / summary … 月の名前の下に書く文 / past … 1 年前か、それより前の記録があるか
 */
export function MonthTable({ day, onDay, onMonth, byDay, summary, past }) {
  const { today, byId, noteOf } = useCloset();
  const [choosing, setChoosing] = useState(false);
  const [listing, setListing] = useState(false);
  const box = useRef(null);
  useSpare(box);
  const table = useRef(null);
  const follow = useRef(false);   // 選んだ日へ、フォーカスも移すか
  const finger = useRef(null);
  const help = useId();
  const month = monthOf(day);
  const yearAgo = `1年前の${jpMonth(shiftMonth(month, -12))}を見る`;
  const { blanks, rest, cells } = useMemo(() => {
    const { days, ...space } = monthDays(month);
    return { ...space, cells: days.map((date) => ({ date, items: dressed(byDay.get(date), byId), events: noteOf(date)?.events || [] })) };
  }, [month, byDay, byId, noteOf]);

  const last = useRef(day);
  useEffect(() => {
    // 「1年前」は、押すと消えることがある。フォーカスもいっしょに消えたら、選んだ日へ移す。
    const lost = last.current !== day && document.activeElement === document.body;
    last.current = day;
    if (!follow.current && !lost) return;
    follow.current = false;
    table.current?.querySelector('[aria-pressed="true"]')?.focus();
  }, [day]);
  const move = (to) => { follow.current = true; onDay(to); };
  const onKeyDown = (e) => {
    const to = !e.altKey && !e.ctrlKey && !e.metaKey && dayByKey(e.key, day, today);
    if (!to) return;
    e.preventDefault();
    move(to);
  };

  // 横にはらうと、月が変わる。縦に送る指・2 本指の拡大・画面の端から戻る操作と取りちがえない。
  const onTouchStart = (e) => { const [t] = e.touches; finger.current = e.touches.length === 1 && t.clientX > 24 && !(window.visualViewport?.scale > 1.05) ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null; };
  const onTouchEnd = (e) => {
    const from = finger.current;
    finger.current = null;
    if (!from || e.touches.length) return;
    const [dx, dy] = [e.changedTouches[0].clientX - from.x, e.changedTouches[0].clientY - from.y];
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2 && e.timeStamp - from.at < 800) onMonth(shiftMonth(month, dx < 0 ? 1 : -1));
  };

  return (
    <section aria-label="月の表" className="cal-side bg-white border-b border-gray-200 md:border md:rounded-3xl md:shadow-sm md:p-3 lg:p-4 short:!p-0 short:!rounded-none short:!border-0 short:!border-r short:!shadow-none">
      <div ref={box} className="cal-box">
        <div className="flex flex-wrap items-center px-1 md:px-0 md:pb-2 short:!px-1 short:!pb-0">
          <IconButton label="前の月" icon={ChevronLeft} onClick={() => onMonth(shiftMonth(month, -1))} />
          <h2 className="cal-month text-base">
            <button type="button" onClick={() => setChoosing(true)} aria-haspopup="dialog" aria-label={`${jpMonth(month)}、${summary}。年と月を選ぶ`} className="w-full min-h-[44px] px-1 rounded-xl text-left leading-tight whitespace-nowrap transition hover:bg-gray-100 active:scale-95">
              <span className="flex items-center gap-1 font-bold text-gray-900">{jpMonth(month)}<ChevronDown size={16} className="shrink-0 text-gray-600" aria-hidden="true" /></span>
              <span className="block text-xs font-normal text-gray-600">{summary}</span>
            </button>
          </h2>
          <IconButton label="次の月" icon={ChevronRight} onClick={() => onMonth(shiftMonth(month, 1))} />
          <div className="cal-tools ml-auto pr-1 md:pr-0 short:!pr-1 flex items-center gap-1 whitespace-nowrap">
            {day !== today && <Button size="sm" onClick={() => move(today)} className="cal-today !px-2.5">きょう</Button>}
            {past && <Button size="sm" onClick={() => onMonth(shiftMonth(month, -12))} aria-label={yearAgo} title={yearAgo} className="cal-ago !px-2.5">1年前</Button>}
            {byDay.size > 0 && <IconButton label="日ごとに見る" icon={List} onClick={() => setListing(true)} aria-haspopup="dialog" />}
          </div>
        </div>
        <div aria-hidden="true" className="grid grid-cols-7 text-center text-xs font-bold leading-5">
          {WEEK.map((w, n) => <span key={w} className={weekColor(n)}>{w}</span>)}
        </div>
        <p id={help} className="sr-only">矢印のキーで日を移れます。PageUp と PageDown で月が変わります。</p>
        <div ref={table} role="group" aria-label={`${jpMonth(month)}の日`} aria-describedby={help} data-keys onKeyDown={onKeyDown} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="grid grid-cols-7 gap-px p-px bg-gray-200 touch-pan-y touch-pinch-zoom">
          {Array.from({ length: blanks }, (_, n) => <span key={`a${n}`} className="bg-gray-50" />)}
          {cells.map((cell) => <Day key={cell.date} cell={cell} isToday={cell.date === today} plan={cell.date > today} selected={cell.date === day} onPick={onDay} />)}
          {Array.from({ length: rest }, (_, n) => <span key={`z${n}`} className="bg-gray-50" />)}
        </div>
      </div>
      {listing && <DayRows day={day} byDay={byDay} onPick={(d) => { setListing(false); onDay(d); }} onClose={() => setListing(false)} />}
      {choosing && <MonthDialog month={month} byDay={byDay} onPick={(m) => { setChoosing(false); onMonth(m); }} onClose={() => setChoosing(false)} />}
    </section>
  );
}
