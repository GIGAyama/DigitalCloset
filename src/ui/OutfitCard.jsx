import React from 'react';
import { Bookmark, CalendarPlus, Check, Shirt, ThumbsDown } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { Button, Card, cx } from './index.jsx';
import { Outfit } from './Outfit.jsx';
import { shield } from './press.js';
import { useToast } from './toast.jsx';
import { useOutfit } from './useOutfit.js';

/**
 * AI が選んだコーデ 1 組。きょうのおすすめ・AI スタイリスト・相談の答えで、同じ形にする。
 *   reason    … 選んだわけ / memo … 保存して残すほうの、わけ（その日の天気のことをのぞいたもの）。省くと reason
 *   title     … 上に出す小さな見出し（「案1」など）
 *   date      … 着る日。省くと、きょう。先の日付なら、着る予定に入れる
 *   onDislike … 渡すと「合わない」のボタンが出る。もうすすめないようにするのは、ここで行う
 *   children  … ボタンの並びの最後に足すもの
 */
export function OutfitCard({ itemIds, reason, memo, title, date, onDislike, children, className }) {
  const { saveCoord, removeCoord } = useCloset();
  const { when, isToday, worn, wear, saved, save, open, busy } = useOutfit({ itemIds, reason, memo, date });
  const showToast = useToast();
  // 着たボタンは押せなくなるので、フォーカスをとなりの「コーデに保存」に移す。
  const wearIt = async (e) => {
    const next = e.currentTarget.nextElementSibling;
    if (await wear()) next.focus({ preventScroll: true });
  };
  const dislike = async () => {
    // 一覧には出さず、「この組み合わせは合わない」という印だけを残す。
    const c = await saveCoord({ itemIds, rating: 1, hidden: true });
    if (!c) return;
    onDislike(itemIds);
    showToast('この組み合わせは、もうすすめません', 'success', { action: { label: '元に戻す', run: () => removeCoord(c.id) } });
  };

  return (
    <Card as="article" className={cx('short:!p-4', className)}>
      {title && <h3 className="text-xs font-bold text-blue-700 mb-2">{title}</h3>}
      <Outfit wrap ids={itemIds} />
      {reason && <p className="text-sm text-gray-700 leading-relaxed mt-3">{reason}</p>}
      <div className="flex flex-wrap gap-2 mt-4" onClickCapture={shield}>
        {worn ? <Button icon={Check} disabled>{isToday ? 'きょうの服に記録ずみ' : `${when}の予定に入れました`}</Button>
          : <Button kind="main" icon={isToday ? Shirt : CalendarPlus} onClick={wearIt}>{when}着る</Button>}
        {saved ? <Button icon={Check} data-nav={`saved-${saved.id}`} onClick={open}>保存ずみ</Button> : <Button kind="tint" icon={Bookmark} busy={busy} onClick={save}>コーデに保存</Button>}
        {onDislike && !saved && <Button icon={ThumbsDown} onClick={dislike}>合わない</Button>}
        {children}
      </div>
    </Card>
  );
}
