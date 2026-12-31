/**
 * 登録しようとしている服の、写真と書きかけの計算。
 *
 * 写真 1 枚は { id, image, source, kind, crop, own, use, keep }。
 *   image … 縮めた写真（data URL）/ source … 縮める前のファイル。AI と、自分で切り抜くときに使う
 *   kind  … AI の見立て。'' まだ見ていない / 'plain' 服の写真 / 'page' 商品ページ / 'text' 品質表示など、字だけの写真
 *   crop  … 商品ページから切り抜いた、服だけの写真 / own … 自分で切り抜いた写真
 *   use   … 'crop'・'image'・'own' のどれを使うか。'' は、おまかせ
 *   keep  … 登録したあとも残すか
 */
import { NO_NAME, autoName, presetYear } from './items.js';
import { tidyWish } from './wishes.js';

const blank = (v) => v === null || v === undefined || String(v).trim() === '' || v === NO_NAME;

export const newPhoto = ({ image, source = image }) => ({ id: crypto.randomUUID(), image, source, kind: '', crop: null, own: null, use: '', keep: true });

/** 一覧に使う写真。選んであればそれ、無ければ、服の写っている最初の 1 枚。 */
export const coverOf = (photos, chosen = '') => photos.find((p) => p.id === chosen) || photos.find((p) => p.kind !== 'text') || photos[0] || null;

/** 使うのは crop・image・own のどれか。おまかせのとき、一覧には服だけの写真を、2 枚目からは字も読める元の画面を使う。 */
export const wayOf = (p, isCover) => {
  const want = p.use || (isCover ? 'crop' : 'image');
  return p[want] ? want : 'image';
};
export const urlOf = (p, isCover) => p[wayOf(p, isCover)];

/** AI に読ませる順。1 度に読む枚数には限りがあるので、一覧に使う写真の次に、まだ読んでいないものを置く。 */
export const readingOrder = (photos, chosen) => {
  const cover = coverOf(photos, chosen);
  const rest = photos.filter((p) => p !== cover);
  return [...(cover ? [cover] : []), ...rest.filter((p) => !p.kind), ...rest.filter((p) => p.kind)];
};
/** AI の答え（shots）を、読ませた写真に付ける。ids は、読ませた順。 */
export const withShots = (photos, ids, shots) => photos.map((p) => {
  const shot = shots[ids.indexOf(p.id)];
  return shot ? { ...p, kind: shot.kind, crop: shot.image } : p;
});

/** 登録する写真。photos は 2 枚目から。 */
export const toSave = (photos, chosen) => {
  const cover = coverOf(photos, chosen);
  return { imageUrl: cover ? urlOf(cover, true) : '', photos: photos.filter((p) => p !== cover && p.keep).map((p) => urlOf(p, false)) };
};

// --- 書きかけ ---------------------------------------------------------------
export const blankItem = () => ({ name: '', category: '', color: '', seasons: [], price: '', purchaseYear: presetYear(''), wornBefore: 0, brand: '', size: '', material: '', memo: '', coordinate: '', advice: '' });

/** 考え中のものから始めるとき。名前を書かずに入れたものは、名前の欄を空にしておく。 */
export const fromWish = (wish) => ({ ...blankItem(), name: wish.name === tidyWish({}).name ? '' : wish.name, brand: wish.brand || '', price: wish.price ?? '', memo: wish.note });

/** 何も書いていないか。はじめから入れてある購入年は、数えない。 */
export const isUntouched = (value) => Object.entries(blankItem()).every(([k, v]) => k === 'purchaseYear' || blank(value[k]) || String(value[k]) === String(v));

const LONG = 20;   // これより長い名前を出すと、小さなスマホでは、知らせが画面をおおってしまう
/** 知らせに出す名前。空なら、色とカテゴリから付く名前。それも無ければ空文字。 */
export const nameOf = (value) => {
  const name = [...(String(value.name ?? '').trim() || autoName(value))];
  return name.join('') === NO_NAME ? '' : name.length > LONG ? `${name.slice(0, LONG).join('')}…` : name.join('');
};

