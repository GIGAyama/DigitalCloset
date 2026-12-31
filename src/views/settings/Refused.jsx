import React, { useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { coordName, fromTop } from '../../lib/coords.js';
import { jpDate, ymd } from '../../lib/date.js';
import { Button, Dialog } from '../../ui/index.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useAct } from '../detail/useAct.js';
import { GoRow, Lead } from './parts.jsx';

/**
 * 「合わない」と答えた組み合わせ。コーデの一覧には出ないので、ここで見返して、取り消せるようにする。
 * 1 組も無ければ、何も出さない。
 */
export function Refused() {
  const { coords, byId, today, removeCoord } = useCloset();
  const showToast = useToast();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const list = coords.filter((c) => c.hidden && c.itemIds.some((id) => byId.has(id)));
  if (!list.length) return null;

  const title = `すすめない組み合わせ（${list.length}組）`;
  const cancel = (c, n) => {
    const near = list[n + 1] || list[n - 1];
    act(async () => {
      const undo = await removeCoord(c.id);
      if (!undo) return false;
      if (!near) setOpen(false);
      showToast('「合わない」を取り消しました', 'success', { action: { label: '元に戻す', run: undo } });
      return true;
    }, near && `[data-refused="${CSS.escape(near.id)}"]`, '[data-nav="disposed"]');
  };
  return (
    <>
      <GoRow icon={ThumbsDown} title="すすめない組み合わせ" note="AIに「合わない」と答えたもの" count={`${list.length}組`} onClick={() => setOpen(true)} />
      <Dialog open={open} sheet onClose={() => setOpen(false)} title={title}>
        <Lead>「合わない」と答えた組み合わせです。AIは、もうすすめません。取り消すと、またすすめることがあります。</Lead>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.map((c, n) => (
            <li key={c.id} className="flex flex-col p-3.5 rounded-2xl border border-gray-200">
              <Outfit wrap link={false} ids={fromTop(c.itemIds, byId)} className="flex-1 content-start" />
              <div className="mt-3 flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                {c.createdAt > 0 && <p className="mr-auto text-xs text-gray-600">{jpDate(ymd(new Date(c.createdAt)), today)}に答えました</p>}
                <Button size="sm" kind="line" data-refused={c.id} onClick={() => cancel(c, n)} aria-label={`取り消す（${coordName(c, byId)}）`}>取り消す</Button>
              </div>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
