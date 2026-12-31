import React from 'react';
import { CircleHelp, Hand, ThumbsUp } from 'lucide-react';
import { cx } from '../../ui/index.jsx';

/** 理由の並び。 */
export const Points = ({ title, lines, children }) => (lines.length > 0 || children) && (
  <section>
    <h4 className="text-xs font-bold text-gray-600 mb-1">{title}</h4>
    {lines.length > 0 && <ul className="list-disc pl-5 space-y-1 text-sm text-gray-800 leading-relaxed">{lines.map((s) => <li key={s}>{s}</li>)}</ul>}
    {children && <div className="mt-2">{children}</div>}
  </section>
);

/** 手持ちが少なくて、言い切らなかった答えか。 */
export const isUnsure = (verdict) => /とは言えません/.test(verdict[0] || '');

/** 結論。色のほかに、印と文でも分かるようにする。plain … 地の色を付けない（そばに同じ色のボタンが並ぶとき） */
export function Verdict({ lines, stop, plain = false }) {
  if (!lines.length) return null;
  const [first, ...rest] = lines;
  const unsure = isUnsure(lines);
  const Icon = unsure ? CircleHelp : stop ? Hand : ThumbsUp;
  return (
    <div className={cx('flex items-start gap-3', plain ? 'text-gray-900' : 'p-4 rounded-2xl fc-outline', !plain && (stop || unsure ? 'bg-gray-100 text-gray-900' : 'bg-blue-50 text-blue-900'))}>
      <Icon size={plain ? 20 : 22} className="shrink-0 mt-0.5" aria-hidden="true" />
      <p className="min-w-0 text-sm leading-relaxed"><strong className="block text-base font-bold">{first}</strong>{rest.join('')}</p>
    </div>
  );
}
