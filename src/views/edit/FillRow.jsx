import React, { memo } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { yearOf } from '../../lib/date.js';
import { LABELS, lacks } from '../../lib/itemEdit.js';
import { presetYear, toYear, yen } from '../../lib/items.js';
import { Button, Chips, IconButton, Photo, cx, inputClass } from '../../ui/index.jsx';

const EXAMPLE = { price: '例: 3990', purchaseYear: '不明', size: '例: M' };

/** 入れる欄。保存できると、右のはしに印が付く。 */
function Entry({ item, kind, value, error, done, on }) {
  const { id, name } = item;
  const isYear = kind === 'purchaseYear';
  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) on.next(id); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on.move(id, e.key === 'ArrowDown' ? 1 : -1); }
  };
  return (
    <span className={cx('relative flex-1', isYear ? 'min-w-[4rem]' : 'min-w-[5.5rem]')}>
      <input data-fill={id} aria-label={`${name}の${LABELS[kind]}${kind === 'price' ? '（円）' : ''}`} aria-invalid={Boolean(error)} aria-describedby={error ? `fill-${id}` : undefined}
        value={value} onChange={(e) => on.type(id, e.target.value)} onBlur={() => on.leave(id)} onKeyDown={onKeyDown}
        inputMode={kind === 'size' ? 'text' : 'numeric'} enterKeyHint="next" autoComplete="off" autoCapitalize="characters" maxLength={isYear ? 8 : 30}
        placeholder={EXAMPLE[kind]} className={cx(inputClass, isYear ? '!pl-1.5 !pr-5 text-center' : 'pl-3 pr-7')} />
      {done && <Check size={isYear ? 16 : 18} strokeWidth={3} role="img" aria-label="入れました" className={cx('absolute top-1/2 -translate-y-1/2 text-blue-700 pointer-events-none', isYear ? 'right-1' : 'right-2')} />}
    </span>
  );
}

/** 購入年の欄と、その左右の − ＋。 */
function YearEntry(props) {
  const { item, value, on } = props;
  const year = Number(toYear(value, item.createdAt || undefined));
  // 空のときは、登録した年から選びはじめる。買ったのは、その年か、少し前のことが多い。
  const step = (n) => on.put(item.id, String(year ? year + n : presetYear('', item.createdAt || undefined)));
  const look = 'text-gray-700 bg-gray-100 hover:bg-gray-200 aria-disabled:opacity-40';
  const newest = year >= Number(yearOf());
  return (
    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:flex-1 md:min-w-0">
      <IconButton label={`${item.name}の購入年を1年前にする`} icon={Minus} onClick={() => step(-1)} className={look} />
      <Entry {...props} />
      {/* disabled にしない。今年まで進めたところでフォーカスが外れて、キーボードの居場所が無くなる。 */}
      <IconButton label={`${item.name}の購入年を1年あとにする`} icon={Plus} aria-disabled={newest} onClick={() => !newest && step(1)} className={look} />
    </div>
  );
}

/**
 * まとめて入れる画面の、服 1 着。
 *   kind … 'price' | 'purchaseYear' | 'size' / draft … 打ちかけ { text, error }。無ければ undefined
 *   sizes … サイズの候補を改行でつないだもの。配列でわたすと、1 着保存するたびに、すべての行を描き直す
 *   on   … { type(ID, 文字), leave(ID), put(ID, 文字), next(ID), move(ID, 1 か -1), view(服) }
 */
export const FillRow = memo(function FillRow({ item, kind, draft, sizes, on }) {
  const { id, name } = item;
  const value = draft?.text ?? String(item[kind] ?? '');
  const entry = { item, kind, value, error: draft?.error, done: !draft && !lacks(item, kind), on };
  const isYear = kind === 'purchaseYear';
  const added = presetYear('', item.createdAt || undefined);
  const filled = Boolean(value.trim());
  return (
    <li className="flex flex-wrap gap-3 py-4 first:pt-0 last:pb-0">
      <button type="button" onClick={() => on.view(item)} aria-label={`${name}の写真を大きく見る`} className="shrink-0 self-start w-16 h-16 rounded-2xl overflow-hidden border border-gray-200 active:scale-[0.98] transition"><Photo src={item.imageUrl} className="w-full h-full" /></button>
      <div className={cx('flex-1 min-w-[min(10rem,100%)]', isYear ? 'lg:flex lg:gap-5' : 'md:flex md:gap-5')}>
        <div className="flex-1 min-w-0 mb-1.5 md:pt-1">
          <p className="text-sm font-bold text-gray-900 leading-snug line-clamp-2">{name}</p>
          <p className="text-xs text-gray-600 mt-0.5 truncate">{[item.category, item.brand].filter(Boolean).join('・')}</p>
        </div>
        <div className={isYear ? 'md:max-w-[25rem] lg:w-[25rem] lg:shrink-0' : 'md:w-64 lg:w-80 md:shrink-0'}>
          <div className="flex flex-wrap md:flex-nowrap items-center gap-2">
            {isYear ? <YearEntry {...entry} /> : <Entry {...entry} />}
            {isYear && <span className="flex-1 min-w-[5.5rem] md:flex-none"><Button size="sm" kind="tint" aria-label={`${name}に、登録した年 ${added}を入れる`} onClick={() => on.put(id, added)} className="md:whitespace-nowrap">登録した年 {added}</Button></span>}
            {/* 押しても、欄からフォーカスを外さない。外れると、端末のキーボードが 1 着ごとに閉じて、また開く。 */}
            <Button kind={draft && filled ? 'tint' : 'line'} onMouseDown={(e) => e.preventDefault()} onClick={() => on.next(id)}
              aria-label={filled ? `${name}の次へ` : `${name}の${LABELS[kind]}は、あとで入れる`} className="shrink-0 w-16 !px-1 whitespace-nowrap">{filled ? '次へ' : 'あとで'}</Button>
          </div>
          {draft?.error && <p id={`fill-${id}`} role="alert" className="text-xs font-bold text-red-700 mt-1 ml-1 leading-relaxed">{draft.error}</p>}
          {kind === 'price' && !draft && item.price > 1000000 && <p className="text-xs text-gray-700 mt-1 ml-1">{yen(item.price)}で合っていますか？</p>}
          {/* 候補が無い服にも場所を取っておく。サイズを 1 つ入れて候補が増えたときに、下の服が動かないように。 */}
          {kind === 'size' && <div className="mt-2 min-h-[2.125rem]">{sizes && <Chips label={`${name}のサイズの候補`} options={sizes.split('\n')} value={item.size} onChange={(v) => on.put(id, v)} />}</div>}
        </div>
      </div>
    </li>
  );
});
