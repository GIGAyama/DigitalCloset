import React, { Suspense, lazy, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Grid2x2, Grid3x3 } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { fromYmd } from '../lib/date.js';
import { countFilters, filterItems, seasonNow, sortItems } from '../lib/items.js';
import { bySeason, cleared, conditions, tileNote } from '../lib/shelf.js';
import { useKept, useNav } from '../nav.jsx';
import { Button, Card, IconButton, Page, cx } from '../ui/index.jsx';
import { useAnnounce, useToast } from '../ui/toast.jsx';
import { Notice } from './closet/Notice.jsx';
import { Conditions, SearchBox, Sort, Strip } from './closet/SearchBar.jsx';
import { SelectHead, useSelection } from './closet/SelectHead.jsx';
import { Tiles } from './closet/Tiles.jsx';
import { Today } from './closet/Today.jsx';
import { AddMore, Welcome } from './closet/Welcome.jsx';
import { PICKS_BOX, keep, keepCount, pickDay, recall, recallCount } from './closet/memory.js';
import { LOW, ROOMY, WIDE, useMedia } from './closet/useMedia.js';

// 押してから要るもの。手があいたら読んでおくので、押したときには、たいてい届いている。
const later = [() => import('./closet/FilterSheet.jsx'), () => import('./closet/SelectBar.jsx')];
const [FilterSheet, SelectBar] = later.map((load) => lazy(load));
// おすすめは、服の記録を読んでいる間に取り寄せておき、一覧といっしょに出す。まだ服の無い人には、読ませない。
// lazy にすると、届いていても、残りの服を並べ終わるまで後まわしになる。取れなかったときは、出さないだけにする。
let Picks = null;
const loadPicks = () => import('./closet/Picks.jsx').then((m) => { Picks = m.default; });
if (recall('picks') !== 'off' && recallCount()?.n > 1) loadPicks().catch(() => {});
const IDLE_MS = 1500;
/** 窓の部品を待っている間のしるし。ふつうはすぐ届くので、ちらつかないように、待たせたときだけ見せる。 */
const Opening = () => <p role="status" className="fixed inset-x-0 bottom-24 z-20 w-fit mx-auto px-4 py-2 rounded-full bg-gray-800 text-white text-sm font-bold shadow-xl fc-outline animate-in fade-in [animation-delay:400ms]">開いています</p>;

const NOBODY = new Set();
const GLOW_MS = 6000;
const FEW = 5;   // これより少ないうちは、続けて登録することをすすめる

/** いま足した服の ID。見せおわったら（一覧に出てから数秒で）空になる。しぼりこみで隠れている間は残す。 */
const useGlow = (list) => {
  const { fresh, setFresh } = useCloset();
  const [glow, setGlow] = useState(fresh);
  useEffect(() => { if (fresh.length) { setGlow(fresh); setFresh([]); } }, [fresh, setFresh]);
  const hidden = glow.filter((id) => !list.some((i) => i.id === id)).length;
  useEffect(() => {
    if (!glow.length || hidden) return undefined;
    const id = setTimeout(() => setGlow([]), GLOW_MS);
    return () => clearTimeout(id);
  }, [glow, hidden]);
  return { glow, hidden };
};

/** 数が変わったことを、読み上げのソフトに伝える。打つたびに鳴らないよう、止まってから 1 度だけ。 */
const useTold = (text) => {
  const say = useAnnounce();
  const told = useRef(text);
  useEffect(() => {
    if (told.current === text) return undefined;
    const id = setTimeout(() => { told.current = text; say(text); }, 700);
    return () => clearTimeout(id);
  }, [text, say]);
};

/**
 * 上に貼りつく帯の高さを見て、送った先が帯の下に隠れないようにする。
 * 返り値は、高すぎて貼りつけられないか。文字を大きくしている人では、帯だけで一覧が隠れてしまう。
 */
