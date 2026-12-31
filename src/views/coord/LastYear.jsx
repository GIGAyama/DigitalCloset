import React, { useRef } from 'react';
import { CalendarPlus, History, Shirt } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { wearable } from '../../lib/coords.js';
import { ago, jpDate } from '../../lib/date.js';
import { feelText, lastYear } from '../../lib/days.js';
import { sameSet } from '../../lib/items.js';
import { Button, Card, Heading } from '../../ui/index.jsx';
import { useActions } from '../../ui/useActions.js';
import { Away } from './Away.jsx';
import { Clothes, useSettle } from './look.jsx';

/** 去年の今ごろに着ていた服。date … どの日の 1 年前か / open … その日の服がまだなら、そのまま入れられる */
export function LastYear({ byDay, date, open }) {
  const { byId, today, noteOf } = useCloset();
  const { wear } = useActions();
  const box = useRef(null);
  useSettle(box, `${date} ${open}`);
  // 同じ組み合わせが続いていたときは、ちがうものを見せる。
  const days = lastYear(byDay, date).filter((d) => wearable(d.itemIds, byId).length > 1)
    .filter((d, n, all) => all.findIndex((x) => sameSet(x.itemIds, d.itemIds)) === n).slice(0, 2);
  if (!days.length) return null;
  return (
    <section ref={box} tabIndex={-1} aria-label="去年の今ごろ" className="outline-none scroll-mt-4">
      <Heading icon={History}>去年の今ごろ</Heading>
      <Card as="ul" className="!py-0 divide-y divide-gray-200">
        {days.map((d) => {
          const note = noteOf(d.date);
          const about = [...(note?.events || []), feelText(note?.feel)].filter(Boolean).join('・');
          const ids = wearable(d.itemIds, byId);
          return (
            <li key={d.date} className="py-5">
              <h3 className="text-sm font-bold text-gray-900 mb-2">{jpDate(d.date, today)}{about && <span className="ml-2 font-medium text-gray-700">{about}</span>}</h3>
              <Clothes ids={d.itemIds} />
              {open && <Away ids={ids} />}
              {open && <Button kind="tint" className="mt-3" icon={date === today ? Shirt : CalendarPlus} onClick={() => wear(ids, date)}>{ago(date, today)}着る</Button>}
            </li>
          );
        })}
      </Card>
    </section>
  );
}
