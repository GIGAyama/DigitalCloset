import React, { useMemo, useState } from 'react';
import { Layers, Plus, Star } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { useNav } from '../../nav.jsx';
import { coordOrder, dressed } from '../../lib/calendar.js';
import { coordName, wearable } from '../../lib/coords.js';
import { Button, Dialog, Empty, Name, cx } from '../../ui/index.jsx';
import { Thumb } from './parts.jsx';
import { wearTitle } from './PickDialog.jsx';

/** 保存したコーデから 1 組を選んで入れる窓。押すと、すぐ記録して閉じる（知らせに「元に戻す」が付く）。 */
export function CoordDialog({ day, plan, done, onRecord, onClose }) {
  const { today, coords, byId } = useCloset();
  const { go } = useNav();
  const [busy, setBusy] = useState('');
  const saved = useMemo(() => coords.filter((c) => !c.hidden), [coords]);
  // 手放した服だけのコーデは、入れられないので出さない。
  const list = useMemo(() => coordOrder(saved.filter((c) => wearable(c.itemIds, byId).length), byId, day), [saved, byId, day]);
  const use = async (c, ids) => { setBusy(c.id); if (!(await onRecord(ids))) setBusy(''); };
  return (
    <Dialog open sheet onClose={onClose} title={wearTitle(day, today)}>
      {list.length === 0
        ? (
          <Empty icon={Layers} title={saved.length ? 'いま着られるコーデは、ありません' : '保存したコーデは、まだありません'} text="コーデを保存しておくと、1回押すだけで着た服を記録できます。">
            <Button kind="main" icon={Plus} data-nav="new-coord" onClick={() => go({ view: 'coordEdit' })}>コーデを作る</Button>
          </Empty>
        )
        : (
          <>
            <p className="text-sm text-gray-700 mb-3">入れるコーデを押してください。</p>
            <ul className="grid sm:grid-cols-2 gap-3">
              {list.map((c) => {
                const items = dressed(c.itemIds, byId);
                const ids = items.filter((i) => !i.disposedAt && !done.includes(i.id)).map((i) => i.id);
                const name = coordName(c, byId);
                const away = items.filter((i) => i.disposedAt).length;
                return (
                  <li key={c.id}>
                    <button type="button" disabled={!ids.length || Boolean(busy)} onClick={() => use(c, ids)} aria-label={`${name}${c.rating ? `、★${c.rating}` : ''}、${ids.length ? `${ids.length}着を入れる` : plan ? '予定ずみ' : '記録ずみ'}`}
                      className="w-full h-full flex flex-col text-left p-3 rounded-2xl border border-gray-300 bg-white transition hover:bg-gray-50 active:scale-[0.98] disabled:bg-gray-50">
                      <span className="flex items-start justify-between gap-2">
                        <Name text={name} className="min-w-0 text-sm font-bold text-gray-900 leading-snug line-clamp-2" />
                        {c.rating > 0 && <span className="shrink-0 inline-flex items-center gap-0.5 text-xs font-bold leading-5 text-gray-700"><Star size={14} className="fill-amber-400 text-amber-700" aria-hidden="true" />{c.rating}</span>}
                      </span>
                      <span className="flex flex-wrap gap-1.5 mt-2">
                        {items.map((i) => <Thumb key={i.id} item={i} className={cx('w-14 h-14 !rounded-xl', i.disposedAt && 'opacity-50 grayscale')} />)}
                      </span>
                      {(away > 0 || !ids.length) && <span className="block text-xs text-gray-600 mt-2">{ids.length ? `手放した服${away}着は入れません` : plan ? '予定に入れてあります' : '記録してあります'}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
    </Dialog>
  );
}
