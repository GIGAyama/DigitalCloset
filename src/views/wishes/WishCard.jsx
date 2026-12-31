import React, { useEffect, useId, useMemo, useRef } from 'react';
import { ChevronDown, Hand, Hourglass, Pencil, ShoppingBag } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago, ymd } from '../../lib/date.js';
import { alikeIn, daysLeft, readAnswer } from '../../lib/deciding.js';
import { yen } from '../../lib/items.js';
import { useKept } from '../../nav.jsx';
import { Button, Card, IconButton, NameTitle, Photo, cx } from '../../ui/index.jsx';
import { useTwice } from '../../ui/press.js';
import { Points, Verdict } from './Advice.jsx';
import { Similar } from './Similar.jsx';
import { dayOf } from './useDecide.js';

// ひとことが、これより長いときだけ途中まで見せる。短く切る指定を付けた文は、浮かせた写真の下へ回りこめない。
const LONG = 120;

/**
 * 決めるときの手がかり。入れたときの AI の答えと、似ている手持ちを、いまどれだけ着ているか。
 * わけまで全部出すと、答えるボタンが画面の外へ出るので、「くわしく」の中に入れておく。
 */
function Clues({ wish }) {
  const { active } = useCloset();
  const [more, setMore] = useKept(`more-${wish.id}`, false);
  const twice = useTwice();
  const box = useId();
  const a = useMemo(() => readAnswer(wish.answer), [wish.answer]);
  const alike = useMemo(() => alikeIn(wish.answer, active), [wish.answer, active]);
  if (!wish.answer) return null;
  // 「1週間おいて確かめましょう」は、もうしていること。
  const verdict = a.verdict.filter((s) => !s.includes('1週間おいて'));
  return (
    <>
      <section>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h4 className="text-xs font-bold text-gray-600">入れたときのAIの答え</h4>
          {verdict.length > 0 && (
            <button type="button" aria-expanded={more} aria-controls={box} aria-label={`AIの答えをくわしく（${wish.name}）`} onClick={() => !twice() && setMore(!more)} className="tap-44 inline-flex items-center gap-1 px-1 text-xs font-bold text-blue-700 rounded">
              くわしく<ChevronDown size={16} className={cx('shrink-0 transition-transform', more && 'rotate-180')} aria-hidden="true" />
            </button>
          )}
        </div>
        {verdict.length > 0 ? <Verdict plain lines={verdict} stop={/見送る/.test(verdict[0])} /> : <p className="text-sm text-gray-800 leading-relaxed">{a.lead.join('')}</p>}
        {more && (
          <div id={box} className="mt-3 space-y-3 animate-in fade-in">
            <Points title="買うメリット" lines={a.good} />
            <Points title="買わないほうがいい理由" lines={a.bad} />
            <Points title="値段とサイズの目安" lines={a.facts} />
          </div>
        )}
      </section>
      {alike.length > 0 && (
        <section><h4 className="text-xs font-bold text-gray-600 mb-1.5">似ている手持ちの、いまの着た回数</h4><Similar items={alike} nav={`alike-${wish.id}`} /></section>
      )}
    </>
  );
}

/**
 * 考え中のもの 1 つ。
 *   due … 聞く日が来たもの。はじめから開いていて、大きく見せる
 *   open・onToggle … 「いま決める」を開いているか / onDecide('skip' | 'wait' | 'buy') / onEdit / onView … 写真を大きく見る
 */
export function WishCard({ wish, due = false, open = due, onToggle, onDecide, onEdit, onView }) {
  const { today } = useCloset();
  const panel = useId();
  const twice = useTwice();
  // 画面の下のほうで開くと、答えるボタンが外に出る。開いたときだけ、全体が見える所まで送る。
  const top = useRef(null);
  const was = useRef(open);
  useEffect(() => {
    if (open && !was.current) top.current.closest('article').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    was.current = open;
  }, [open]);
  const left = daysLeft(wish.askAt, today);
  const about = `（${wish.name}）`;
  const wide = due ? 'sm:min-w-[9rem]' : '';
  const photo = <Photo src={wish.imageUrl} className={cx('rounded-2xl border border-gray-200', due ? 'w-24 h-24 min-[375px]:w-28 min-[375px]:h-28 sm:w-36 sm:h-36 short:w-28 short:h-28' : 'w-20 h-20')} />;
  return (
    <Card as="article" className="!p-4 sm:!p-5 scroll-my-4">
      {/* 写真と鉛筆を浮かせて、名前やひとことが長いときは、写真の下まで使う。狭い画面でも、細い列に押しこまれない。 */}
      <div ref={top} className="flow-root">
        {wish.imageUrl ? <button type="button" aria-label={`${wish.name}の写真を大きく見る`} onClick={() => onView({ src: wish.imageUrl, alt: wish.name })} className="float-left mr-4 mb-1 rounded-2xl">{photo}</button> : <span className="float-left mr-4 mb-1">{photo}</span>}
        <IconButton label={`直す${about}`} icon={Pencil} size={18} onClick={onEdit} className="float-right -mt-2.5 max-[279px]:mt-0 -mr-2 text-gray-700 hover:bg-gray-100" />
        <NameTitle text={wish.name} className={cx('max-[279px]:clear-left font-bold text-gray-900 leading-snug', due && 'text-lg')} />
        {wish.brand && <p className="text-xs text-gray-700">{wish.brand}</p>}
        {wish.price !== null && <p className="text-base font-bold text-gray-900">{yen(wish.price)}</p>}
        <p className="text-xs text-gray-700 mt-1 leading-relaxed">
          {due ? `${ago(ymd(new Date(wish.createdAt)), today)}に入れました` : <><strong className="inline-block mr-2 font-bold text-gray-900">{left > 0 ? `あと${left}日` : 'きょう聞きます'}</strong>{left > 0 && <span className="inline-block">{dayOf(wish.askAt)}に聞きます</span>}</>}
        </p>
        {wish.note && <p className={cx('text-sm text-gray-900 mt-1 leading-relaxed break-words whitespace-pre-wrap', wish.note.length > LONG && 'line-clamp-5')}><span className="text-xs text-gray-700">ひとこと：</span>{wish.note}</p>}
      </div>
      {!due && (
        <button type="button" aria-expanded={open} aria-controls={panel} aria-label={`いま決める${about}`} onClick={() => !twice() && onToggle()} className="w-full min-h-[44px] mt-3 px-2 py-2 rounded-xl flex items-center justify-center gap-1.5 text-sm font-bold bg-white text-gray-700 border border-gray-200 shadow-sm hover:bg-gray-50 transition active:scale-[0.98]">
          いま決める<ChevronDown size={18} className={cx('shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      )}
      {open && (
        <div id={panel} className={cx('mt-4 space-y-4', !due && 'animate-in fade-in')}>
          <Clues wish={wish} />
          {/* どちらかをすすめて見せない。AI が「買ってもよさそう」と答えたものも、やめたくなったものも、ここに並ぶ。 */}
          <div className={cx('grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(7rem,50%-0.25rem)),1fr))] gap-2', due && 'sm:flex')}>
            <Button kind="tint" icon={Hand} onClick={() => onDecide('skip')} aria-label={`見送る${about}`} className={wide}>見送る</Button>
            <Button kind="tint" icon={ShoppingBag} data-nav={`buy-${wish.id}`} onClick={() => onDecide('buy')} aria-label={`買った${about}`} className={wide}>買った</Button>
            <Button icon={Hourglass} onClick={() => onDecide('wait')} aria-label={`もう1週間考える${about}`} className="col-span-full">もう1週間考える</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
