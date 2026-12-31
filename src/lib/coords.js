/**
 * コーデに関わる計算。画面にもデータベースにも触らないので、そのまま確かめられる。
 *   ids … 服の ID の並び / byId … 服の ID → 服の Map / wears … wearStats() の返り値
 */
import { SLOTS, TYPES } from '../ai/catalog.js';
import { likedPairs, profile, readAs, readRequest, scoreOutfit } from '../ai/style.js';
import { fold, isAtHand } from './items.js';

/** 同じ組み合わせか。並びの順は問わない。 */
export const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/** コーデの題。名前が無ければ、はじめの 2 着の名前から作る。 */
export const coordName = ({ name, itemIds }, byId) => name.trim()
  || itemIds.map((id) => byId.get(id)?.name).filter(Boolean).slice(0, 2).join('と') || '名前のないコーデ';

/** コーデのうち、これから着られる服の ID。手放した服と、消した服をのぞく。 */
export const wearable = (ids, byId) => ids.filter((id) => byId.has(id) && !byId.get(id).disposedAt);

const PLACE = Object.keys(SLOTS);
/** 見せる順。トップス・ボトムス・上着・靴・小物。記録した順や選んだ順のままだと、コーデごとに並びがちがって見くらべにくい。 */
export const fromTop = (ids, byId) => {
  const at = new Map(ids.map((id) => [id, byId.has(id) ? PLACE.indexOf(profile(byId.get(id)).slot) : PLACE.length]));
  return [...ids].sort((a, b) => at.get(a) - at.get(b));
};

/** コーデの服が、全部そろって記録された日。新しい順。 */
export const daysTogether = (ids, wears) => {
  const [first = [], ...rest] = ids.map((id) => wears.get(id)?.dates || []);
  const others = rest.map((dates) => new Set(dates));
  return first.filter((d) => others.every((set) => set.has(d)));
};

/**
 * コーデを着た日。手放した服があるときは、残りの服がそろった日で数える。
 * ［きょう着る］は残りの服だけを記録するので、全部の服で数えると、着ても「まだ着ていない」のままになる。
 */
export const coordDays = (ids, byId, wears) => { const rest = wearable(ids, byId); return daysTogether(rest.length > 1 ? rest : ids, wears); };

// --- 一覧の並べかえと、しぼりこみ ---------------------------------------------
export const COORD_SORTS = { new: '新しい順', rating: '評価の高い順', rest: 'しばらく着ていない順' };
/** [値, 見せる文字, 残すものの条件] */
export const COORD_STARS = [
  ['', '★すべて', () => true], ['5', '★5だけ', (n) => n === 5], ['4', '★4以上', (n) => n >= 4], ['3', '★3以上', (n) => n >= 3],
  ['low', '★2以下', (n) => n === 1 || n === 2], ['none', '評価なし', (n) => !n],
];
export const COORD_VIEW = { text: '', star: '', sort: 'new' };

/** 名前・メモ・服の名前で探し、★でしぼって並べる。空白で区切った言葉は、すべて含むものだけを出す。 */
export const arrangeCoords = (coords, { text, star, sort }, byId, wears) => {
  const words = fold(text).split(/\s+/).filter(Boolean);
  const all = (c) => fold([c.name, c.memo, ...c.itemIds.map((id) => byId.get(id)?.name)].join('\n'));
  const [, , keep] = COORD_STARS.find(([v]) => v === star) || COORD_STARS[0];
  const last = new Map(coords.map((c) => [c.id, coordDays(c.itemIds, byId, wears)[0] || '']));
  const rule = {
    rating: (a, b) => b.rating - a.rating,
    // まだ 1 度もそろって着ていないものが、いちばん先に来る。
    rest: (a, b) => (last.get(a.id) < last.get(b.id) ? -1 : last.get(a.id) > last.get(b.id) ? 1 : 0),
  }[sort];
  return coords.filter((c) => keep(c.rating) && (!words.length || words.every((w) => all(c).includes(w))))
    .sort((a, b) => rule?.(a, b) || b.createdAt - a.createdAt);
};

// --- 合いそうな順 -------------------------------------------------------------
/** もう選んだ服と、着る場所が重なるか。カーディガンと中に着る服、小物どうしは、重なってよい。 */
const clash = (a, b) => {
  const body = ['tops', 'bottoms'];
  if (a.slot === b.slot) return a.slot !== 'acc' && a.type !== 'cardigan' && b.type !== 'cardigan';
  return (a.slot === 'dress' && body.includes(b.slot)) || (b.slot === 'dress' && body.includes(a.slot));
};
/**
 * 選んだ服に合いそうな順に並べる。AI がコーデを選ぶときと同じ点を使う。
 * まだ選んでいないトップスかボトムスを先に、着る場所が重なる服と、手元に無い服を後ろにする。
 */
