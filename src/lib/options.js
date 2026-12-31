/**
 * カテゴリと色の「候補」の並び。
 */
import { countBy } from './items.js';

/** 入れようとした名前がだめなわけ。よければ空文字。 */
export const whyNot = (list, name) => (!name ? '名前を入れてください' : list.includes(name) ? `「${name}」は、もうあります` : '');

const OTHER = 'その他';
/** 足した並び。「その他」がいちばん下にあるときは、その上に入れる。 */
export const withOption = (list, name) => (list[list.length - 1] === OTHER ? [...list.slice(0, -1), name, OTHER] : [...list, name]);

/** その名前を、step だけ動かした並び。端のものは、そのまま。 */
export const moveOption = (list, name, step) => {
  const n = list.indexOf(name);
  const to = n + step;
  if (n < 0 || to < 0 || to >= list.length) return list;
  const next = list.filter((x) => x !== name);
  next.splice(to, 0, name);
  return next;
};

/**
 * 消した名前を、もとの場所（before での場所）に戻した並び。
 * そのあとに足したものや、並べかえたことは、そのまま残す。
 */
export const putBack = (list, name, before) => {
  if (list.includes(name)) return list;
  const above = before.slice(0, before.indexOf(name)).filter((x) => list.includes(x)).pop();
  const at = above === undefined ? 0 : list.indexOf(above) + 1;
  return [...list.slice(0, at), name, ...list.slice(at)];
};

/** 服に付いているのに、候補には無い名前。[名前, 着数] を、多い順に。 */
export const strays = (items, field, list) => [...countBy(items, (i) => i[field])].filter(([name]) => !list.includes(name)).sort((a, b) => b[1] - a[1]);
