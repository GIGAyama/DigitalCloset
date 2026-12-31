import React, { useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate } from '../../lib/date.js';
import { FEELS, eventChoices, feelText } from '../../lib/days.js';
import { dressed, isMain, lastTimes } from '../../lib/calendar.js';
import { Button, Card, cx, inputClass } from '../../ui/index.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { Toggles } from './parts.jsx';
import { useQuickSave, useTypedSave } from './useSaving.js';

const CHOICES = 14;

/** 前に同じ行事があった日の服。1 回押すだけで、この日にも入れられる。 */
function LastTime({ past: { date, events, itemIds }, here, onUse, onDay }) {
  const { today, byId, noteOf } = useCloset();
  const [busy, setBusy] = useState(false);
  const link = useRef(null);
  const items = dressed(itemIds, byId);
  if (!items.length) return null;
  const rest = items.filter((i) => !i.disposedAt && !here.includes(i.id)).map((i) => i.id);
  const same = items.filter((i) => isMain(i) && here.includes(i.id));
  const note = noteOf(date);
  const said = [feelText(note?.feel), note?.memo.trim()].filter(Boolean).join('・');
  const use = async () => {
    setBusy(true);
    // 入れると、このボタンは消える。フォーカスを、すぐそばに残す。
    if (await onUse(rest)) link.current?.focus({ preventScroll: true });
    setBusy(false);
  };
  const useText = !here.length ? 'この服にする' : rest.length < items.length ? 'のこりの服も入れる' : 'この服も入れる';
  return (
    <section aria-label={`前の${events.join('・')}の服`} className="mt-3 p-3 rounded-2xl bg-gray-50 border border-gray-200">
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <h4 className="text-sm font-bold text-gray-900 leading-snug">前の{events.join('・')}</h4>
        <button ref={link} type="button" data-nav={`past-${date}`} onClick={() => onDay(date)} aria-label={`${jpDate(date, today)}をひらく`} className="tap-44 text-xs leading-relaxed text-blue-700 underline underline-offset-2">{jpDate(date, today)}</button>
      </div>
      {said && <p className="text-xs text-gray-700 leading-relaxed line-clamp-2 mt-0.5">{said}</p>}
      <Outfit ids={items.map((i) => i.id)} size="w-14" names={false} className="mt-2" />
      {/* 同じ集まりに同じ服を着ていくのを気にする人のために、知らせるだけにする。止めはしない。 */}
      {same.length > 0 && <p className="text-xs text-gray-700 leading-relaxed mt-2">この日の服と同じ：{same.map((i) => i.name).join('、')}</p>}
      {rest.length > 0 && <Button size="sm" kind="tint" busy={busy} onClick={use} className="mt-2.5">{useText}</Button>}
    </section>
  );
}

/**
 * その日の行事・暑さ寒さ・ひとこと。どれも、押したり書いたりした時点で残る。
 *   here … その日に入れてある服の ID / onUse(ID の並び) … その服を入れる / onDay(日付) … その日を開く
 */
export function DayNote({ day, plan, here, worn, onUse, onDay }) {
  const { notes, noteOf, setNote } = useCloset();
  const note = noteOf(day) || { events: [], feel: '', memo: '' };
  const [events, setEvents] = useQuickSave(note.events, (v) => setNote(day, { events: v }));
  const [feel, setFeel] = useQuickSave(note.feel, (v) => setNote(day, { feel: v }));
  const memo = useTypedSave(`memo_${day}`, note.memo, (v) => setNote(day, { memo: v }));
  // 並びは、開いたときのままにする。押すたびに多い順へ並べ直すと、次に押すボタンが動いてしまう。
  const [choices, setChoices] = useState(() => [...new Set([...eventChoices(notes).slice(0, CHOICES), ...note.events])]);
  const [writing, setWriting] = useState(false);
  const [name, setName] = useState('');
  const other = useRef(null);
  const [memoId, hintId] = [useId(), useId()];

  const done = () => { setWriting(false); setName(''); setTimeout(() => other.current?.focus(), 0); };
  const add = () => {
    const v = name.trim();
    if (v && !choices.includes(v)) setChoices([...choices, v]);   // 外したあとも、もう一度押せるように残す
    if (v && !events.includes(v)) setEvents([...events, v]);
    done();
  };
  const onKeyDown = (e) => {
    // 日本語の変換を決める Enter では、入れない。
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') { e.preventDefault(); add(); }
    if (e.key === 'Escape') { e.preventDefault(); done(); }
  };
  return (
    <Card aria-label="この日のこと" className="!p-4 lg:!p-5 space-y-5">
      <div>
        <h3 className="text-sm font-bold text-gray-900 mb-2">行事</h3>
        <Toggles label="行事" options={[...new Set([...choices, ...events])].map((e) => [e, e])} values={events} onToggle={(e) => setEvents(events.includes(e) ? events.filter((x) => x !== e) : [...events, e])}>
          {!writing && <button ref={other} type="button" onClick={() => setWriting(true)} className="tap-44 px-3.5 py-2 rounded-full text-xs font-bold bg-gray-100 border border-gray-100 text-gray-700 transition hover:bg-gray-200 active:scale-95"><span className="flex items-center gap-1"><Plus size={14} aria-hidden="true" />ほかの行事</span></button>}
        </Toggles>
        {writing && (
          <div className="mt-3">
            <div className="flex gap-2">
              <input autoFocus type="text" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={onKeyDown} aria-label="ほかの行事" aria-describedby={hintId} placeholder="例: 運動会" className={cx(inputClass, 'min-w-0')} />
              <Button kind="blue" onClick={add} className="shrink-0">入れる</Button>
            </div>
            <p id={hintId} className="text-xs text-gray-600 mt-1 ml-1 leading-relaxed">子どもや保護者の名前は、書かないでください。</p>
          </div>
        )}
        {lastTimes(events, day, notes, worn).map((past) => <LastTime key={past.date} past={past} here={here} onUse={onUse} onDay={onDay} />)}
      </div>

      {!plan && (
        <div>
          <h3 className="text-sm font-bold text-gray-900 mb-2">暑さ・寒さ</h3>
          <Toggles even label="着てみて、どうでしたか" options={FEELS} values={[feel]} onToggle={(v) => setFeel(v === feel ? '' : v)} />
        </div>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-2 mb-1.5">
          <label htmlFor={memoId} className="text-sm font-bold text-gray-900">ひとこと</label>
          <span role="status" className="text-xs text-gray-600">{memo.state === 'saved' && '保存しました'}</span>
        </div>
        <textarea id={memoId} rows={2} value={memo.text} onChange={(e) => memo.type(e.target.value)} onBlur={memo.flush} placeholder={plan ? '例: 駅前に18時' : '例: 教室が寒かった'} className={cx(inputClass, 'block resize-y leading-relaxed')} />
      </div>
    </Card>
  );
}
