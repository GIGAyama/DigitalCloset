import React from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import { cx } from '../../ui/index.jsx';

/** 「服3着・着た記録120件」のような、短い言葉の並び。言葉の途中で、行が折れないようにする。 */
export const Joined = ({ list }) => list.map((x, n) => <span key={x} className="inline-block">{x}{n < list.length - 1 && '・'}</span>);

/** 別の画面や窓へ進む 1 行。note には、説明の文か、名前の並び（長いので、2 行で切る）を渡す。 */
export const GoRow = ({ icon: Icon, title, note, count, ...rest }) => (
  // 文字を大きくしている人の画面では、数と矢印を次の行へ送る。
  <button type="button" {...rest} className="w-full min-h-[56px] pl-4 pr-3 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-left rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 transition active:scale-[0.99]">
    <span className="flex-[1_1_7rem] min-w-0 flex items-center gap-3">
      <Icon size={20} className="shrink-0 text-gray-600 max-[279px]:hidden" aria-hidden="true" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold text-gray-900">{title}</span>
        {note && <span className={cx('text-xs text-gray-600 mt-0.5 leading-relaxed', Array.isArray(note) ? 'line-clamp-2' : 'block')}>{Array.isArray(note) ? <Joined list={note} /> : note}</span>}
      </span>
    </span>
    <span className="ml-auto shrink-0 flex items-center gap-3 text-sm font-bold text-gray-700">{count}<ChevronRight size={18} className="shrink-0 text-gray-500" aria-hidden="true" /></span>
  </button>
);

export const Lead = ({ children }) => <p className="text-sm text-gray-700 leading-relaxed">{children}</p>;

/** うまくいかなかったわけ。 */
export const Failed = ({ children, className }) => (
  <p role="alert" className={cx('flex items-start gap-2 text-sm font-bold text-red-700 leading-relaxed break-words', className)}>
    <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" /><span className="min-w-0">{children}</span>
  </p>
);
