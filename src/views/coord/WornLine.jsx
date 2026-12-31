import React from 'react';
import { useCloset } from '../../closet.jsx';
import { coordDays } from '../../lib/coords.js';
import { ago, jpDate } from '../../lib/date.js';
import { cx } from '../../ui/index.jsx';

/** この組み合わせで着た回数と、最後に着た日。 */
export function WornLine({ ids, className }) {
  const { byId, wears, today } = useCloset();
  const days = coordDays(ids, byId, wears);
  const last = days[0] === today ? 'きょう' : days[0] && `${ago(days[0], today)}の${jpDate(days[0], today)}`;
  return <p className={cx('text-xs text-gray-700 leading-relaxed', className)}>{last ? `この組み合わせで${days.length}回着ました。最後は${last}です。` : 'この組み合わせで着た記録は、まだありません'}</p>;
}
