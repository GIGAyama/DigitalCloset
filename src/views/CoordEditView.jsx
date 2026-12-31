import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, Shirt, Sparkles, Trash2 } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { byFit, coordName, wearable } from '../lib/coords.js';
import { sameSet } from '../lib/items.js';
import { useNav } from '../nav.jsx';
import { Button, Empty, LeaveGuard, Page } from '../ui/index.jsx';
import { ItemPicker } from '../ui/ItemPicker.jsx';
import { NeedItems } from '../ui/NeedItems.jsx';
import { useAnnounce, useToast } from '../ui/toast.jsx';
import { useActions } from '../ui/useActions.js';
import { useDraft } from '../ui/useDraft.js';
import { useHere } from '../ui/useHere.js';
import { CoordFields } from './coord/CoordFields.jsx';
import { Plate } from './coord/Plate.jsx';
import { WornLine } from './coord/WornLine.jsx';

// 広い画面と横向きのスマホでは、右に貼りつく板。せまい画面では板を作らず、中の 2 つを上から順に置く。
const SIDE = 'contents lg:block lg:col-start-2 lg:row-start-1 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto lg:p-5 lg:bg-white lg:border lg:border-gray-100 lg:rounded-3xl lg:shadow-sm'
  + ' short:block short:col-start-2 short:row-start-1 short:sticky short:top-4 short:max-h-[calc(100dvh-9.5rem)] short:overflow-y-auto';
// 縦のスマホでは、選んだ服だけを上に貼りつける。文字を大きくして高さが足りないときは、貼りつけない。
// 広い画面の static には「!」が要る。付けないと、高さの条件のほうが勝って貼りついたままになり、下の一覧の帯が、その高さのぶん下へずれる。
const TOP = '-mx-4 -mt-4 px-4 py-2 sm:-mx-6 sm:-mt-6 sm:px-6 bg-white border-b border-gray-200 z-10 [@media(min-height:480px)]:sticky top-0'
  + ' lg:!static lg:!m-0 lg:!p-0 lg:border-0 short:!static short:!m-0 short:!p-0 short:border-0 short:bg-transparent';

