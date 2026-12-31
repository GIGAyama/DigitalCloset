import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Bookmark, Camera, Layers, Shirt, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { useNav } from '../../nav.jsx';
import { ago, jpDate } from '../../lib/date.js';
import { dressed, quickSets } from '../../lib/calendar.js';
import { sameSet } from '../../lib/items.js';
import { Button, Card, Name, Photo, cx } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useActions } from '../../ui/useActions.js';
import { CoordDialog } from './CoordDialog.jsx';
import { DayNote } from './DayNote.jsx';
import { LastYear } from './LastYear.jsx';
import { MirrorDialog } from './MirrorDialog.jsx';
import { PickDialog } from './PickDialog.jsx';

/** その日の服の 1 着。押すと詳細。右上の × で、この日の記録から外す。 */
function Worn({ item, plan, onRemove }) {
  const { go } = useNav();
  const away = plan ? item.place : '';   // 着る予定の服が洗濯中なら、前もって分かるように
  return (
    <li className="relative">
      <button type="button" data-nav={`worn-${item.id}`} onClick={() => go({ view: 'detail', id: item.id })} aria-label={`${item.name}${away && `（${away}）`}の詳細をひらく`} className="block w-full text-left rounded-2xl transition active:scale-95">
        <span className="block relative rounded-2xl overflow-hidden">
          <Photo src={item.imageUrl} className={cx('aspect-square w-full rounded-2xl', plan ? 'border-2 border-dashed border-gray-500' : 'border border-gray-200', item.disposedAt && 'opacity-50 grayscale')} />
          {away && <span className="absolute inset-x-0 bottom-0 bg-gray-900 text-white text-xs font-bold text-center py-0.5">{away}</span>}
        </span>
        <Name text={`${item.disposedAt ? '手放した服：' : ''}${item.name}`} className="line-clamp-2 text-xs text-gray-700 mt-1 px-0.5 leading-snug" />
      </button>
      <button type="button" data-off onClick={onRemove} aria-label={`${item.name}を外す`} title="外す" className="tap-44 absolute top-1 right-1 w-7 h-7 rounded-full bg-white text-gray-800 border border-gray-300 shadow-sm flex items-center justify-center transition hover:bg-gray-100 active:scale-90"><X size={16} aria-hidden="true" /></button>
    </li>
  );
}

/**
 * 選んだ日。着た服（先の日付なら、着る予定）・行事・暑さ寒さ・ひとこと・1 年前の今ごろ。
 *   byDay … 日付 → 服の ID / worn … そのうち、きょうまでのもの
 *   picking … はじめから、服を選ぶ窓を開いておくか / arrived … ほかの日から、ここへ移ってきたところか
 *   onDay(日付) … ほかの日を開く
 */
