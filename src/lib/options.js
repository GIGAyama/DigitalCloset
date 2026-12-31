/**
 * カテゴリと色の「候補」の、並びとしまい場所。kind は 'categories' か 'colors'。
 */
import { countBy } from './items.js';

// was は、前の版が使っていた名前。前の版の画面が開いたまま残っていると、閉じるときに、そこへ古い並びを書く。
// 同じ名前を使うと、こちらで直した候補が、だまって元に戻ってしまう。
const PLACE = {
  categories: { key: 'giga_closet_categories', was: 'giga_closet_custom_categories' },
  colors: { key: 'giga_closet_colors', was: 'giga_closet_custom_colors' },
};
/** しまってある並び。1 度も変えていない・はじめの候補に戻した・中身がこわれているときは null。 */
export const storedOption = (kind) => {
  const { key, was } = PLACE[kind];
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(was));
    // 前の版では、同じ名前をいくつも入れられた。残すと、消したはずの行が画面に残る。
    if (Array.isArray(list) && list.length && list.every((s) => typeof s === 'string')) return [...new Set(list)];
  } catch { /* はじめの候補を使う */ }
  return null;
};
/** 候補をしまう。null は「はじめの候補」の印。印を消すだけにすると、前の版がしまった並びが出てくる。 */
export const storeOption = (kind, list) => { try { localStorage.setItem(PLACE[kind].key, JSON.stringify(list)); return true; } catch { return false; } };

/** 入れようとした名前がだめなわけ。よければ空文字。 */
export const whyNot = (list, name) => (!name ? '名前を入れてください' : list.includes(name) ? `「${name}」は、もうあります` : '');

const OTHER = 'その他';
/** 足した並び。「その他」がいちばん下にあるときは、その上に入れる。 */
export const withOption = (list, name) => (list[list.length - 1] === OTHER ? [...list.slice(0, -1), name, OTHER] : [...list, name]);

/** いくつも足した並び。もうある名前は、いまの場所のまま。 */
export const withOptions = (list, names) => names.reduce((all, x) => (all.includes(x) ? all : withOption(all, x)), list);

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
