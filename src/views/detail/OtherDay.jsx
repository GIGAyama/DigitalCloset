import React, { useRef, useState } from 'react';
import { useCloset } from '../../closet.jsx';
import { jpDate, shiftDays } from '../../lib/date.js';
import { isDay } from '../../lib/items.js';
import { Button, Chips, Dialog, Field, inputClass } from '../../ui/index.jsx';
import { useActions } from '../../ui/useActions.js';
import { useAct } from './useAct.js';

// 年を打っている途中の「0002年」のような日付を、そのまま記録しないための幅。
const FIRST = '1980-01-01';
const AHEAD = 366;
// iPhone の日付の欄は、そのままだと箱からはみ出し、文字が真ん中に寄る。空にすると、つぶれる。
const dateClass = `${inputClass} min-w-0 appearance-none [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:min-h-[1.5em]`;

/** きょうのほかの日を選んで、着た日（先の日付なら、着る予定）に記録する窓。 */
export function OtherDay({ item, onClose }) {
  const { today, wearLogs } = useCloset();
  const { wear } = useActions();
  const act = useAct();
  const [date, setDate] = useState(() => shiftDays(today, -1));
  const [error, setError] = useState('');
  const input = useRef(null);
  const ok = isDay(date) && date >= FIRST && date <= shiftDays(today, AHEAD);
  const later = ok && date > today;
  const done = ok && wearLogs.some((l) => l.itemId === item.id && l.date === date);
  const day = ok ? jpDate(date, today) : '';
  const pick = (value) => { setDate(value); setError(''); };

  const save = (e) => {
    e.preventDefault();
    if (!ok) { setError('日付を選んでください（1年先まで選べます）'); input.current?.focus(); return; }
    act(async () => { if (await wear([item.id], date)) onClose(); });
  };
  return (
    <Dialog open onClose={onClose} title="着た日・着る日を選ぶ">
      <form onSubmit={save} noValidate>
        <Chips wrap label="近い日から選ぶ" options={[[shiftDays(today, -1), 'きのう'], [shiftDays(today, -2), 'おととい'], [shiftDays(today, 1), 'あした']]} value={date} onChange={pick} className="my-3" />
        <Field label="日付" error={error}>
          <input ref={input} type="date" value={date} min={FIRST} max={shiftDays(today, AHEAD)} aria-invalid={Boolean(error)} onChange={(e) => pick(e.target.value)} className={dateClass} />
        </Field>
        <p role="status" className="min-h-[3rem] mt-3 text-sm text-gray-700 leading-relaxed">
          {done ? `${day}は、もう${later ? '着る予定に入れて' : '記録して'}あります。` : later ? `${day}は先の日付なので、「着る予定」に入れます。` : ok ? `${day}に着た服として記録します。` : ''}
        </p>
        <div className="flex flex-wrap gap-3 mt-3">
          <Button onClick={onClose} className="flex-[1_1_7rem]">キャンセル</Button>
          <Button kind="main" type="submit" className="flex-[1_1_7rem]">{later ? '予定に入れる' : '記録する'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