const useTall = (bar, scroller) => {
  const [tall, setTall] = useState(false);
  // 画面が出る前に 1 度合わせる。足した服の所まで送るのは、そのすぐあとなので、待つと間に合わない。
  useLayoutEffect(() => {
    const [main, box, row] = [scroller.current, bar.current, bar.current.firstElementChild];
    const fit = () => {
      // 狭い画面では、囲みは場所を取らず（contents）、中のさがす欄だけが貼りつく。
      const high = box.offsetHeight || row.offsetHeight;
      const over = high > main.clientHeight / 3;
      setTall(over);
      main.style.scrollPaddingTop = over ? '' : `${high + 8}px`;
    };
    fit();
    const look = new ResizeObserver(fit);
    [main, box, row].forEach((el) => look.observe(el));
    return () => { look.disconnect(); main.style.scrollPaddingTop = ''; };
  }, [bar, scroller]);
  return tall;
};

/**
 * その日のおすすめ。出すかどうかは、開いたときと、アプリに戻ったときに決める。
 * 「着る」を押したとたんに消すと、続けて保存できないので、その場では消さない。
 */
function Suggested() {
  const closet = useCloset();
  const latest = useRef(closet);
  latest.current = closet;
  const [date, setDate] = useState(() => pickDay(closet));
  const [ready, setReady] = useState(Boolean(Picks));
  useEffect(() => { if (date && !ready) loadPicks().then(() => setReady(true), () => setDate('')); }, [date, ready]);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') setDate(pickDay(latest.current)); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [closet.today]);
  return date && (ready ? <Picks date={date} onClose={() => setDate('')} /> : <div className={PICKS_BOX} />);
}

const FIRST = { big: 40, small: 96 };
/**
 * はじめに出す分だけの一覧。カードをぜんぶ作り終えるまで待つと、服が多いとき、前の画面のまま 1 秒ちかく止まって見える。
 * 見える分を先に出し、残りは、そのあとに足す。whole … はじめから全部を出す（足した服の所まで送るときなど）
 */
const useFirst = (list, small, whole, box) => {
  const { here, settle, scroller } = useNav();
  const count = small ? FIRST.small : FIRST.big;
  const [part, setPart] = useState(!whole && list.length > count);
  const deep = useRef(false);
  // 戻る場所が、はじめの分より下にあるときは、画面に出す前に全部そろえて、その場所まで送りなおす。
  useLayoutEffect(() => {
    if (deep.current) { deep.current = false; settle(); }
    const [main, ul] = [scroller.current, box.current?.element()];
    if (!part || !ul) return;
    const end = ul.getBoundingClientRect().bottom - main.getBoundingClientRect().top + main.scrollTop;
    if (here().top + main.clientHeight > end) { deep.current = true; setPart(false); }
  }, [part, box, here, scroller, settle]);
  useEffect(() => { if (part) startTransition(() => setPart(false)); }, [part]);
  return useMemo(() => (part ? list.slice(0, count) : list), [list, part, count]);
};

