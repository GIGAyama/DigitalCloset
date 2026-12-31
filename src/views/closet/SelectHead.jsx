import React, { useCallback, useMemo, useState } from 'react';
import { useBackToClose } from '../../nav.jsx';
import { Button } from '../../ui/index.jsx';
import { useShortcuts } from '../../ui/shortcuts.js';

/**
 * まとめて選ぶ。しぼりこみを変えても、選んだ服は残る（トップスから 1 着、ボトムスから 1 着、と選べる）。
 *   ids … 選んでいる服の ID（Set）。選んでいないときは null / items … その服 / text … いまの様子を伝える文
 */
export const useSelection = (active) => {
  const [ids, setIds] = useState(null);
  const start = useCallback(() => setIds(new Set()), []);
  const end = useCallback(() => setIds(null), []);
  const toggle = useCallback((id) => setIds((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; }), []);
  const setAll = useCallback((list, on) => setIds((now) => { const next = new Set(now); list.forEach((i) => (on ? next.add(i.id) : next.delete(i.id))); return next; }), []);
  const items = useMemo(() => (ids ? active.filter((i) => ids.has(i.id)) : []), [active, ids]);
  useBackToClose(ids !== null, end);
  useShortcuts(ids ? { Escape: end } : {});
  return { ids, items, text: items.length ? `${items.length}着を選んでいます` : '服を選んでください', start, end, toggle, setAll };
};

/** さがす欄の代わりに出す、選んでいる数。同じ高さにして、カードの位置が動かないようにする。 */
export function SelectHead({ selection: { ids, items, text, end, setAll }, list }) {
  const all = list.length > 0 && list.every((i) => ids.has(i.id));
  const hidden = items.filter((i) => !list.includes(i)).length;
  return (
    <div className="flex-1 min-h-[48px] short:min-h-[44px] flex flex-wrap items-center gap-2">
      <p className="flex-1 basis-28 leading-tight">
        <span className="block font-bold text-gray-900">{text}</span>
        {hidden > 0 && <span className="block text-xs text-gray-600 mt-0.5">うち{hidden}着は、しぼりこみで隠れています</span>}
      </p>
      <span className="flex gap-2">
        {list.length > 0 && <Button size="sm" kind="tint" onClick={() => setAll(list, !all)}>{all ? '全部外す' : '全部選ぶ'}</Button>}
        <Button size="sm" kind="tint" onClick={end}>やめる</Button>
      </span>
    </div>
  );
}
