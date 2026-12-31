import React, { useRef } from 'react';
import { cx } from '../../ui/index.jsx';
import { MODES } from './modes.js';
import { Phrases } from './Phrases.jsx';

const KEYS = Object.keys(MODES);
const MOVES = { ArrowRight: 1, ArrowLeft: -1 };

/** 使い方の切りかえ。Tab キーで入り、← → で選ぶ。 */
export function Tabs({ mode, onChange }) {
  const list = useRef(null);
  const onKeyDown = (e) => {
    const step = MOVES[e.key];
    if (!step) return;
    e.preventDefault();
    const n = (KEYS.indexOf(mode) + step + KEYS.length) % KEYS.length;
    onChange(KEYS[n]);
    list.current?.children[n]?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label="AI相談室の使い方" data-keys onKeyDown={onKeyDown} className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-gray-100">
      {KEYS.map((k) => {
        const { name, tab, icon: Icon } = MODES[k];
        const on = k === mode;
        return (
          <button key={k} id={`tab-${k}`} type="button" role="tab" aria-label={name} aria-selected={on} aria-controls="talk" tabIndex={on ? 0 : -1} onClick={() => onChange(k)}
            className={cx('min-w-0 min-h-[44px] px-1 py-1.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold leading-tight transition active:scale-[0.97]', on ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-700 hover:bg-gray-200')}>
            <Icon size={18} className="shrink-0 max-[429px]:hidden" aria-hidden="true" /><span><Phrases list={tab} /></span>
          </button>
        );
      })}
    </div>
  );
}
