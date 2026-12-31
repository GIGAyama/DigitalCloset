import React from 'react';
import { CalendarDays, CheckCircle2, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate } from '../../lib/date.js';
import { useNav } from '../../nav.jsx';
import { Button, Card, Heading } from '../../ui/index.jsx';
import { Clothes } from './look.jsx';

/** きょうの服を、もう記録してあるとき。plan … あしたの予定に入れた服 */
export function Recorded({ worn, plan, tomorrow, onAhead }) {
  const { today, noteOf } = useCloset();
  const { go } = useNav();
  const events = noteOf(tomorrow)?.events || [];
  const open = (date) => go({ tab: 'calendar', view: 'main', date });
  return (
    <>
      <Heading icon={CheckCircle2} className="min-h-9">きょうは記録ずみです</Heading>
      <Card>
        <Clothes ids={worn} />
        {plan && (
          <>
            <h3 className="text-sm font-bold text-gray-900 mt-5 mb-2">あしたの予定<span className="ml-2 font-medium text-gray-700">{[jpDate(tomorrow, today), ...events].join('・')}</span></h3>
            <Clothes ids={plan} />
          </>
        )}
        <div className="flex flex-wrap gap-2 mt-4">
          {!plan && <Button kind="main" icon={Sparkles} onClick={onAhead}>あしたの服を考える</Button>}
          <Button icon={CalendarDays} data-nav="calendar" onClick={() => open(plan ? tomorrow : today)}>カレンダーで直す</Button>
        </div>
      </Card>
    </>
  );
}
