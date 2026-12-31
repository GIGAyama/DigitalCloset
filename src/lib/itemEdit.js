/**
 * 登録した服を直すときの計算。編集・登録した服を確かめる・まとめて入れる の画面で使う。
 */
import { NO_NAME, tidyItem, toPrice, toYear } from './items.js';

/** 同じ値か。数で入っている値段と、欄に打った文字も比べられる。 */
export const sameValue = (a, b) => String(a ?? '') === String(b ?? '');

// --- 編集 -------------------------------------------------------------------
/** 入力欄で直せる項目と、画面での呼び名。 */
export const LABELS = {
  name: '名前', category: 'カテゴリ', color: '色', seasons: '季節', price: '値段', purchaseYear: '購入年', wornBefore: '登録する前に着た回数',
  brand: 'ブランド', size: 'サイズ', material: '素材', memo: 'メモ', coordinate: '合わせ方', advice: 'お手入れ',
};
/** 足した写真を開き終わらないうちに、保存や読みとりを押したとき。進めると、その写真が抜ける。 */
export const OPENING = '写真を開いています。終わってから、もう一度押してください';
const KEYS = Object.keys(LABELS);
const text = (v) => String(v ?? '');
const pick = (keys, from) => Object.fromEntries(keys.map((k) => [k, from[k]]));

/** 服を、入力欄に出す形にする。仮の名前は空にして、自分の名前をすぐ打てるようにする。 */
export const toForm = (item) => ({ ...pick(KEYS, item), name: item.name === NO_NAME ? '' : item.name, createdAt: item.createdAt });

/** 打ちかけの欄だけを取り出す。開いたとき（was）と同じ欄は入らない。何も打っていなければ {}。 */
export const typed = (was, value) => pick(KEYS.filter((k) => text(was[k]) !== text(value[k])), value);

/**
 * 保存する項目。いまの服とくらべて、中身がちがうものだけを返す。
 * 「3,990」と 3990 のような、書き方だけのちがいは数えない。
 */
export const changes = (item, value) => {
  const [a, b] = [tidyItem(item), tidyItem({ ...item, ...value })];
  return pick(KEYS.filter((k) => k in value && text(a[k]) !== text(b[k])), b);
};

/**
 * 直している間に、服のほうが変わったとき（うしろの読みとりが終わった・ほかのタブで直した）。
 * まだ触っていない欄だけを、新しい中身に合わせる。
 */
export const follow = (was, value, now) => ({ ...now, ...typed(was, value) });

// --- AI の見立ての選び直し ----------------------------------------------------
/**
 * 種類や色を選び直したときに、書き直す項目。空の欄と、前の見立て（was）のままの欄だけを、
 * 新しい見立て（made）に合わせる。自分で書いた名前などは変えない。
 */
export const refit = (value, was, made) => pick(Object.keys(made).filter((k) => !text(value[k]).trim() || text(value[k]) === text(was[k])), made);

/**
 * 服の、いまの中身にいちばん合う見立て。選び直してから離れた服も、開き直したときに、選んだところから続けられる。
 * list … [{ made: その見立てで作った中身, … }]。同じだけ合うときは、先にあるもの
 */
export const closest = (item, list) => {
  const score = ({ made }) => Object.keys(made).filter((k) => text(item[k]) === text(made[k])).length;
  return list.reduce((best, x) => (score(x) > score(best) ? x : best));
};

// --- まとめて入れる -----------------------------------------------------------
/** 値段・購入年・サイズが、まだ入っていないか。0 円は「もらった服」なので、入っている。 */
export const lacks = (item, key) => (key === 'price' ? item.price === null : !item[key]);

/** 打った文字を、保存する値にする。空なら、空に戻す値。 */
export const toValue = (key, value, item) => {
  const s = text(value).trim();
  if (key === 'price') return s ? toPrice(s) : null;
  return key === 'purchaseYear' ? toYear(s, item.createdAt || undefined) : s;
};
