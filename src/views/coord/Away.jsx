import React from 'react';
import { useCloset } from '../../closet.jsx';

const WHERE = { しまってある: 'しまってあります', ほかの場所: 'ほかの場所にあります' };

/** いま手元に無い服があれば、どれがどこにあるかを書く。着ようとしてから気づくことが無いように。 */
export function Away({ ids }) {
  const { byId } = useCloset();
  const away = ids.map((id) => byId.get(id)).filter((i) => i?.place);
  if (!away.length) return null;
  return <p className="text-xs text-gray-800 bg-gray-100 rounded-lg px-3 py-2 mt-3 leading-relaxed">{away.map((i) => `「${i.name}」は${WHERE[i.place] || `${i.place}です`}。`).join('')}</p>;
}
