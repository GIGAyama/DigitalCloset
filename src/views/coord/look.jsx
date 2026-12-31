import React, { useEffect, useRef } from 'react';
import { useCloset } from '../../closet.jsx';
import { fromTop } from '../../lib/coords.js';
import { useNav } from '../../nav.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { shield } from '../../ui/press.js';

/** コーデの服の並び。どのコーデも、トップスから靴・小物の順にそろえる。 */
export function Clothes({ ids, className }) {
  const { byId } = useCloset();
  return <Outfit wrap ids={fromTop(ids, byId)} className={className} />;
}

/** 場面や暑さ寒さの札を、折り返して全部見せる。横に送る形は、指で送れる縦のスマホだけにする。 */
export const WRAP = 'lg:[&_[role=group]]:flex-wrap short:[&_[role=group]]:flex-wrap mouse:[&_[role=group]]:flex-wrap';

/**
 * 押したボタンごと中身が入れかわったときの後始末。box の中を押したあとに key が変わったら、
 *   ・続けて押した 2 回めを、受けつけない（shield）。
 *   ・消えたフォーカスを box に移す。そのままだと、キーボードの人は画面の先頭に戻される。
 *   ・box の上の端が画面の外なら、そこまで戻す。中身が短くなると、何に変わったのかが見えない。
 */
export const useSettle = (box, key) => {
  const { scroller } = useNav();
  const before = useRef(key);
  const inside = useRef(false);
  useEffect(() => {
    // iPhone では、ボタンを押してもフォーカスが付かない。押した所と両方を見る。
    const look = (e) => { inside.current = Boolean(box.current?.contains(e.target)); };
    document.addEventListener('pointerdown', look, true);
    document.addEventListener('focusin', look, true);
    return () => { document.removeEventListener('pointerdown', look, true); document.removeEventListener('focusin', look, true); };
  }, [box]);
  useEffect(() => {
    if (before.current === key) return;
    before.current = key;
    if (!inside.current || !box.current) return;
    shield();
    if (!document.activeElement || document.activeElement === document.body) box.current.focus({ preventScroll: true });
    if (box.current.getBoundingClientRect().top < scroller.current.getBoundingClientRect().top) box.current.scrollIntoView({ block: 'start' });
  }, [box, key, scroller]);
};