export function DayPanel({ day, byDay, worn, picking, arrived, onDay }) {
  const { today, byId, wearLogs, notes, noteOf, coords, removeWears } = useCloset();
  const { go } = useNav();
  const { wear } = useActions();
  const showToast = useToast();
  const [sheet, setSheet] = useState(picking ? 'pick' : '');
  // 窓を閉じても、選んだ服は残しておく。まちがえて外側を押しただけで、選び直しにならないように。
  const [chosen, setChosen] = useState([]);
  const [recorded, setRecorded] = useState(0);
  const title = useRef(null);
  const list = useRef(null);
  const gone = useRef(null);
  const titleId = useId();

  const plan = day > today;
  const items = useMemo(() => dressed(byDay.get(day), byId), [byDay, byId, day]);
  const here = items.map((i) => i.id);
  const events = noteOf(day)?.events || [];
  const can = (id) => byId.has(id) && !byId.get(id).disposedAt && !here.includes(id);
  const close = () => setSheet('');

  const record = async (ids) => {
    if (!(await wear(ids, day))) return false;
    setChosen([]);
    close();
    setRecorded((n) => n + 1);
    return true;
  };
  // 小さい画面では、着た服の写真が月の表の下にかくれる。入ったことが見えるところまで送る。
  useEffect(() => {
    if (recorded) list.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [recorded]);
  const remove = async (item, n) => {
    gone.current = { id: item.id, n };
    // 前の版には、同じ日に同じ服を 2 回記録できるものがあった。1 度で全部外す。
    const undo = await removeWears(wearLogs.filter((l) => l.date === day && l.itemId === item.id).map((l) => l.id));
    if (undo) showToast(`「${item.name}」を外しました`, 'success', { action: { label: '元に戻す', run: undo } }); else gone.current = null;
  };
  // 外すと、押したボタンごと消える。フォーカスを次の服へ移して、キーボードの人が先頭からやり直さなくてよいようにする。
  useEffect(() => {
    if (!gone.current || items.some((i) => i.id === gone.current.id)) return;
    const rest = list.current?.querySelectorAll('[data-off]') || [];
    (rest[Math.min(gone.current.n, rest.length - 1)] || title.current).focus({ preventScroll: true });
    gone.current = null;
  }, [items]);

  useEffect(() => { if (arrived) title.current.focus({ preventScroll: true }); }, [arrived]);

  const pick = { day, plan, chosen, onChoose: setChosen, done: here, onRecord: record, onClose: close };
  const usual = items.filter((i) => !i.disposedAt).map((i) => i.id);
  return (
    <div className="p-3 sm:p-4 md:p-0 space-y-3 md:space-y-4 short:!p-3 short:!space-y-3">
      <Card aria-labelledby={titleId} className="!p-4 lg:!p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h2 id={titleId} ref={title} tabIndex={-1} className="text-lg font-bold text-gray-900 leading-snug focus:outline-none">{jpDate(day, today)}</h2>
            <p className="text-xs text-gray-600">{ago(day, today)}{items.length > 0 && `・${plan ? '着る予定' : '着た服'} ${items.length}着`}</p>
          </div>
          <Button kind="main" icon={Shirt} data-nav="pick" onClick={() => setSheet('pick')}>服を選ぶ</Button>
        </div>
        {items.length > 0
          ? (
            <ul ref={list} aria-label={plan ? '着る予定の服' : '着た服'} className="scroll-mt-20 scroll-mb-24 grid grid-cols-[repeat(auto-fill,minmax(min(5.25rem,45%),1fr))] gap-x-2.5 gap-y-3 mt-4">
              {items.map((i, n) => <Worn key={i.id} item={i} plan={plan} onRemove={() => remove(i, n)} />)}
            </ul>
          )
          : <p className="text-sm text-gray-600 leading-relaxed mt-3">{plan ? '着る服を先に決めておくと、朝に迷いません。' : 'この日の服は、まだ記録していません。'}</p>}
        <div className="flex flex-wrap gap-x-2 gap-y-2.5 mt-4">
          <Button size="sm" icon={Layers} onClick={() => setSheet('coord')}>コーデから入れる</Button>
          {!plan && <Button size="sm" icon={Camera} onClick={() => setSheet('mirror')}>鏡の写真から</Button>}
          {usual.length > 1 && !coords.some((c) => !c.hidden && sameSet(c.itemIds, usual)) && <Button size="sm" icon={Bookmark} data-nav="save-coord" onClick={() => go({ view: 'coordEdit', items: usual })}>この組をコーデに保存</Button>}
        </div>
      </Card>

      <DayNote day={day} plan={plan} here={here} worn={worn} onUse={(ids) => wear(ids, day)} onDay={onDay} />
      <LastYear day={day} worn={worn} onDay={onDay} />

      {sheet === 'pick' && <PickDialog {...pick} sets={quickSets({ date: day, today, events, notes, worn, can })} />}
      {sheet === 'coord' && <CoordDialog {...pick} />}
      {sheet === 'mirror' && <MirrorDialog {...pick} onList={() => setSheet('pick')} />}
    </div>
  );
}
