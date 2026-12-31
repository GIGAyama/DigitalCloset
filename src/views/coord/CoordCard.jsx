import React from 'react';
import { Check, Pencil, Shirt, Sparkles, Trash2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { coordName, wearable } from '../../lib/coords.js';
import { useNav } from '../../nav.jsx';
import { Button, Card, NameTitle, Stars } from '../../ui/index.jsx';
import { shield } from '../../ui/press.js';
import { useToast } from '../../ui/toast.jsx';
import { useActions } from '../../ui/useActions.js';
import { Away } from './Away.jsx';
import { WornLine } from './WornLine.jsx';
import { Clothes } from './look.jsx';

// 幅 320px の端末でも 3 つが 1 行に並ぶよう、せまいときは印をはぶく。
const SLIM = '!px-3 max-[359px]:[&_svg]:hidden';

/** 自分のコーデ 1 組。★はその場で付けられる。 */
export function CoordCard({ coord }) {
  const { byId, wears, today, saveCoord, removeCoord } = useCloset();
  const { go } = useNav();
  const { wear } = useActions();
  const showToast = useToast();
  const name = coordName(coord, byId);
  const ids = wearable(coord.itemIds, byId);
  const worn = ids.length > 0 && ids.every((id) => wears.get(id)?.last === today);

  // 着たボタンは押せなくなるので、フォーカスをとなりの「直す」に移す。
  const wearIt = async (e) => {
    const next = e.currentTarget.nextElementSibling;
    if (await wear(ids)) next.focus({ preventScroll: true });
  };
  const remove = async (e) => {
    // 消した 1 組といっしょにフォーカスも消えるので、となりの 1 組へ移す。
    const box = e.currentTarget.closest('li');
    const near = box?.nextElementSibling || box?.previousElementSibling;
    const undo = await removeCoord(coord.id);
    if (!undo) return;
    shield();
    near?.focus({ preventScroll: true });
    showToast(`「${name}」を消しました`, 'success', { action: { label: '元に戻す', run: undo } });
  };

  return (
    <Card as="article" className="h-full flex flex-col">
      <NameTitle text={name} className="font-bold text-gray-900 leading-snug" />
      <Stars value={coord.rating} label={`「${name}」の評価`} onChange={(rating) => saveCoord({ id: coord.id, rating })} />
      {coord.itemIds.some((id) => byId.has(id)) ? <Clothes ids={coord.itemIds} className="mt-1" /> : <p className="text-sm text-gray-700">この組み合わせの服は、もう残っていません。</p>}
      {coord.memo && <p className="text-sm text-gray-800 mt-3 leading-relaxed whitespace-pre-wrap break-words line-clamp-3">{coord.memo}</p>}
      {coord.reason && <p className="flex gap-1.5 text-xs text-gray-700 mt-3 leading-relaxed"><Sparkles size={14} className="shrink-0 mt-0.5 text-blue-700" aria-hidden="true" /><span className="line-clamp-2">{coord.reason}</span></p>}
      <Away ids={ids} />
      {/* 着られる服が 1 着だけになった組は、「この組み合わせで着た」日を数えられない。 */}
      {ids.length === 1 ? <div className="h-3" aria-hidden="true" /> : <WornLine ids={coord.itemIds} className="my-3" />}
      <div className="flex flex-wrap gap-2 mt-auto" onClickCapture={shield}>
        {worn ? <Button icon={Check} disabled className={SLIM}>きょう着ました</Button>
          : ids.length > 0 && <Button kind="tint" icon={Shirt} className={SLIM} aria-label={`「${name}」をきょう着る`} onClick={wearIt}>きょう着る</Button>}
        <Button icon={Pencil} className={SLIM} data-nav={`coord-${coord.id}`} aria-label={`「${name}」を直す`} onClick={() => go({ view: 'coordEdit', id: coord.id })}>直す</Button>
        <Button icon={Trash2} className={SLIM} aria-label={`「${name}」を消す`} onClick={remove}>消す</Button>
      </div>
    </Card>
  );
}
