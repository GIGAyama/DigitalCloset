import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCheck, Clock, Loader2 } from 'lucide-react';
import { useReading } from '../../reading.jsx';
import { Button, Card, Photo, cx } from '../../ui/index.jsx';

const SHOWN = 12;

/**
 * まだ AI が読んでいない服（items）。読んでいるところと、止まっているときにできること。
 *   done   … この画面を開いてから読み終わった服。印を付けて残す
 *   onSelf … AI に頼まず、自分で入れる
 */
export function Unread({ items, done, onSelf }) {
  const { state, now, error, start, pause } = useReading();
  const [stopping, setStopping] = useState(false);
  const all = [...items, ...done];
  const n = items.length;
  const reading = n > 0 && state === 'reading';
  const Icon = reading ? Loader2 : n ? Clock : CheckCheck;
  // 「とめる」と「AIに読んでもらう」は、押すと入れかわる。消えたボタンの代わりに、出てきたほうへフォーカスを移す。
  const box = useRef(null);
  const press = (run) => (e) => { box.current = e.currentTarget.closest('section'); run(); };
  useEffect(() => { if (document.activeElement === document.body) box.current?.querySelector('button')?.focus({ preventScroll: true }); }, [reading]);
  return (
    <Card className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-h-[36px]">
        <Icon size={20} className={cx('shrink-0', reading ? 'animate-spin text-blue-700' : 'text-gray-600')} aria-hidden="true" />
        <h2 className="flex-[1_1_7rem] min-w-0 text-sm font-bold text-gray-900 leading-snug">{reading ? `のこり${n}着を読んでいます` : n ? `まだ読んでいない服が${n}着あります` : 'ぜんぶ読み終わりました'}</h2>
        {reading && <Button size="sm" kind="line" busy={stopping} onClick={press(() => { setStopping(true); pause(); })}>{stopping ? 'とめています' : 'とめる'}</Button>}
      </div>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 py-1">
        {all.slice(0, SHOWN).map((i, k) => (
          <span key={i.id} className={cx('relative shrink-0 w-12 h-12 rounded-xl overflow-hidden', i.id === now && 'ring-2 ring-blue-700')}>
            <Photo src={i.imageUrl} className="w-full h-full" />
            {k >= n && <span className="absolute inset-0 bg-black/40 text-white flex items-center justify-center"><Check size={22} strokeWidth={3} aria-hidden="true" /></span>}
          </span>
        ))}
        {all.length > SHOWN && <span className="shrink-0 self-center text-xs font-bold text-gray-700 px-1">ほか{all.length - SHOWN}着</span>}
      </div>
      {error && <p role="alert" className="text-sm text-red-800 bg-red-50 rounded-xl p-3 leading-relaxed">{error}</p>}
      {n > 0 && !reading && (
        <div className="flex flex-wrap gap-2">
          <Button kind="tint" onClick={press(() => { setStopping(false); start(); })}>AIに読んでもらう</Button>
          <Button kind="line" onClick={onSelf}>自分で入れる</Button>
        </div>
      )}
    </Card>
  );
}