export const byFit = (items, ids, { coords = [], now = new Date() } = {}) => {
  const all = new Map(items.map((i) => [i.id, profile(i)]));
  const picked = ids.map((id) => all.get(id)).filter(Boolean);
  if (!picked.length) return items;
  const req = readRequest('', now);
  const liked = likedPairs(coords);
  const has = new Set(picked.map((p) => p.slot));
  const lacks = (slot) => ['tops', 'bottoms'].includes(slot) && !has.has(slot) && !has.has('dress');
  const point = new Map(items.map((i) => {
    const p = all.get(i.id);
    return [i.id, scoreOutfit([...picked.filter((x) => x !== p), p], req, liked)
      + (lacks(p.slot) ? 0.8 : 0) - (picked.some((x) => clash(x, p)) ? 5 : 0) - (isAtHand(i) ? 0 : 1)];
  }));
  return [...items].sort((a, b) => point.get(b.id) - point.get(a.id));
};

// --- 要望の読みとり -----------------------------------------------------------
/**
 * ことばの要望から、AI が読みとれたこと。何も読みとれなければ空の並び。
 * 読みちがいや、読めない言い方に、頼む前に気づけるようにするため。
 */
export const heard = (text) => readAs(readRequest(text));
// 「パンツ」「帽子」のような広い言葉。同じ場所に身につける服なら、当てはまることにする。
const WIDE = ['top', 'pants', 'jacket', 'hat', 'bag'];
const isWish = (p, k) => p.color === k || p.type === k || (WIDE.includes(k) && p.slot === TYPES[k].slot && p.type !== 'skirt');
/**
 * 使いたいと書いてあったのに、どの案にも入っていないもの。だまっていると、伝わらなかったように見える。
 *   none … 手元に 1 着も無いもの / out … 手元にはあるが、案に入らなかったもの（「レッドの服」「スカート」）
 */
export const unmet = (text, outfits, active, byId) => {
  const name = (k) => (k === 'hat' ? SLOTS.hat.name : TYPES[k]?.name || `${k}の服`);
  const among = (list) => { const all = list.map((i) => profile(i)); return (k) => all.some((p) => isWish(p, k)); };
  const used = among(outfits.flatMap((o) => o.itemIds).map((id) => byId.get(id)).filter(Boolean));
  const here = among(active.filter(isAtHand));
  const left = readRequest(text).want.filter((k) => !used(k));
  return { none: left.filter((k) => !here(k)).map(name), out: left.filter(here).map(name) };
};

// 要望の読みとり（ai/style.js）でいう場面 → 場面を選ぶ札（ui/Situation.jsx）の値
const SCENES = { ceremony: '式典', active: '動く日', formal: '仕事', casual: '休日', date: 'デート' };
/** その日の行事に合う、場面の札。分からない行事なら空文字（おまかせ）。 */
export const sceneOf = (events) => SCENES[readRequest(events.join('、')).occasion] || '';

// --- 作れなかったとき ---------------------------------------------------------
/**
 * コーデを 1 組も作れなかったわけと、次にすること。
 *   next … 'add' 服を足す / 'place' 置き場所を直す（place に、いちばん多い置き場所） / 'change' 条件を変える
 * base … 主役の服の ID。手元に無くても使う / refused … すすめないことにした組み合わせ（「合わない」や★1・★2）があるか
 */
export const whyNone = (active, base = null, refused = false) => {
  const here = active.filter((i) => isAtHand(i) || i.id === base);
  const away = active.filter((i) => !here.includes(i));
  const slots = (list) => new Set(list.map((i) => profile(i).slot));
  const [now, later] = [slots(here), slots(away)];
  const names = (list) => list.map((s) => SLOTS[s].name).join('と');
  const lack = now.has('dress') ? [] : ['tops', 'bottoms'].filter((s) => !now.has(s));
  const packed = here.length < 2 || lack.some((s) => later.has(s));
  if (packed && away.length) {
    const count = new Map();
    for (const i of away) count.set(i.place, (count.get(i.place) || 0) + 1);
    const place = [...count].sort((a, b) => b[1] - a[1])[0][0];
    const what = here.length < 2 ? '手元にある服が足りません' : `手元にある服に、${names(lack.filter((s) => later.has(s)))}がありません`;
    return { next: 'place', place, text: `${what}。洗濯中やしまってある服（${away.length}着）は、使わないようにしています。もう手元にあるなら、置き場所を直してください。` };
  }
  if (lack.length) return { next: 'add', text: `コーデを組むには、${names(lack)}が要ります。登録すると、選べるようになります。` };
  return { next: 'change', text: `この条件で組めるものは、見つかりませんでした。${refused ? '「合わない」と答えた組み合わせと、★1・★2のコーデは出しません。' : ''}条件を変えるか、服を増やすと、見つかることがあります。` };
};
