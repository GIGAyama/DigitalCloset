import React from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate, shiftDays } from '../../lib/date.js';
import { wornOn } from '../../lib/shelf.js';
import { useNav } from '../../nav.jsx';
import { Button, Photo, cx } from '../../ui/index.jsx';
import { ROOMY, useMedia } from './useMedia.js';

const SHOW = 4;
const box = 'flex-1 basis-[21rem] short:basis-60 min-w-0 flex flex-wrap items-center gap-x-2 md:gap-x-3 gap-y-1 min-h-[48px] short:min-h-[44px] py-1 short:py-0.5 pl-4 pr-2.5 short:pl-3 short:pr-2 rounded-2xl bg-white border border-gray-100 shadow-sm text-left';

/** きょう着た服の帯。朝に開いて、記録がまだなら 1 回押すだけで選びはじめられる。 */
export function Today() {
  const { wearLogs, byId, today } = useCloset();
  const { go } = useNav();
  const roomy = useMedia(ROOMY);
  const on = (date) => wornOn(wearLogs, date).map((id) => byId.get(id)).filter(Boolean);
  const worn = on(today);
  const next = on(shiftDays(today, 1)).length;
  // 狭い画面では「+3」も入れて 4 つまでにし、1 行に収める。2 行になると、そのぶん服の写真が下がる。
  const show = worn.length > SHOW && !roomy ? SHOW - 1 : SHOW;
  const small = worn.length > 2 && 'max-[359px]:w-7 max-[359px]:h-7 short:w-7 short:h-7';
  // 日付は渡さない。渡すと、次の日の朝に続きから開いたとき、きのうの日付のまま記録が始まる。
  const open = (more) => go({ tab: 'calendar', view: 'main', ...more });

  const label = (
    <span className="flex-1 basis-[5.5rem] leading-tight">
      <span className="block text-xs text-gray-600">{jpDate(today, today)}</span>
      <span className="block text-sm font-bold text-gray-900 mt-0.5">きょう着た服</span>
    </span>
  );
  const plan = next > 0 && <span className="max-[359px]:basis-10 short:basis-10 text-xs text-gray-700 leading-tight"><span className="inline-block">あした:</span> <span className="inline-block font-bold">{next}着</span></span>;
  if (!worn.length) return <div className={box}>{label}{plan}<Button size="sm" kind="tint" icon={Plus} data-nav="today" onClick={() => open({ pick: true })} className="short:[&>svg]:hidden">記録する</Button></div>;
  return (
    <button type="button" data-nav="today" onClick={() => open()} className={`${box} hover:bg-gray-50 transition active:scale-[0.99]`}>
      {label}
      <span className="flex -space-x-2">
        {worn.slice(0, show).map((i) => <Photo key={i.id} src={i.imageUrl} width={80} height={80} className={cx('w-9 h-9 rounded-xl border-2 border-white', small)} />)}
        {worn.length > show && <span className={cx('min-w-[2.25rem] h-9 px-1 rounded-xl border-2 border-white bg-gray-100 text-xs font-bold text-gray-700 flex items-center justify-center', small && 'max-[359px]:min-w-[1.75rem] max-[359px]:h-7 short:min-w-[1.75rem] short:h-7')} aria-hidden="true">+{worn.length - show}</span>}
      </span>
      <span className="sr-only">{worn.length}着（{worn.map((i) => i.name).join('、')}）</span>
      {plan}
      <ChevronRight size={18} className="shrink-0 text-gray-500 max-[374px]:hidden short:hidden" aria-hidden="true" />
      <span className="sr-only">カレンダーを開く</span>
    </button>
  );
}
