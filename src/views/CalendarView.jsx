import React, { useEffect, useMemo, useRef } from 'react';
import { useCloset } from '../closet.jsx';
import { useKept, useNav } from '../nav.jsx';
import { dayIn, jpMonth, monthOf, monthSummary, shiftMonth } from '../lib/calendar.js';
import { wornByDay } from '../lib/days.js';
import { NeedItems } from '../ui/NeedItems.jsx';
import { useShortcuts } from '../ui/shortcuts.js';
import { useAnnounce } from '../ui/toast.jsx';
import { DayPanel } from './calendar/DayPanel.jsx';
import { MonthTable } from './calendar/MonthTable.jsx';
import './calendar/calendar.css';

const sumText = ({ days, wears, planDays }) => (days ? `${days}日分・${wears}着` : planDays ? `予定 ${planDays}日分` : '記録なし');

function Calendar({ date, pick, hop }) {
  const { active, byId, wearLogs, notes, today } = useCloset();
  const { go } = useNav();
  const say = useAnnounce();
  const [day, setDay] = useKept('day', date || today);
  // はじめて開いたときだけのことを、詳細などから戻ってきたときに、もう一度しない。
  const [opened, setOpened] = useKept('opened', false);
  const first = useRef({ picking: Boolean(pick) && !opened, arrived: Boolean(hop) && !opened });
  useEffect(() => setOpened(true), [setOpened]);

  // もう無い服の記録は、数にも入れない。写真と「+2」の数が合わなくなる。
  const byDay = useMemo(() => wornByDay(wearLogs.filter((l) => byId.has(l.itemId))), [wearLogs, byId]);
  const worn = useMemo(() => new Map([...byDay].filter(([d]) => d <= today)), [byDay, today]);
  const oldest = useMemo(() => [...byDay.keys(), ...notes.map((n) => n.date)].sort()[0] || today, [byDay, notes, today]);
  const month = monthOf(day);
  const summary = (m) => sumText(monthSummary(m, byDay, today));

  const openDay = (d) => { first.current = {}; setDay(d); };
  const openMonth = (m) => { openDay(dayIn(m, day, today)); say(`${jpMonth(m)}、${summary(m)}`); };
  // 前の行事や 1 年前の日へは、画面を 1 つ進めて移る。見おわって「戻る」と、見ていた日に帰れる。
  const jump = (d) => go({ view: 'main', date: d, hop: Date.now() });
  useShortcuts({ ArrowLeft: () => openMonth(shiftMonth(month, -1)), ArrowRight: () => openMonth(shiftMonth(month, 1)) });

  // 開いたまま日付が変わったら、「きょう」を選んでいた人は、新しいきょうへ。書いている途中なら動かさない。
  const before = useRef(today);
  useEffect(() => {
    const was = before.current;
    before.current = today;
    if (was === today || day !== was || document.activeElement?.matches('input, textarea') || document.querySelector('[aria-modal="true"]')) return;
    setDay(today);
  }, [today, day, setDay]);

  if (!active.length && !byDay.size) return <NeedItems text="服を登録すると、着た日を記録できます。">{null}</NeedItems>;
  return (
    <div className="cal page-body w-full max-w-[88rem] mx-auto animate-in fade-in md:grid md:grid-cols-[minmax(0,1fr)_min(17rem,44%)] md:items-start md:gap-4 md:p-4 lg:grid-cols-[minmax(0,1fr)_min(23rem,44%)] lg:gap-6 lg:p-6 2xl:grid-cols-[minmax(0,1fr)_min(28rem,44%)] short:!grid short:!grid-cols-[minmax(min(20rem,62%),1.35fr)_minmax(0,1fr)] short:!items-stretch short:!gap-0 short:!p-0">
      <MonthTable day={day} onDay={openDay} onMonth={openMonth} byDay={byDay} summary={summary(month)} past={monthOf(oldest) <= shiftMonth(month, -12)} />
      <DayPanel key={day} day={day} byDay={byDay} worn={worn} {...first.current} onDay={jump} />
    </div>
  );
}

/**
 * カレンダー。
 *   date … はじめに開く日。無ければ、きょう / pick … 服を選ぶ窓も開くか
 *   hop  … カレンダーの中で、ほかの日へ進んだしるし。進むたびに変わる。
 *          中身を作り直して、それぞれの画面が、自分の選んだ日を覚えておけるようにする
 */
export default function CalendarView(props) { return <Calendar key={props.hop || 0} {...props} />; }
