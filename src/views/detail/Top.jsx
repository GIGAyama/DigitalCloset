import React, { useState } from 'react';
import { Check, Heart, Pencil, RotateCcw, Shirt, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { fullDate } from '../../lib/detail.js';
import { EMPTY_QUERY } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { useReading } from '../../reading.jsx';
import { Button, Card, IconButton, cx } from '../../ui/index.jsx';
import { useTwice } from '../../ui/press.js';
import { useToast } from '../../ui/toast.jsx';
import { useActions } from '../../ui/useActions.js';
import { Erase } from './Goodbye.jsx';
import { OtherDay } from './OtherDay.jsx';
import { useAct } from './useAct.js';
import { useRestore } from './useRestore.js';

const pill = 'px-3 py-1.5 rounded-full bg-gray-100 text-xs font-bold text-gray-700';
// スマホを 200% に拡大した幅では、絵を出さない。ボタンの文字が 1 字ずつ縦に並ぶのを防ぐ。
const slim = 'max-[279px]:[&>svg]:hidden';

/** カテゴリ・色・ブランド・サイズ・季節。押せるものは、同じ条件の服の一覧へ行く。 */
function Marks({ item }) {
  const { setQuery } = useCloset();
  const { go } = useNav();
  // 並べかえは、いまのまま。しぼりこみだけを入れかえる。
  const see = (want) => { setQuery((q) => ({ ...EMPTY_QUERY, sort: q.sort, ...want })); go({ tab: 'closet', view: 'main' }); };
  const seasons = item.seasons.length === 4 ? '一年中' : item.seasons.join('・');
  return (
    <ul className="flex flex-wrap items-center gap-2 mt-2.5">
      {[['category', 'カテゴリ'], ['color', '色'], ['brand', 'ブランド']].map(([key, label]) => item[key] && (
        <li key={key} className="max-w-full">
          {item.disposedAt
            ? <span className={cx('block break-words', pill)}>{item[key]}</span>
            : <button type="button" data-nav={`same-${key}`} onClick={() => see({ [key]: item[key] })} aria-label={`${label}が「${item[key]}」の服を一覧で見る`} className={cx('tap-44 block max-w-full text-left hover:bg-gray-200 transition active:scale-95', pill)}><span className="block break-words">{item[key]}</span></button>}
        </li>
      ))}
      {item.size && <li className="px-1 text-xs text-gray-700">サイズ {item.size}</li>}
      {seasons && <li className="px-1 text-xs text-gray-700">{seasons}</li>}
      <li><Button size="sm" kind="line" icon={Pencil} data-nav="edit" onClick={() => go({ view: 'edit', id: item.id })}>編集する</Button></li>
    </ul>
  );
}

/** まとめて登録したままの服の案内。AI が読んだままの服・まだ読んでいない服・自分で入れると決めて、まだ入れていない服。 */
function Unchecked({ item, act }) {
  const { patchItem } = useCloset();
  const { go } = useNav();
  const { now } = useReading();
  const edit = () => go({ view: 'edit', id: item.id });
  const check = item.todo === 'check' && item.category !== '';
  const text = check ? 'AIが読みとったままです' : item.todo === 'check' ? '名前や色が、まだ入っていません' : now === item.id ? 'AIが読みとっています' : 'AIの読みとり待ちです';
  return (
    <div className={cx('flex items-start gap-2 mt-3 short:mt-2 p-3 rounded-2xl bg-blue-50 text-blue-900', slim)}>
      <Sparkles size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
        <p className="flex-[1_1_11rem] text-sm font-bold leading-relaxed">{text}</p>
        <div className="flex flex-wrap gap-2">
          {check && <Button size="sm" kind="blue" icon={Check} className={slim} onClick={() => act(() => patchItem(item.id, { todo: '' }), '[data-name]')}>これでよい</Button>}
          <Button size="sm" kind="line" icon={Pencil} data-nav="fix" className={slim} onClick={edit}>{check ? '直す' : '自分で入れる'}</Button>
        </div>
      </div>
    </div>
  );
}

/** 着たことを記録する。この画面で、いちばんよく使う所。 */
function Wear({ item, act }) {
  const { wearLogs, today, removeWears } = useCloset();
  const { wear } = useActions();
  const showToast = useToast();
  const [picking, setPicking] = useState(false);
  const mine = wearLogs.filter((l) => l.itemId === item.id && l.date === today);
  const cancel = async () => {
    const undo = await removeWears(mine.map((l) => l.id));
    if (undo) showToast('きょうの記録を取り消しました', 'success', { action: { label: '元に戻す', run: undo } });
    return undo;
  };
  return (
    <div className="flex flex-wrap gap-2 mt-4 short:mt-3">
      {mine.length
        ? (
          <div className="flex-[1_1_12rem] min-h-[56px] flex flex-wrap items-center gap-1 pl-2.5 sm:pl-4 pr-1.5 py-1.5 rounded-2xl bg-blue-50 text-blue-900">
            <p tabIndex={-1} data-worn className="flex-[1_1_5rem] min-w-0 flex items-center gap-1 text-sm font-bold leading-snug outline-none"><Check size={16} strokeWidth={3} className="shrink-0" aria-hidden="true" />きょう着ました</p>
            <Button size="sm" kind="line" onClick={() => act(cancel, '[data-wear]')} aria-label="きょう着た記録を取り消す" className="shrink-0 !px-2.5">取り消す</Button>
          </div>
        )
        : <Button size="lg" kind="main" icon={Shirt} data-wear onClick={() => act(() => wear([item.id]), '[data-worn]')} className={cx('flex-[1_1_9rem] max-[279px]:!px-2', slim)}>きょう着た</Button>}
      <Button aria-label="ほかの日に着たことを記録する" onClick={() => setPicking(true)} className="min-h-[56px] !px-3 !rounded-2xl">ほかの日</Button>
      {picking && <OtherDay item={item} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** 手放した服にだけ出す。いつ・どうしたかと、戻すボタン。 */
function Gone({ item, act, photos, leave }) {
  const restore = useRestore();
  return (
    <div className="mt-4 p-4 rounded-2xl bg-gray-100">
      <p className="text-sm font-bold text-gray-900 leading-relaxed">{fullDate(item.disposedAt)}に手放しました{item.disposedHow && <span className="inline-block">（{item.disposedHow}）</span>}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button kind="main" icon={RotateCcw} onClick={() => act(() => restore(item), '[data-name]')}>クローゼットに戻す</Button>
        <Erase item={item} photos={photos} leave={leave} />
      </div>
    </div>
  );
}

/** 名前と印、着たことの記録（手放した服では、いつ手放したか）。 */
export function Top({ item, photos, leave }) {
  const { patchItem } = useCloset();
  const act = useAct();
  const twice = useTwice();
  return (
    <Card>
      <div className="flex items-start gap-2 -mt-1.5">
        <h2 tabIndex={-1} data-name className="flex-1 min-w-0 pt-2 text-xl font-bold leading-snug text-gray-900 [word-break:normal] min-[360px]:[word-break:auto-phrase] [overflow-wrap:anywhere] outline-none">{item.name}</h2>
        {!item.disposedAt && (
          <IconButton label="お気に入り" icon={Heart} aria-pressed={item.favorite} onClick={() => !twice() && patchItem(item.id, { favorite: !item.favorite })}
            className={cx('-mr-2.5', item.favorite ? 'text-red-700 hover:bg-red-50 [&>svg]:fill-current' : 'text-gray-600 hover:bg-gray-100')} />
        )}
      </div>
      <Marks item={item} />
      {item.disposedAt
        ? <Gone item={item} act={act} photos={photos} leave={leave} />
        : <>{item.todo && <Unchecked item={item} act={act} />}<Wear item={item} act={act} /></>}
    </Card>
  );
}