/** コーデを作る・直す。id … 直すコーデ / items … はじめから選んでおく服の ID */
export default function CoordEditView({ id, items }) {
  const { active, byId, coords, saveCoord, removeCoord } = useCloset();
  const { back, setTab, scroller } = useNav();
  const here = useHere();
  const { wear } = useActions();
  const showToast = useToast();
  const say = useAnnounce();
  const head = useRef(null);
  const shelf = useRef(null);
  // 消したとたんに「見つかりません」に変わらないよう、開いたときのコーデを持っておく。
  const [old] = useState(() => coords.find((c) => c.id === id));
  const [first] = useState(() => ({ ids: (old?.itemIds || items || []).filter((x) => byId.has(x)), name: old?.name || '', rating: old?.rating || 0, memo: old?.memo || '' }));
  const [form, setForm] = useState(first);
  const [busy, setBusy] = useState(false);
  const ids = form.ids.filter((x) => byId.has(x));   // 選んでから、ほかのタブで消した服は除く
  const same = sameSet(ids, first.ids);
  const edited = ['name', 'rating', 'memo'].filter((k) => form[k] !== first[k]);
  const dirty = !same || edited.length > 0;
  // 前に打ちかけたものが控えてあれば、その続きから始める。ほかの服から作りかけたものとは、まぜない。
  const draft = useDraft(`coord_${id || items?.join('+') || 'new'}`, form, dirty);
  const [resume, setResume] = useState(draft);
  if (resume) { setResume(null); setForm({ ...resume, ids: resume.ids.filter((x) => byId.has(x)) }); }

  // 合いそうな順の、もとにした服。null なら新しい順。服を選ぶたびに並べ直すと、次に押す服が動いてしまう。
  const [fit, setFit] = useState(() => (items?.length ? first.ids : null));
  const list = useMemo(() => (fit ? byFit(active, fit, { coords }) : active), [active, coords, fit]);

  // 縦のスマホでは、選んだ服が上に貼りつく。カテゴリの帯をそのすぐ下に貼りつけるため、高さを測る。
  const top = useRef(null);
  useEffect(() => {
    if (!top.current) return undefined;
    const watch = new ResizeObserver(() => {
      const el = top.current;
      if (el) shelf.current.style.setProperty('--under', getComputedStyle(el).position === 'sticky' ? `${el.offsetHeight - 1}px` : '0px');
    });
    watch.observe(top.current);
    return () => watch.disconnect();
  }, []);

  if (id && !old) {
    return (
      <Empty icon={Layers} title="このコーデは、もうありません" text="ほかの画面で消したようです。">
        <Button kind="main" onClick={() => setTab('coord')}>コーデの一覧を見る</Button>
      </Empty>
    );
  }

  const change = (patch) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (x) => {
    const next = ids.includes(x) ? ids.filter((y) => y !== x) : [...ids, x];
    change({ ids: next });
    say(`${next.length}着を選んでいます`);
  };
  const toShelf = () => {
    shelf.current.scrollIntoView({ block: 'start' });
    shelf.current.querySelector('h2').focus({ preventScroll: true });
  };
  const line = (basis) => {
    setFit(basis);
    scroller.current?.scrollTo({ top: 0 });
    say(basis ? '合いそうな順に並べました' : '新しい順に並べました');
  };
  const sorted = Boolean(fit) && sameSet(fit, ids);
  const twin = ids.length > 1 && coords.find((c) => !c.hidden && c.id !== id && sameSet(c.itemIds, ids));

  const save = async () => {
    if (ids.length < 2) {
      showToast(ids.length ? 'あと1着選ぶと、保存できます' : '2着以上選ぶと、保存できます');
      scroller.current?.scrollTo({ top: 0 });
      head.current?.focus({ preventScroll: true });
      return;
    }
    if (id && !dirty) { back({ force: true }); return; }
    setBusy(true);
    const all = { name: form.name.trim(), rating: form.rating, memo: form.memo.trim() };
    // 直すときは、変えた所だけを渡す。開いている間に、ほかのタブで付けた★などを消さないように。
    // 服を入れかえたら、AIが書いた理由は合わなくなるので外す。
    const saved = await saveCoord(id
      ? { id, ...(!same && { itemIds: ids, reason: '' }), ...Object.fromEntries(edited.map((k) => [k, all[k]])) }
      : { ...all, itemIds: ids, reason: '' });
    setBusy(false);
    if (!saved) return;
    // 前に「合わない」と答えた組み合わせなら、その印を消す。
    coords.filter((c) => c.hidden && sameSet(c.itemIds, ids)).forEach((c) => removeCoord(c.id));
    if (here.current) back({ force: true });
    showToast(id ? 'コーデを直しました' : 'コーデを保存しました', 'success');
  };
  const remove = async () => {
    const undo = await removeCoord(id);
    if (!undo) return;
    if (here.current) back({ force: true });
    showToast(`「${coordName(old, byId)}」を消しました`, 'success', { action: { label: '元に戻す', run: undo } });
  };

  return (
    <NeedItems need={2} text="トップスとボトムスのように2着あると、コーデを作れます。">
      <Page width="max-w-7xl" bar={(
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {twin && <p className="flex-1 basis-60 text-sm text-gray-800">同じ組み合わせが、もう保存されています（{coordName(twin, byId)}）。</p>}
          <Button kind="main" size="lg" icon={Check} busy={busy} data-save onClick={save} className="w-full sm:w-auto sm:min-w-[14rem] short:min-h-[48px] short:py-2">保存する</Button>
        </div>
      )}>
        <LeaveGuard when={dirty} />
        {/* 広い画面では、選んだ服の板が右に来る。Tab で進む順も、見た目の順（左の一覧 → 右の板）に合わせる。 */}
        <div className="lg:[reading-flow:grid-columns] short:[reading-flow:grid-columns] lg:grid lg:grid-cols-[minmax(0,1fr)_min(22rem,40%)] lg:gap-6 lg:items-start short:grid short:grid-cols-[minmax(0,1fr)_14rem] short:gap-4 short:items-start">
          <div className={SIDE}>
            <div ref={top} className={TOP}>
              <Plate ids={ids} onRemove={toggle} onAdd={id && toShelf} head={head}>
                {ids.length > 0 && <Button size="sm" kind={sorted ? 'blue' : 'tint'} icon={sorted ? Check : Sparkles} aria-pressed={sorted} onClick={() => line(sorted ? null : ids)}>合いそうな順</Button>}
              </Plate>
            </div>
            <div className="my-3 lg:mt-5 lg:mb-0 space-y-4">
              <CoordFields value={form} onChange={change} opened={Boolean(id || draft)} />
              {id && (
                <div>
                  {/* 服を入れかえると文の長さが変わる。せまい画面で下の一覧が動かないよう、2 行ぶんの高さをとっておく。 */}
                  <div className="min-h-10 lg:min-h-0 short:min-h-0">{ids.length > 1 && wearable(ids, byId).length !== 1 && <WornLine ids={ids} />}</div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {wearable(ids, byId).length > 0 && <Button kind="tint" icon={Shirt} onClick={() => wear(wearable(ids, byId))}>きょう着る</Button>}
                    <Button icon={Trash2} onClick={remove}>コーデを消す</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div ref={shelf} className="lg:col-start-1 lg:row-start-1 short:col-start-1 short:row-start-1 min-w-0 scroll-mt-4 [@media(min-height:480px)]:scroll-mt-40">
            <h2 tabIndex={-1} className="sr-only">服を選ぶ</h2>
            <ItemPicker items={list} selected={ids} onToggle={toggle} sort={fit ? '' : 'new'} stick="bg-gray-50" />
          </div>
        </div>
      </Page>
    </NeedItems>
  );
}
