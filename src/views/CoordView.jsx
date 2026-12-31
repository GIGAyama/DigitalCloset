import React, { useMemo, useRef } from 'react';
import { Layers, Moon } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { shiftDays } from '../lib/date.js';
import { wornByDay } from '../lib/days.js';
import { useKept } from '../nav.jsx';
import { Button, Page, cx } from '../ui/index.jsx';
import { NeedItems } from '../ui/NeedItems.jsx';
import { DayPick } from './coord/DayPick.jsx';
import { LastYear } from './coord/LastYear.jsx';
import { MyCoords } from './coord/MyCoords.jsx';
import { Recorded } from './coord/Recorded.jsx';
import { useSettle } from './coord/look.jsx';

/** コーデのタブ。きょうのおすすめ・去年の今ごろ・自分のコーデを、上から並べる。 */
export default function CoordView() {
  const { active, coords, today, wearLogs } = useCloset();
  const byDay = useMemo(() => wornByDay(wearLogs), [wearLogs]);
  const mine = useMemo(() => coords.filter((c) => !c.hidden), [coords]);
  const box = useRef(null);
  const list = useRef(null);
  const tomorrow = shiftDays(today, 1);
  const worn = byDay.get(today);
  const plan = byDay.get(tomorrow);
  // あしたの服は、押したときだけ考える。きょうの記録を直したら、また「記録ずみです」から見せるよう、どの記録のときに押したかを覚える。
  const [ahead, setAhead] = useKept('ahead', '');
  const now = worn?.join() || 'まだ';
  const open = ahead === now && !plan ? tomorrow : !worn ? today : '';   // おすすめを出す日。きょうを記録してあれば、空文字
  const picking = Boolean(open);
  useSettle(box, open || 'recorded');

  const toList = () => {
    list.current?.scrollIntoView({ block: 'start' });
    list.current?.focus({ preventScroll: true });
  };
  const enough = active.length > 1;
  return (
    <Page width="max-w-[96rem]">
      <div className={cx('grid gap-7 items-start', enough && 'lg:gap-6 lg:grid-cols-[min(25rem,44%)_minmax(0,1fr)]')}>
        <div className="space-y-7 min-w-0">
          <NeedItems need={2} text="トップスとボトムスのように2着あると、AIがきょうのコーデを選べます。">
            <section ref={box} tabIndex={-1} aria-label={picking ? `${open === today ? 'きょう' : 'あした'}のおすすめ` : 'きょうの服'} className="outline-none scroll-mt-4">
              {picking
                ? <DayPick key={open} date={open} onClose={() => setAhead('')} />
                : <Recorded worn={worn} plan={plan} tomorrow={tomorrow} onAhead={() => setAhead(now)} />}
              {open === today && !plan && <Button full kind="line" icon={Moon} className="mt-3" onClick={() => setAhead(now)}>あしたの服を考える</Button>}
              {mine.length > 0 && <Button full kind="line" icon={Layers} className="mt-3 lg:hidden" onClick={toList}>自分のコーデから選ぶ（{mine.length}組）</Button>}
            </section>
            <LastYear byDay={byDay} date={picking ? open : today} open={picking} />
          </NeedItems>
        </div>
        {(enough || mine.length > 0) && <MyCoords coords={mine} box={list} />}
      </div>
    </Page>
  );
}
