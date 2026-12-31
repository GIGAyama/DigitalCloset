import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { ALL, filterItems, sortItems, valuesOf } from '../lib/items.js';
import { Chips, ItemTile, cx, inputClass } from './index.jsx';

/**
 * 服を選ぶ一覧。カレンダー・コーデ作成・AI スタイリストで使う。
 * selected … 選んでいる服の ID の配列 / onToggle(id) … 押したとき
 * done     … もう記録してある服など、選べない服の ID / doneNote … その服に出す文
 * sort     … 並び順（SORTS か 'often'）。'' なら、渡した並びのまま。並べた側の順（合いそうな順など）を保ちたいときに使う
 * 手元に無い服（洗濯中・しまってある など）には、その置き場所を出す。選んでから気づくのでは遅いので。
 */
export function ItemPicker({ items, selected, onToggle, done = [], doneNote = '記録ずみ', sort = 'often', className }) {
  const { wears, categories } = useCloset();
  const [text, setText] = useState('');
  const [category, setCategory] = useState(ALL);
  const list = useMemo(() => sortItems(filterItems(items, { text, category }, wears), sort, wears), [items, text, category, sort, wears]);
  const names = useMemo(() => valuesOf(items, 'category', categories), [items, categories]);
  return (
    <div className={className}>
      {items.length > 9 && (
        <label className="relative block mb-2">
          <span className="sr-only">服をさがす</span>
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-600" aria-hidden="true" />
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="名前・ブランド・色でさがす" className={cx(inputClass, 'pl-10')} />
        </label>
      )}
      {names.length > 1 && <Chips label="カテゴリでしぼる" options={[ALL, ...names]} value={category} onChange={setCategory} className="mb-3" />}
      {list.length === 0
        ? <p className="text-sm text-gray-600 text-center py-8">合う服がありません</p>
        : (
          <div className="tile-grid-sm">
            {list.map((i) => <ItemTile key={i.id} item={i} selected={selected.includes(i.id)} disabled={done.includes(i.id)} note={done.includes(i.id) ? doneNote : i.place} onClick={() => onToggle(i.id)} />)}
          </div>
        )}
    </div>
  );
}
