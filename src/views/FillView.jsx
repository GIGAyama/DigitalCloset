import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CircleCheck, Shirt } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { lacks } from '../lib/itemEdit.js';
import { presetYear, valuesOf } from '../lib/items.js';
import { useKept, useNav } from '../nav.jsx';
import { PhotoViewer } from '../ui/PhotoViewer.jsx';
import { useToast } from '../ui/toast.jsx';
import { Button, Card, Chips, Empty, Page, cx } from '../ui/index.jsx';
import { useHere } from '../ui/useHere.js';
import { FillRow } from './edit/FillRow.jsx';
import { KINDS, useFill } from './edit/useFill.js';

const CALL = { price: '値段', purchaseYear: '購入年', size: 'サイズ' };
const TIP = {
  price: 'もらった服は 0 と入れます。分からない服は、飛ばしてかまいません。',
  purchaseYear: '分からない服は、飛ばしてかまいません。',
  size: '前に使ったサイズは、押すだけで入ります。分からない服は、飛ばしてかまいません。',
};
const kindLabel = (kind, count) => <>{CALL[kind]}<span className="sm:hidden">なし</span><span className="max-sm:hidden">が無い服</span> {count}</>;
const progress = (all, filled) => {
  if (!all || !filled) return all ? `のこり${all}着` : '';
  return filled < all ? `${all}着のうち${filled}着に入れました` : `${all}着すべてに入れました`;
};
const show = (el) => { el.focus(); el.scrollIntoView({ block: 'center' }); };

/** 同じカテゴリの服で使ったサイズを、よく使う順に。改行でつないで返す。 */
const useSizes = (items) => useMemo(() => {
  const found = new Map();
  return (category) => {
    if (!found.has(category)) found.set(category, valuesOf(items.filter((i) => i.category === category), 'size').slice(0, 8).join('\n'));
    return found.get(category);
  };
}, [items]);

/** 購入年の空いた服ぜんぶに、登録した年を入れるボタン。 */
function FillYears({ list }) {
  const { patchItems } = useCloset();
  const showToast = useToast();
  const run = async (e) => {
    const now = e.currentTarget.parentElement.querySelector('[aria-pressed="true"]');
    const undo = await patchItems(list.map((i) => ({ id: i.id, purchaseYear: presetYear('', i.createdAt || undefined) })));
    if (!undo) return;
    showToast(`${list.length}着に、登録した年を入れました`, 'success', { action: { label: '元に戻す', run: undo } });
    now.focus({ preventScroll: true });   // このボタンは見えなくなるので、上の「購入年」へ
  };
  // 無くなっても、場所は空けておく。下の服が動くと、打ちまちがえる。
  return <Button kind="line" onClick={run} className={cx('mb-3', !list.length && 'invisible')}>のこり{list.length}着に、登録した年を入れる</Button>;
}

/** 値段・購入年・サイズの空いた服に、続けて入れる。 */
export default function FillView() {
  const { items, active } = useCloset();
  const { back, setTab } = useNav();
  const showToast = useToast();
  const here = useHere();
  const box = useRef(null);
  const [viewing, setViewing] = useState(null);
  const closeView = useCallback(() => setViewing(null), []);
  const { kind, setKind, missing, rows, drafts, check, type, leave, put, findBad, keep } = useFill();
  const sizes = useSizes(items);
  const fieldOf = (id) => box.current.querySelector(`[data-fill="${CSS.escape(id)}"]`);

  const now = useRef(null);
  now.current = { kind, rows, drafts };
  const on = useMemo(() => ({
    type, leave, put, view: setViewing,
    /** 下にある、まだ入れていない服へ進む。もう無ければ［終わる］へ。 */
    next: (id) => {
      if (!check(id)) { fieldOf(id).focus(); return; }
      const all = now.current.rows;
      const to = all.slice(all.findIndex((i) => i.id === id) + 1).find((i) => lacks(i, now.current.kind) && !now.current.drafts[i.id]?.text.trim());
      if (to) show(fieldOf(to.id)); else box.current.closest('main').querySelector('[data-save]').focus();
    },
    move: (id, n) => { const all = now.current.rows; const to = all[all.findIndex((i) => i.id === id) + n]; if (to) show(fieldOf(to.id)); },
  }), [type, leave, put, check]);

  // キーボードのある端末では、開いたらすぐ打てるように。指の端末では、いきなりキーボードを出さない。
  const [begun, setBegun] = useKept('begun', false);
  useEffect(() => {
    if (begun) return;
    setBegun(true);
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) box.current?.querySelector('[data-fill]')?.focus({ preventScroll: true });
  }, [begun, setBegun]);

  const finish = async () => {
    const bad = findBad();
    if (!bad) { if (await keep() && here.current) back(); return; }
    flushSync(() => setKind(bad.kind));
    check(bad.id);
    showToast(`読めない${CALL[bad.kind]}があります。直すか、空にしてください`, 'error');
    show(fieldOf(bad.id));
  };

  if (!active.length) return <Empty icon={Shirt} title="まだ服がありません"><Button kind="main" onClick={() => setTab('closet')}>クローゼットへ</Button></Empty>;
  if (!rows.length && KINDS.every((k) => !missing[k].length)) {
    return <Empty icon={CircleCheck} title="値段・購入年・サイズは、ぜんぶ入っています"><Button kind="main" onClick={() => setTab('stats')}>ダッシュボードへ</Button></Empty>;
  }
  return (
    <Page bar={(
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p role="status" className="flex-1 min-w-[6rem] text-sm font-bold text-gray-700 leading-snug">{progress(rows.length, rows.filter((i) => !lacks(i, kind)).length)}</p>
        <Button kind="main" data-save onClick={finish} className="shrink-0 w-32 md:w-48">終わる</Button>
      </div>
    )}>
      <div ref={box}>
        <Chips wrap label="入れるもの" value={kind} onChange={setKind} options={KINDS.map((k) => [k, kindLabel(k, missing[k].length)])} />
        {rows.length > 0 && <p className="text-sm text-gray-700 my-3 leading-relaxed">{TIP[kind]}</p>}
        {kind === 'purchaseYear' && rows.length > 1 && <FillYears list={missing.purchaseYear.filter((i) => !drafts[i.id]?.text.trim())} />}
        {rows.length > 0 && (
          <Card as="ul" className="!p-4 md:!p-5 divide-y divide-gray-100">
            {rows.map((i) => <FillRow key={`${kind}:${i.id}`} item={i} kind={kind} draft={drafts[i.id]} sizes={kind === 'size' ? sizes(i.category) : ''} on={on} />)}
          </Card>
        )}
        {!rows.length && <Empty icon={CircleCheck} title={`${CALL[kind]}は、ぜんぶ入っています`} />}
      </div>
      <PhotoViewer src={viewing?.imageUrl} alt={viewing?.name} onClose={closeView} />
    </Page>
  );
}