/** AI の答えを待たなくても、何の服か分かるところまで書いてあるか。 */
export const isEnough = (value) => ['name', 'category', 'color'].every((k) => !blank(value[k]));

/**
 * AI が入れたまま、自分では直していない欄を空に戻す。made は、AI が入れた値の控え。
 * 写真を選びなおしたときに、前の写真の答えを「自分で書いたもの」とまちがえて残さないように。
 */
export const withoutMade = (value, made, keys = Object.keys(made)) => {
  const next = { ...value };
  for (const k of keys) if (!blank(made[k]) && String(value[k]) === String(made[k])) next[k] = Array.isArray(value[k]) ? [] : '';
  return next;
};
/**
 * 新しい答え（data）を入れる場所をあける。返り値の made は、このあと AI が入れることになる欄も足した控え。
 * 写真を足して読みなおすと、はじめより正しい答え（商品名など）が来る。自分で直した欄だけを残し、あとは入れかえる。
 */
export const makeRoom = (value, made, data) => {
  const keys = Object.keys(data).filter((k) => !blank(data[k]));
  const next = withoutMade(value, made, keys);
  return { value: next, made: { ...made, ...Object.fromEntries(keys.filter((k) => blank(next[k])).map((k) => [k, data[k]])) } };
};

// --- 画面を開いたときのはじめの形 -------------------------------------------------
// 控えを置く所（sessionStorage）に入るのは 5MB まで。日本語がまじると 1 字を 2 バイトと数える端末があるので、250 万字をこえない。
// こえると、写真だけでなく、書いた文字も残らない。
const ROOM = 2_200_000;
/** 控え。写真は、一覧に使うものから順に、入るだけ。lost は、入らなかった枚数。 */
export const toDraft = ({ step, value, photos, chosen, wish, batch }) => {
  const { imageUrl, photos: rest } = toSave(photos, chosen);
  const all = [imageUrl, ...rest].filter(Boolean);
  let room = ROOM;
  const kept = all.filter((url) => { room -= url.length; return room > 0; });
  return { step, value, wish, batch, photos: kept, lost: all.length - kept.length };
};

/**
 * はじめの形 { step, value, photos, list, batch, wish, resumed, lost }。前の控え・考え中のもの・まっさら の順に見る。
 *   step … 'pick' 写真を選ぶ / 'ask' 1 着か、べつべつかを聞く / 'many' べつべつの服 / 'one' 1 着の登録
 *   list … まだ、どの服の写真か決めていないもの（ask と many で使う）
 *   batch … まとめて登録するときの { year 購入年, read AIに名前や色を入れてもらうか }
 *   lost … 控えに入らず、もう一度選んでもらう写真の枚数
 */
export const firstState = (draft, wish) => {
  const none = { step: 'pick', value: blankItem(), photos: [], list: [], batch: { year: presetYear(''), read: true }, wish: '', resumed: false, lost: 0 };
  if (draft?.value && Array.isArray(draft.photos)) {
    const photos = draft.photos.map((image) => newPhoto({ image }));
    const value = { ...none.value, ...draft.value };
    const again = { ...none, value, batch: { ...none.batch, ...draft.batch }, resumed: true, lost: draft.lost || 0 };
    if (photos.length && ['ask', 'many'].includes(draft.step)) return { ...again, step: draft.step, list: photos };
    if (photos.length || !isUntouched(value)) return { ...again, step: 'one', photos, wish: draft.wish || '' };
  }
  // もう買って登録したものは入れない。続けて登録しているときに読みこみ直すと、同じ服が 2 着になる。
  if (wish && wish.state !== 'bought') return { ...none, value: fromWish(wish), step: 'one', photos: wish.imageUrl ? [newPhoto({ image: wish.imageUrl })] : [], wish: wish.id };
  return none;
};

// --- まとめて登録 ------------------------------------------------------------
/** 1 枚を 1 着として登録する形。read なら、あとで AI に読んでもらう印を付ける。頼まないなら、自分で入れる画面（登録した服を確かめる）に並べる。 */
export const toItems = (photos, { year = presetYear(''), read = true } = {}) => photos.map((p) => ({ imageUrl: p.image, purchaseYear: year, todo: read ? 'read' : 'check' }));