/** しぼって 1 着も残らなかったとき。何でしぼっているかを見せて、外せるようにする。 */
function Nothing({ query, onChange }) {
  const { active, disposed, wears, today } = useCloset();
  const { go } = useNav();
  const text = query.text.trim();
  const list = conditions(query, today);
  // さがす言葉はそのままで、ほかの条件を外せば見つかるとき。
  const wider = text && list.length ? filterItems(active, { text }, wears, today).length : 0;
  const gone = text ? filterItems(disposed, { text }, wears, today).length : 0;
  return (
    <Card className="text-center">
      <p className="font-bold text-gray-900">合う服がありません</p>
      <p className="text-sm text-gray-600 leading-relaxed mt-1 mb-4 break-words">しぼっている条件: {[...(text ? [`「${text}」`] : []), ...list.map((c) => c.text)].join('・')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {wider > 0 && <Button kind="main" onClick={() => onChange(cleared(query, query.text))}>「{text}」だけでさがす（{wider}着）</Button>}
        <Button kind={wider ? 'soft' : 'main'} onClick={() => onChange(cleared(query))}>しぼりこみをやめる</Button>
        {gone > 0 && <Button kind="line" data-nav="disposed" onClick={() => go({ view: 'disposed' })}>手放した服に{gone}着あります</Button>}
      </div>
    </Card>
  );
}

/**
 * クローゼットの一覧。
 *
 * ⚠️ この画面だけは、アプリを開いたときに読みこまれる。重い部品を足すと、はじめの表示が遅くなる。
 */
function Shelf() {
  const { active, wears, today, query, setQuery, patchItem } = useCloset();
  const { go, scroller } = useNav();
  const showToast = useToast();
  // 欄の文字はすぐに変え、一覧は後から追いつかせる。服が多くても、打つ手が引っかからない。
  const shown = useDeferredValue(query);
  const list = useMemo(() => sortItems(filterItems(active, shown, wears, today), shown.sort, wears), [active, shown, wears, today]);
  const [small, setSmall] = useState(() => recall('tile') === 'small');
  const [filtering, setFiltering] = useState(false);
  const wide = useMedia(WIDE);
  const roomy = useMedia(ROOMY);
  const low = useMedia(LOW);
  const selection = useSelection(active);
  const choosing = selection.ids !== null;
  // ［選ぶ］と［やめる］は、カードを全部描きなおす。帯と数を先に変え、カードは後から追いつかせる。
  const cards = useDeferredValue(choosing);
  const { glow, hidden } = useGlow(list);
  const tiles = useRef(null);
  const head = useRef(null);
  const bar = useRef(null);
  const tall = useTall(bar, scroller);
  const cut = useFirst(list, small, glow.length > 0, tiles);

  // 季節を外したら、衣がえで残す服をのぞくのも外す。残すと、次に季節を選んだとき、知らないうちに服が減る。
  const change = useCallback((patch) => setQuery((q) => { const next = { ...q, ...patch }; return { ...next, onlySeason: next.onlySeason && bySeason(next) }; }), [setQuery]);
  const clear = () => change(cleared(query));
  // 帯で押してあるものは、そこで外せるので、札にしない。帯を横に送る画面では、右の端のものは隠れるので、札でも見せる。
  const onStrip = ['category', ...(query.season === seasonNow(fromYmd(today)) ? ['season'] : []), ...(roomy ? ['favorite', 'idle'] : [])];
  const extra = conditions(query, today).filter(({ key }) => !onStrip.includes(key));
  const narrowed = countFilters(shown) > 0 || Boolean(shown.text.trim());

  useTold(choosing ? selection.text : `${list.length}着${narrowed ? `（${active.length}着のうち）` : ''}`);
  useEffect(() => keepCount(active.length, today), [active.length, today]);
  useEffect(() => {
    const id = setTimeout(() => later.forEach((load) => load().catch(() => {})), IDLE_MS);
    return () => clearTimeout(id);
  }, []);

  // 上におすすめがある分だけ、一覧は下から始まる。さがすときは、さがす欄を上の端まで送って、結果がすぐ見えるようにする。
  // part … 一覧の頭が、画面の何分の 1 より下にあれば送るか
  const raise = useCallback((part = 2) => {
    const main = scroller.current;
    const { top, height } = main.getBoundingClientRect();
    const row = bar.current.offsetHeight ? bar.current : bar.current.firstElementChild;   // 狭い画面では、囲みは場所を取らない
    if (head.current.getBoundingClientRect().top - top > height / part) main.scrollBy(0, row.getBoundingClientRect().top - top);
  }, [scroller]);
  // 条件や並びが変わったら、一覧の頭から見せる。下のほうにいたままだと、いちばん合う服が画面の外になる。
  // ほかの画面で条件を変えて来たときも同じ（戻ってきただけなら、元の位置のまま）。
  const [seen, setSeen] = useKept('query', shown);
  useEffect(() => {
    if (seen === shown) return;
    setSeen(shown);
    if (head.current.getBoundingClientRect().top < scroller.current.getBoundingClientRect().top) head.current.scrollIntoView({ block: 'start' }); else raise();
  }, [seen, shown, setSeen, scroller, raise]);

  // 足した服が見えるところまで送る。いちばん上に入ったときは、一覧の頭（数や並べかえ）から見せる。
  const first = glow.length > 0 && list.find((i) => glow.includes(i.id))?.id;
  const onTop = Boolean(first) && first === list[0].id;
  useEffect(() => {
    if (onTop) head.current.scrollIntoView({ block: 'nearest' });
    else if (first) tiles.current.show(first);
  }, [first, onTop]);

  // 選ぶのを終えると、押したボタンごと帯が消える。フォーカスを、はじめに押した所へ返す。
  const chose = useRef(choosing);
  useEffect(() => {
    if (chose.current === choosing) return;
    chose.current = choosing;
    if (choosing) tiles.current?.focus({ preventScroll: true });
    else if (document.activeElement === document.body) document.querySelector('[data-nav="choose"]')?.focus({ preventScroll: true });
  }, [choosing]);

  // 「しぼりこみをやめる」は、押すとボタンごと消える。出てきた一覧へ、フォーカスを移す。
  const land = useRef(false);
  const show = (next) => { land.current = true; change(next); };
  useEffect(() => {
    if (!land.current || !list.length) return;
    land.current = false;
    tiles.current.focus({ preventScroll: true });
  }, [list]);

  const now = useRef({});
  now.current = { choosing, favoriteOnly: query.favorite };
  const { toggle } = selection;
  const on = useMemo(() => ({
    press: (id) => (now.current.choosing ? toggle(id) : go({ view: 'detail', id })),
    ask: (id) => go({ view: 'stylist', base: id }),
    favorite: async ({ id, favorite }) => {
      if (!(await patchItem(id, { favorite: !favorite })) || !favorite || !now.current.favoriteOnly) return;
      // お気に入りだけを見ているときに外すと、その服が目の前から消える。
      showToast('お気に入りから外しました', 'success', { action: { label: '元に戻す', run: () => patchItem(id, { favorite: true }) } });
    },
  }), [toggle, go, patchItem, showToast]);
  const noteOf = useCallback((item) => tileNote(item, shown, wears, today), [shown, wears, today]);
  const resize = () => { keep('tile', small ? 'big' : 'small'); setSmall(!small); };

  // 狭い画面では、並べかえの名前が切れないように、数のほうを短くする（全部の数は、帯の「すべて」にもある）。
  const count = (
    <p className={cx('mr-auto shrink-0 text-sm leading-tight text-gray-900', !narrowed && !wide && 'max-[359px]:sr-only')}>
      <b>{list.length}着</b>{narrowed && <span className={cx('text-xs text-gray-600', !wide && 'max-sm:block max-[379px]:sr-only', low && 'block')}><span className={cx(!wide && 'max-sm:hidden', low && 'hidden')}>（</span>{active.length}着のうち<span className={cx(!wide && 'max-sm:hidden', low && 'hidden')}>）</span></span>}
    </p>
  );
  const tools = (
    <>
      <Sort value={query.sort} onChange={change} low={!wide} className={wide ? 'shrink-0 w-52' : low ? 'flex-1 basis-44 max-w-[13rem]' : 'flex-1 basis-36 max-w-[13rem]'} />
      <IconButton label={small ? '写真を大きくする' : '写真を小さくして、多く並べる'} icon={small ? Grid2x2 : Grid3x3} onClick={resize} className="-mx-1.5 text-gray-600 hover:bg-gray-100 hover:text-gray-900" />
      {!choosing && <Button size="sm" kind="line" data-nav="choose" onClick={selection.start} className="max-sm:!px-2.5">選ぶ</Button>}
    </>
  );
  // 横向きのスマホは高さが無い。幅があれば、きょうの帯をさがす欄のとなりへ、しぼりこみの帯を並べかえのとなりへ移して、1 段へらす。
  const strip = <Strip query={query} shown={shown} onChange={change} wrap={roomy} className={wide ? 'flex-1' : low ? 'flex-1 basis-60 min-w-0' : 'short:flex-1 short:basis-40 short:min-w-0'} />;
  const row = !wide && (low || list.length > 0) && (
    <div className="flex flex-wrap justify-end items-center gap-x-1 sm:gap-x-2.5 pt-0.5 pb-1.5 short:pt-0 short:pb-1">{low && strip}{list.length > 0 && <>{count}{tools}</>}</div>
  );

  return (
    <Page width="max-w-none" className="max-sm:!pt-3 short:!pt-2" bar={choosing && <Suspense fallback={<div className="h-12 short:h-11" />}><SelectBar items={selection.items} onDone={selection.end} /></Suspense>}>
      {/* 2 つ並ぶ幅があれば横に並び、無ければ縦に積む（basis は、それぞれが読める幅）。 */}
      <div className="flex flex-wrap gap-x-3 gap-y-2 mb-1"><Notice />{!low && <Today />}<Suggested /></div>

      {/* 貼りつくのは、狭い画面ではさがす欄だけ。広い画面と横向きのスマホでは、しぼりこみの帯もいっしょに貼りつける。 */}
      <div ref={bar} className={cx('top-0 z-10 bg-gray-50', wide ? 'flex flex-wrap items-center gap-x-3 pt-2' : 'contents short:flex short:flex-wrap short:items-center short:gap-x-2', !tall && (wide ? 'sticky' : 'short:sticky'))}>
        <div className={cx('flex items-center gap-2', wide ? 'basis-full flex-wrap justify-end gap-x-3' : 'top-0 z-10 py-1.5 short:py-1 bg-gray-50 max-sm:-mx-4 max-sm:px-4 short:static short:shrink-0', !wide && !tall && 'sticky', !wide && (choosing ? 'short:max-w-full' : 'short:w-1/2 short:min-w-[min(15rem,100%)]'))}>
          {choosing ? <SelectHead selection={selection} list={list} /> : <SearchBox query={query} onChange={change} onFilter={() => setFiltering(true)} onDown={() => tiles.current?.focus()} onTouch={() => raise(3)} />}
          {wide && tools}
        </div>
        {low ? !choosing && <Today /> : strip}
        {wide && count}
      </div>

      <div ref={head}>
        {low && row}
        <Conditions list={extra} onChange={change} onClear={clear} />
        {hidden > 0 && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[56px] py-1.5 pl-4 pr-3 my-1.5 rounded-2xl bg-blue-50 text-blue-900 fc-outline">
            <p className="flex-1 basis-32 text-sm font-bold leading-snug">登録した服{hidden < glow.length && `のうち${hidden}着`}は、いまのしぼりこみでは見えません</p>
            <Button size="sm" kind="blue" onClick={() => show(cleared(query))}>しぼりこみをやめる</Button>
          </div>
        )}
        {!low && row}
      </div>

      {list.length > 0
        ? <Tiles ref={tiles} list={cut} noteOf={noteOf} small={small} fresh={glow} picked={cards ? selection.ids ?? NOBODY : null} on={on} onHold={choosing ? undefined : toggle} />
        : <Nothing query={shown} onChange={show} />}
      {active.length < FEW && !narrowed && !choosing && <AddMore />}
      {filtering && <Suspense fallback={<Opening />}><FilterSheet query={query} onChange={change} onClear={clear} onClose={() => setFiltering(false)} /></Suspense>}
    </Page>
  );
}

export default function ClosetView() {
  const { active } = useCloset();
  return active.length ? <Shelf /> : <Welcome />;
}
