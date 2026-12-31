import React from 'react';
import { cx } from '../../ui/index.jsx';

const look = 'tap-44 max-w-full px-4 py-2 rounded-full text-left text-xs font-bold bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 transition active:scale-95';

/** 押すと、すぐ聞ける文の並び。photo … 写真を選ぶボタンも並べるとき { text, icon, onClick } */
export const Asks = ({ label, list, onAsk, photo, className }) => (
  <div role="group" aria-label={label} className={cx('flex flex-wrap gap-x-2 gap-y-2.5', className)}>
    {list.map((text) => <button key={text} type="button" onClick={() => onAsk(text)} className={look}><span>{text}</span></button>)}
    {photo && <button type="button" onClick={photo.onClick} className={cx(look, 'inline-flex items-center gap-1.5')}><photo.icon size={14} className="shrink-0 text-blue-700" aria-hidden="true" /><span>{photo.text}</span></button>}
  </div>
);
