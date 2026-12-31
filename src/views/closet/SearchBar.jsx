import React, { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { fromYmd } from '../../lib/date.js';
import { ALL, SORTS, countFilters, seasonNow } from '../../lib/items.js';
import { choiceText, choicesOf } from '../../lib/shelf.js';
import { IconButton, Select, cx, inputClass } from '../../ui/index.jsx';

/** low … 写真が早く見えるように、高さをおさえる */
export const Sort = ({ value, onChange, low, className }) => (
  <div className={className}>
    <Select aria-label="並べかえ" value={value} onChange={(e) => onChange({ sort: e.target.value })} className={cx('bg-white max-sm:pl-2.5 max-sm:pr-8', low && '!min-h-[44px] !py-1.5')}>
      {Object.entries(SORTS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </Select>
  </div>
);

const onTouchScreen = () => matchMedia('(pointer: coarse)').matches;

/** さがす欄と、しぼりこみの窓を開くボタン。onDown … 結果の一覧へ進む / onTouch … 指で欄を押した。画面のキーボードが出て、下の半分がふさがる前に呼ぶ */
export function SearchBox({ query, onChange, onFilter, onDown, onTouch }) {
  const box = useRef(null);
  const n = countFilters(query);
  const onKeyDown = (e) => {
    // 変換を決める Enter では動かない。Safari は、変換が終わってから届くので 229 で見わける。
    if (e.nativeEvent.isComposing || e.keyCode === 229 || (e.key !== 'Enter' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    // 画面に出るキーボードは、閉じないと結果が隠れる。
    if (e.key === 'Enter' && onTouchScreen()) box.current.blur(); else onDown();
  };
  return (
    <>
      <div className="relative flex-1 min-w-[min(12rem,60%)]">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 pointer-events-none" aria-hidden="true" />
        <input ref={box} type="search" data-search enterKeyHint="search" aria-label="服をさがす" placeholder="名前・色・ブランド" value={query.text}
          onChange={(e) => onChange({ text: e.target.value })} onKeyDown={onKeyDown} onFocus={() => { if (onTouchScreen()) onTouch(); }}
          className={cx(inputClass, 'bg-white short:min-h-[44px] short:py-1.5 pl-9 pr-2 text-ellipsis [&::-webkit-search-cancel-button]:hidden', query.text && 'pr-12')} />
        {query.text && <IconButton label="さがす言葉を消す" icon={X} size={18} onClick={() => { onChange({ text: '' }); box.current.focus(); }} className="absolute right-0.5 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-900" />}
      </div>
      <button type="button" data-nav="filter" aria-haspopup="dialog" aria-label={n ? `しぼりこみ（${n}つの条件）` : 'しぼりこみ'} title="しぼりこみ" onClick={onFilter}
        className={cx('relative shrink-0 min-w-[48px] min-h-[48px] short:min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border bg-white text-sm font-bold transition active:scale-95 hover:bg-gray-50', n ? 'border-blue-700 text-blue-700' : 'border-gray-300 text-gray-700')}>
        <SlidersHorizontal size={20} className="shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline short:!hidden">しぼりこみ</span>
        {n > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[1.25rem] px-1 rounded-full bg-blue-700 text-white text-xs leading-5 text-center">{n}</span>}
      </button>
    </>
  );
}

const Chip = ({ text, count, on, toggle, ...rest }) => (
  <button type="button" aria-pressed={on} {...rest}
    className={cx('tap-44 focus-inset shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full text-xs font-bold transition active:scale-95 border', on ? 'bg-gray-900 border-gray-900 text-white' : cx('bg-white border-gray-300 hover:bg-gray-50', count === 0 ? 'text-gray-500' : 'text-gray-700'))}>
    <span className="flex items-center gap-1">
      {toggle && on && <Check size={14} strokeWidth={3} aria-hidden="true" />}
      {text}{count !== undefined && <span className="font-medium">{count}<span className="sr-only">着</span></span>}
    </span>
  </button>
);

/**
 * よく使うしぼりこみを、横に 1 列に並べたもの。
 * Tab では 1 回で通りすぎ、中は ← → で動く。カテゴリが多い人でも、キーボードですぐ一覧へ行けるように。
 *   shown … 一覧に出ているほうの条件（数を合わせるため）
 *   wrap  … 折り返して、全部見せる。省くと 1 行のままで、横に送る
 */
export function Strip({ query, shown, onChange, wrap = false, className }) {
  const { active, wears, today, categories } = useCloset();
  const box = useRef(null);
  const [at, setAt] = useState('');
  const season = seasonNow(fromYmd(today));
  const names = useMemo(() => choicesOf('category', active, shown, wears, today, categories), [active, shown, wears, today, categories]);

  const flip = (key, text, on = true, off = false) => ({ key, text, toggle: true, on: query[key] === on, onClick: () => onChange({ [key]: query[key] === on ? off : on }) });
  const now = flip('season', <>今の季節<span className="sr-only">（{season}）</span></>, season, ALL);
  const more = [flip('favorite', 'お気に入り'), flip('idle', 'しばらく着ていない服')];
  const kinds = names.map(({ value, count }) => ({ key: value, text: choiceText('category', value), count, on: query.category === value, onClick: () => onChange({ category: query.category === value ? ALL : value }) }));
  // 候補が 1 つしか無いカテゴリは、選んでも何も変わらないので出さない。
  const groups = kinds.length > 2 ? [[now], kinds, more] : [[now, ...more]];
  const all = groups.flat();
  const stop = (all.find((o) => o.key === at) || all.find((o) => o.on) || all[0]).key;

  // 戻ってきたとき、選んでいるものが横に隠れたままにならないように。
  useEffect(() => {
    const row = box.current;
    const far = [...row.querySelectorAll('[aria-pressed="true"]')].find((chip) => chip.offsetLeft + chip.offsetWidth > row.clientWidth);
    if (far) row.scrollLeft = far.offsetLeft - (row.clientWidth - far.offsetWidth) / 2;
  }, []);
  const onKeyDown = (e) => {
    const list = [...box.current.querySelectorAll('button')];
    const from = list.indexOf(e.target);
    const next = list[{ ArrowRight: from + 1, ArrowLeft: from - 1, Home: 0, End: list.length - 1 }[e.key]];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  return (
    <div ref={box} role="toolbar" aria-label="よく使うしぼりこみ" onKeyDown={onKeyDown} className={cx('relative flex items-center gap-2 py-1.5', wrap ? 'flex-wrap' : 'overflow-x-auto scrollbar-hide max-sm:-mx-4 max-sm:px-4', className)}>
      {groups.map((list, n) => (
        <Fragment key={list[0].key}>
          {n > 0 && <span className="shrink-0 w-px h-6 bg-gray-300" aria-hidden="true" />}
          {list.map(({ key, ...chip }) => <Chip key={key} tabIndex={key === stop ? 0 : -1} onFocus={() => setAt(key)} {...chip} />)}
        </Fragment>
      ))}
    </div>
  );
}

/** しぼっている条件を、× で 1 つずつ外せるように出す。 */
export function Conditions({ list, onChange, onClear }) {
  if (!list.length) return null;
  // 外した札は消えるので、先にフォーカスを移しておく。となりが無ければ、しぼりこみのボタンへ。
  // 「選ぶ」の間は、そのボタンが無い。かわりに、いつもあるしぼりこみの帯へ移す（行き先が無いと、ここで止まって、条件を外せない）。
  const leave = (next) => (next || document.querySelector('[data-nav="filter"], [role="toolbar"] [tabindex="0"]')).focus({ preventScroll: true });
  return (
    <div role="group" aria-label="しぼっている条件" className="flex flex-wrap items-center gap-2 py-1.5">
      {list.map(({ key, text, off }) => (
        <button key={key} type="button" onClick={(e) => { leave(list.length > 1 && e.currentTarget.nextElementSibling); onChange(off); }} aria-label={`「${text}」を外す`}
          className="tap-44 inline-flex items-center gap-1 pl-3 pr-2 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold hover:bg-blue-100 transition active:scale-95">
          <span>{text}</span><X size={14} aria-hidden="true" />
        </button>
      ))}
      <button type="button" onClick={() => { leave(); onClear(); }} className="tap-44 px-2 py-1.5 text-xs font-bold text-blue-700 underline underline-offset-2"><span>ぜんぶ外す</span></button>
    </div>
  );
}
