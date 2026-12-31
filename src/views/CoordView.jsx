import React, { useEffect, useMemo, useRef } from 'react';
import { Layers, Moon } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { shiftDays } from '../lib/date.js';
import { wornByDay } from '../lib/days.js';
import { useKept } from '../nav.jsx';
import { Button, Page, cx } from '../ui/index.jsx';
import { NeedItems } from '../ui/NeedItems.jsx';
import { isEvening } from './closet/memory.js';
import { DayPick } from './coord/DayPick.jsx';
import { LastYear } from './coord/LastYear.jsx';
import { MyCoords } from './coord/MyCoords.jsx';
import { Recorded } from './coord/Recorded.jsx';
import { useSettle } from './coord/look.jsx';

/**
 * コーデのタブ。きょうのおすすめ・去年の今ごろ・自分のコーデを、上から並べる。
 *   pick  … クローゼットの一覧の 3 組から来たとき。はじめに見せる案（0 から）。見出しを押して来たなら null
 *   ahead … あしたの分から見せるか。書いてなければ、夜だけ
 */
export default function CoordView({ pick, ahead = isEvening() }) {
  const { active, coords, today, wearLogs } = useCloset();
  const byDay = useMemo(() => wornByDay(wearLogs), [wearLogs]);
  const mine = useMemo(() => coords.filter((c) => !c.hidden), [coords]);
  const box = useRef(null);
  const list = useRef(null);
  const tomorrow = shiftDays(today, 1);
  const worn = byDay.get(today);
  const plan = byDay.get(tomorrow);
  // どの日のおすすめを見たいか。一覧の 3 組から来たときは、もう着る服を決めてあっても、その 3 組を見せる。ほかは、夜か、押したときに、あしたの分を考える。
  // 記録や予定を直したら、また「記録ずみです」から見せるよう、どの記録のときに頼まれたかを覚える。
  const now = [worn, plan].map((ids) => ids?.join() || 'まだ').join('/');
  const came = pick !== undefined;
  const [want, setWant] = useKept('want', { day: ahead && (came || !plan) ? tomorrow : came ? today : '', now });
  const open = (want.now === now && want.day) || (worn ? '' : today);   // おすすめを出す日。きょうを記録してあれば、空文字
  const see = (day) => setWant({ day, now });
  const picking = Boolean(open);
  useSettle(box, open || 'recorded');
  // 来たときの指示は、1 度だけ。あしたの分に切りかえたときに、また送らないように。
  const hint = useRef(pick ?? null);
  useEffect(() => { hint.current = null; }, []);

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
                ? <DayPick key={open} date={open} spot={hint.current} onClose={() => see('')} />
                : <Recorded worn={worn} plan={plan} tomorrow={tomorrow} onAhead={() => see(tomorrow)} />}
              {open === today && !plan && <Button full kind="line" icon={Moon} className="mt-3" onClick={() => see(tomorrow)}>あしたの服を考える</Button>}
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
