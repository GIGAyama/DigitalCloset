import React, { useEffect, useRef, useState } from 'react';
import { Layers, Plus, Search, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { COORD_SORTS, COORD_STARS, COORD_VIEW, arrangeCoords } from '../../lib/coords.js';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Empty, Heading, Select, cx, inputClass } from '../../ui/index.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { CoordCard } from './CoordCard.jsx';
import { useSettle } from './look.jsx';

const MANY = 6;   // これより多いときだけ、探す・しぼるを出す

/** 自分のコーデの一覧。coords … 「合わない」の印の無いもの / box … 上の画面から、ここへ送るための ref */
export function MyCoords({ coords: mine, box }) {
  const { byId, wears } = useCloset();
  const { go } = useNav();
  const say = useAnnounce();
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [view, setView] = useKept('view', COORD_VIEW);
  // 並びは、選び直したときだけ決め直す。★を付けたり着たりしたとたんに動くと、押していた 1 組を見うしなう。
  const lineUp = (v) => ({ known: new Set(mine.map((c) => c.id)), ids: arrangeCoords(mine, v, byId, wears).map((c) => c.id) });
  const [order, setOrder] = useState(() => lineUp(view));
  const change = (patch) => {
    const next = { ...view, ...patch };
    const line = lineUp(next);
    setView(next);
    setOrder(line);
    clearTimeout(timer.current);
    if (!patch.sort) timer.current = setTimeout(() => say(`${line.ids.length}組です`), 700);
  };
  const all = new Map(mine.map((c) => [c.id, c]));
  const list = [...mine.filter((c) => !order.known.has(c.id)), ...order.ids.map((id) => all.get(id)).filter(Boolean)];
  const narrowed = Boolean(view.text.trim() || view.star);
  const many = mine.length > MANY || narrowed;
  useSettle(box, !mine.length ? 'empty' : list.length ? 'list' : 'none');

  const make = (kind) => (
    <>
      <Button kind={kind} icon={Plus} data-nav="coord-new" onClick={() => go({ view: 'coordEdit' })}>自分で作る</Button>
      <Button kind="tint" icon={Sparkles} data-nav="stylist" onClick={() => go({ view: 'stylist' })}>AIに条件を伝えて作る</Button>
    </>
  );
  const select = (label, value, options, onChange, width) => (
    <span className={cx('block sm:flex-none', width)}><Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="!pl-2.5 !pr-8">{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</Select></span>
  );
  const sorter = select('並べかえ', view.sort, Object.entries(COORD_SORTS), (sort) => change({ sort }), 'flex-1 min-w-[min(13rem,100%)]');

  return (
    <section ref={box} tabIndex={-1} aria-label="自分のコーデ" className="outline-none scroll-mt-4 min-w-0">
      <Heading icon={Layers} className="min-h-9" action={mine.length > 0 && <span className="shrink-0 text-sm text-gray-700">{narrowed ? `${mine.length}組のうち${list.length}組` : `${mine.length}組`}</span>}>自分のコーデ</Heading>
      {mine.length === 0 ? (
        <Empty icon={Layers} title="保存したコーデは、まだありません" text="気に入った組み合わせを残しておくと、朝すぐに選べます。">{make('main')}</Empty>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {make('main')}
            {mine.length > 1 && !many && sorter}
          </div>
          {many && (
            <div className="flex flex-wrap gap-2 mb-4">
              <label className="relative block w-full sm:w-auto sm:flex-1">
                <span className="sr-only">コーデをさがす</span>
                <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-600" aria-hidden="true" />
                <input type="search" data-search value={view.text} onChange={(e) => change({ text: e.target.value })} placeholder="名前や服の名前でさがす" className={cx(inputClass, 'pl-10')} />
              </label>
              {sorter}
              {select('★でしぼる', view.star, COORD_STARS, (star) => change({ star }), 'flex-1 min-w-[7rem]')}
            </div>
          )}
          {list.length === 0 ? (
            <div className="text-center py-10">
              <p className="text-sm text-gray-700 mb-4">合うコーデがありません</p>
              <Button onClick={() => change({ text: '', star: '' })}>しぼりこみをやめる</Button>
            </div>
          ) : (
            <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))]">
              {list.map((c) => <li key={c.id} tabIndex={-1} className="min-w-0 rounded-3xl"><CoordCard coord={c} /></li>)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
