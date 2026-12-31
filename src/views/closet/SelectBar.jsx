import React, { useEffect, useRef, useState } from 'react';
import { Archive, CalendarCheck, Check, Heart, Leaf, MapPin, Minus, ShoppingBag } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { PLACES, SEASONS } from '../../lib/items.js';
import { valuesBefore, yearToStart, yearsIn } from '../../lib/shelf.js';
import { YearSelect } from '../../ui/YearSelect.jsx';
import { Button, Dialog, Field, cx } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useActions } from '../../ui/useActions.js';

function PlaceDialog({ items, onSave, onClose }) {
  const same = items.every((i) => i.place === items[0].place) ? items[0].place : null;
  return (
    <Dialog open title={`${items.length}着の置き場所`} onClose={onClose}>
      <p className="text-sm text-gray-700 leading-relaxed mb-4">手元に無い服は、おすすめに出しません。</p>
      <div className="grid gap-2">
        {['', ...PLACES].map((place) => (
          <Button key={place} kind="line" full aria-pressed={place === same} icon={place === same ? Check : undefined} onClick={() => onSave(place)}>{place || '手元にある'}</Button>
        ))}
      </div>
    </Dialog>
  );
}

/** 季節は、押したものだけを変える。服ごとにちがう季節が付いているとき、ほかの季節まで消さないように。 */
function SeasonDialog({ items, onSave, onClose }) {
  const [set, setSet] = useState({});
  const seasonsOf = (i) => SEASONS.filter((s) => set[s] ?? i.seasons.includes(s));
  const count = (s) => items.filter((i) => seasonsOf(i).includes(s)).length;
  const state = (s) => { const n = count(s); return n === items.length ? true : n > 0 && 'mixed'; };
  return (
    <Dialog open title={`${items.length}着の季節`} onClose={onClose}>
      <p className="text-sm text-gray-700 leading-relaxed mb-4">押した季節だけが変わります。</p>
      <div role="group" aria-label="季節" className="grid grid-cols-2 min-[280px]:grid-cols-4 gap-2 mb-5">
        {SEASONS.map((s) => {
          const on = state(s);
          const Icon = on === 'mixed' ? Minus : Check;
          return (
            <button key={s} type="button" aria-pressed={on} onClick={() => setSet({ ...set, [s]: on !== true })}
              className={cx('min-h-[64px] flex flex-col items-center justify-center rounded-xl border font-bold transition active:scale-95', on === true ? 'bg-blue-700 border-blue-700 text-white' : on ? 'bg-blue-50 border-blue-700 text-blue-900' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50')}>
              <span className="inline-flex items-center gap-0.5">{on && <Icon size={14} strokeWidth={3} aria-hidden="true" />}{s}</span>
              <span className="text-xs font-medium">{count(s)}着</span>
            </button>
          );
        })}
      </div>
      <Button kind="main" full onClick={() => (Object.keys(set).length ? onSave(seasonsOf) : onClose())}>この季節にする</Button>
    </Dialog>
  );
}

/** 購入年。まとめて登録した服には、登録した年が入っている。前から持っていた服だと気づいたときに、1 着ずつ直さずにすむように。 */
function YearDialog({ items, onSave, onClose }) {
  const now = yearsIn(items);
  const [year, setYear] = useState(() => yearToStart(items));
  const blank = now.every(([y]) => !y);
  const hint = blank ? 'いまは空いています。登録した年にしてあります。'
    : now.length > 1 && `いまは、${now.slice(0, 3).map(([y, n]) => `${y ? `${y}年` : '空いている服'}が${n}着`).join('、')}${now.length > 3 ? 'など' : ''}です。ぜんぶ、この年になります。`;
  return (
    <Dialog open title={`${items.length}着の購入年`} onClose={onClose}>
      <Field label="購入年" hint={hint} className="mb-5">
        <YearSelect value={year} onChange={setYear} />
      </Field>
      <Button kind="main" full onClick={() => onSave(year)}>この年にする</Button>
    </Dialog>
  );
}

/**
 * 知らせの帯を、下の帯（box の入っている所）のぶん上げる。
 * 重なると、「元に戻す」が出ている間に続けて選んだとき、下の帯のボタンが押せない。
 */
const useToastAbove = (box) => useEffect(() => {
  const bar = box.current.closest('.action-bar');
  const toast = document.querySelector('.toast-area');
  if (!toast) return undefined;
  const fit = new ResizeObserver(() => {
    toast.style.removeProperty('--bar');
    toast.style.setProperty('--bar', `calc(${getComputedStyle(toast).getPropertyValue('--bar') || '0px'} + ${bar.offsetHeight}px)`);
  });
  fit.observe(bar);
  return () => { fit.disconnect(); toast.style.removeProperty('--bar'); };
}, [box]);

/**
 * 選んだ服に、まとめてすること。どれもすぐ行い、知らせの「元に戻す」で、1 着ずつ前の値に戻せる。
 * 選びはじめてから読みこむので、はじめの表示は重くならない（一覧の ClosetView だけは、開いたときに読まれる）。
 */
export default function SelectBar({ items, onDone }) {
  const { patchItems } = useCloset();
  const { wear, dispose } = useActions();
  const showToast = useToast();
  const [open, setOpen] = useState('');
  const [asked, setAsked] = useState(false);
  const busy = useRef(false);
  const box = useRef(null);
  useToastAbove(box);
  const ids = items.map((i) => i.id);
  const n = items.length;

  /** 続けて 2 回押されても、1 回だけ行う。できたら、選ぶのを終える。 */
  const run = async (job) => {
    if (busy.current) return;
    busy.current = true;
    if (await job()) onDone();
    busy.current = false;
  };
  const change = (key, valueOf, text) => run(async () => {
    // 変えた項目だけを戻す。知らせが出ている間に、ハートなどを押していても、それは残るように。
    const before = valuesBefore(items, key);
    if (!(await patchItems(items.map((i) => ({ id: i.id, [key]: valueOf(i) }))))) return false;
    showToast(text, 'success', { action: { label: '元に戻す', run: () => patchItems(before) } });
    return true;
  });
  const liked = n > 0 && items.every((i) => i.favorite);
  const menu = [
    ['きょう着た', CalendarCheck, () => run(() => wear(ids))],
    ['置き場所', MapPin, () => setOpen('place')],
    ['季節', Leaf, () => setOpen('season')],
    ['購入年', ShoppingBag, () => setOpen('year')],
    ['お気に入り', Heart, () => change('favorite', () => !liked, `${n}着をお気に入り${liked ? 'から外しました' : 'に入れました'}`)],
    ['手放す', Archive, () => run(() => dispose(ids))],
  ];
  return (
    <div ref={box} role="group" aria-label="選んだ服にすること">
      {asked && !n && <p role="alert" className="text-sm font-bold text-red-700 text-center pb-1.5">先に、服を選んでください</p>}
      {/* 縦のタブレットと横向きのスマホでも、6 つとも見えるように、すき間と文字をつめる。はみ出すと、「手放す」があることに気づけない。
          それでも入りきらないときは横に送る。真ん中に寄せるのに justify-center を使うと、はみ出した左の端へ行けなくなる。 */}
      <div className="flex max-[359px]:-mx-3 justify-between sm:justify-start sm:gap-1 lg:gap-2 short:!gap-0 overflow-x-auto scrollbar-hide sm:[&>:first-child]:ml-auto sm:[&>:last-child]:mr-auto">
        {menu.map(([text, Icon, act]) => (
          <button key={text} type="button" onClick={() => (n ? act() : setAsked(true))} className="focus-inset shrink-0 min-w-[44px] max-[279px]:min-w-[54px] min-h-[48px] short:min-h-[44px] px-0.5 max-[359px]:px-0 max-[359px]:tracking-tighter sm:px-2 lg:px-4 short:sm:!px-1.5 flex flex-col short:flex-row sm:flex-row items-center justify-center gap-1 sm:gap-1.5 short:!gap-1 rounded-xl text-xs sm:text-sm short:!text-xs font-bold text-gray-700 hover:bg-gray-100 active:scale-95 transition">
            <Icon size={20} className="shrink-0" aria-hidden="true" /><span>{text}</span>
          </button>
        ))}
      </div>
      {/* 窓を開いている間に、ほかのタブで全部消されることがある。0 着のまま出すと、画面ごとこわれる。 */}
      {n > 0 && open === 'place' && <PlaceDialog items={items} onClose={() => setOpen('')} onSave={(place) => { setOpen(''); change('place', () => place, place ? `${n}着を「${place}」にしました` : `${n}着を、手元にある服にしました`); }} />}
      {n > 0 && open === 'season' && <SeasonDialog items={items} onClose={() => setOpen('')} onSave={(valueOf) => { setOpen(''); change('seasons', valueOf, `${n}着の季節を変えました`); }} />}
      {n > 0 && open === 'year' && <YearDialog items={items} onClose={() => setOpen('')} onSave={(year) => { setOpen(''); change('purchaseYear', () => year, year ? `${n}着の購入年を、${year}年にしました` : `${n}着の購入年を空けました`); }} />}
    </div>
  );
}
