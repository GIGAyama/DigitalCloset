/**
 * クローゼットの一覧に関わる計算。画面にもデータベースにも触らないので、そのまま確かめられる。
 */
import { ago, daysBetween, fromYmd, ymd } from './date.js';
import { ALL, EMPTY_QUERY, NONE, SEASONS, costPerWear, filterItems, presetYear, seasonNow, valuesOf, wearCount, yen } from './items.js';

/** 並び順 → カードに出す値。くらべている値を見せないと、並んだわけが分からない。 */
const SHOWN = {
  worn_long_ago: 'last', worn_recent: 'last', wears_many: 'count', wears_few: 'count', cpw_low: 'cost', price_high: 'price', price_low: 'price',
};
/** カードの名前の下に出す 1 行。 */
export const tileNote = (item, { sort, idle }, wears, today = ymd()) => {
  const last = wears.get(item.id)?.last;
  const count = wearCount(wears, item.id);
  const never = count ? '着た日の記録なし' : 'まだ着ていない';
  switch (SHOWN[sort] || (idle ? 'last' : '')) {
    case 'last': return last ? ago(last, today) : never;
    case 'count': return count ? `${count}回` : never;
    case 'cost': return item.price === null ? '値段なし' : count ? `1回 ${yen(costPerWear(item, wears))}` : never;
    case 'price': return item.price === null ? '値段なし' : yen(item.price);
    default: return item.brand || item.category;
  }
};

// 言葉の切れ目。ひらがなの後ろと、カタカナ・漢字・英字が入れかわる所。漢字だけの「名称未設定」は、よく出るので決めておく。
const SEAM = /名称(?=未設定)|[ぁ-ん](?=[ァ-ヶ一-龠A-Z])|[一-龠々](?=[ァ-ヶ])|[ァ-ヶー](?=[一-龠A-Z])/g;
// カタカナの続く名前は、終わりの「〜シャツ」「〜ジャケット」の前でも切れる。
const WEAR = /^(.*[ァ-ヶー]{2})(シャツ|ブラウス|ニット|セーター|カットソー|スウェット|パーカー|カーディガン|ベスト|ジャケット|コート|ブルゾン|パンツ|スラックス|デニム|スカート|ワンピース|シューズ|ブーツ|サンダル|スニーカー|ローファー|キャップ|ハット|マフラー|ベルト|バッグ|ポーチ)$/;
// カタカナの長い言葉の中で、切っても読める所。「タートル／ネック」「オックス／フォード」「チャコール／グレーの」の前。
const JOINT = /([ァ-ヶー]{2})(?=(?:ネック|タートル|クルー|カラー|スリーブ|ショルダー|フォード|サッカー|サイズ|シルエット|フィット|オーバー|オール|アップ|ダウン|ブレーカー|サック|チェック|ボーダー|ストライプ|プリント|プリーツ|フレア|レース|コットン|リネン|ウール|レザー|フリース|ストレッチ|ブレンド|ワイド|スキニー|ストレート|ロング|ショート|ハーフ|グレー|ブルー|グリーン|ピンク|ブラウン|ベージュ|ネイビー|イエロー|レッド|パープル)(?![ァィゥェォッャュョヮーン]))/g;
/**
 * 名前を、読みやすい切れ目で分ける。「グリーンの長／袖カットソー」ではなく「グリーンの／長袖カットソー」と折り返すため。
 * 切れ目だけで折り返すと 2 行に入らない名前は null（もっと細かく分ける pieces を使う）。
 *   line … カードの 1 行に入る文字の数。8 は、いちばん狭い画面のとき。Infinity なら、いつも分けて返す
 */
export const phrases = (name, line = 8) => {
  const parts = name.replace(SEAM, '$&\u200b').split('\u200b').flatMap((p) => p.match(WEAR)?.slice(1) || [p]);
  const width = (s) => [...s].reduce((n, c) => n + (c <= '~' ? 0.6 : 1), 0);
  let [lines, used] = [1, 0];
  for (const p of parts) {
    if (width(p) > line) return null;
    if (used + width(p) > line) { lines += 1; used = 0; }
    used += width(p);
  }
  return lines <= 2 ? parts : null;
};
/** もっと細かく分けたもの。言葉の切れ目だけでは 2 行に入らない名前や、せまい所に出す名前で使う。1 行に入る短い言葉（5 文字まで）は切らない。 */
export const pieces = (name) => phrases(name, Infinity).flatMap((p) => (p.length > 5 ? p.replace(JOINT, '$1\u200b').replace(/ +/g, '$&\u200b').split('\u200b').filter(Boolean) : [p]));
/**
 * それでも 1 行に入らない言葉を、終わりの 2〜4 文字と、その前に分ける。途中で折り返すしかないときに、
 * 「カーディガ／ン」と 1 文字だけを残したり、「サロペ／ット」「ワンピ／ース」と、行のはじめに来ない字で始めたりしないため。
 * 英語の長い言葉は、終わりの 3 文字を離さない（「Mountaineer／ing」）。
 */
export const ending = (word) => (word.match(/^(.*[ァ-ヶー]{2})((?![ァィゥェォッャュョヮーン])[ァ-ヶー]{2,4})$/) || word.match(/^(.*[A-Za-z]{5})([A-Za-z]{3} *)$/))?.slice(1) || [word];
/**
 * もっと長い言葉は、どこで切れてもよいが、行のはじめに来てはいけない字（ー・小さい字・ン）だけは、前の字から離さない。
 * ブラウザにまかせると、Safari では「クリスマスツリ／ー」と離れる。[そのまま, ひとまとまり, そのまま, …] と、かわりばんこに返す。
 */
export const clusters = (word) => word.split(/([^ァィゥェォッャュョヮーン][ァィゥェォッャュョヮーン]+)/);

// --- しぼりこみ -------------------------------------------------------------
const KEYS = ['category', 'color', 'season', 'place', 'year', 'brand'];
/** 値が空の服を選んだときの言い方。「（なし）」だけでは、何が無いのか分からない。 */
const BLANK = { category: 'カテゴリなし', color: '色なし', season: '季節なし', place: '手元にある', year: '購入年なし', brand: 'ブランドなし' };
export const choiceText = (key, value) => (value === NONE ? BLANK[key] : key === 'year' && value !== ALL ? `${value}年` : value);

const newestYears = (items) => [...new Set(items.map((i) => i.purchaseYear).filter(Boolean))].sort().reverse();
const valuesFor = (key, items, order) => {
  if (key === 'season') return [...SEASONS, ...(items.some((i) => !i.seasons.length) ? [NONE] : [])];
  return key === 'year' ? valuesOf(items, 'purchaseYear', newestYears(items), { none: true }) : valuesOf(items, key, order, { none: true });
};
/**
 * しぼりこみの候補を [{ value, count }] で返す。先頭は「すべて」。
 * count … ほかの条件はそのままで、それを選んだときに残る数。選ぶ前に、行き止まりだと分かるように。
 * order … 候補の並び（カテゴリや色の候補）。無いものは、服の多い順。購入年は、いつも新しい順。季節は、春から
 */
export const choicesOf = (key, items, query, wears, today = ymd(), order = []) => {
  const rest = filterItems(items, { ...query, [key]: ALL }, wears, today);
  return [ALL, ...valuesFor(key, items, order)].map((value) => ({ value, count: filterItems(rest, { [key]: value, onlySeason: query.onlySeason }, wears, today).length }));
};

/** 衣がえで残す服をのぞけるのは、春・夏・秋・冬のどれかでしぼっているときだけ。 */
export const bySeason = (query) => SEASONS.includes(query.season);
/** 衣がえで残す服の呼び方。「1年中着る服」か、「春も着る服」。 */
export const stayText = (season, today = ymd()) => { const now = seasonNow(fromYmd(today)); return season === now ? '1年中着る服' : `${now}も着る服`; };
/** 衣がえで残す服をのぞくと、いくつ減るか。 */
export const stayCount = (items, query, wears, today = ymd()) => {
  const left = (onlySeason) => filterItems(items, { ...query, onlySeason }, wears, today).length;
  return bySeason(query) ? left(false) - left(true) : 0;
};

/** しぼっている条件を [{ key, text, off }] にする。off は、外すときに query へ重ねるもの。 */
export const conditions = (query, today = ymd()) => [
  ...KEYS.filter((k) => query[k] !== ALL).map((key) => ({ key, text: choiceText(key, query[key]), off: { [key]: ALL } })),
  ...(query.onlySeason && bySeason(query) ? [{ key: 'onlySeason', text: `${stayText(query.season, today)}をのぞく`, off: { onlySeason: false } }] : []),
  ...(query.favorite ? [{ key: 'favorite', text: 'お気に入り', off: { favorite: false } }] : []),
  ...(query.idle ? [{ key: 'idle', text: 'しばらく着ていない', off: { idle: false } }] : []),
];
/** 条件をぜんぶ外す。並び順は残す。text も渡すと、さがす言葉は残る。 */
export const cleared = (query, text = '') => ({ ...EMPTY_QUERY, sort: query.sort, text });

// --- きょう・案内 -------------------------------------------------------------
/** その日の服の ID（記録した順）。 */
export const wornOn = (logs, date) => [...new Set(logs.filter((l) => l.date === date).map((l) => l.itemId))];

export const BACKUP = { items: 5, first: 14, again: 30, later: 14 };
/**
 * 書き出しをすすめるか。
 *   last … 前に書き出した日 / later … 前に「閉じる」を押した日（どちらも、無ければ空文字）
 */
export const shouldBackUp = ({ items, last = '', later = '', today = ymd() }) => {
  // 端末の時計が動いて、覚えた日が先の日付になっていることがある。そのときは覚えていないのと同じにする。
  const since = (date) => { const n = date ? daysBetween(date, today) : -1; return n < 0 ? null : n; };
  if (items.length < BACKUP.items || (since(later) ?? BACKUP.later) < BACKUP.later) return false;
  if (since(last) !== null) return since(last) >= BACKUP.again;
  return daysBetween(ymd(new Date(Math.min(...items.map((i) => i.createdAt)))), today) >= BACKUP.first;
};

/**
 * 服の記録が、知らないうちに消えたように見えるか。kept … 前に開いたときの控え { n: 服の数, date }
 * 自分で消したときは、消した印（gone）が残っている。印も無いなら、端末が入れ物ごと消したと考える。
 */
export const looksLost = ({ items, gone, kept }) => !items.length && !gone.length && kept?.n > 0;

// --- キーボード・まとめて選ぶ ---------------------------------------------------
/**
 * ます目の中で、矢印を押したあとの番号。at … いまの番号 / cols … 1 行に並ぶ数
 * 動けないときは、いまの番号のまま返す（呼ぶ側は、画面をふつうに送らせる）。
 */
export const moveTo = (key, at, count, cols) => {
  const row = (n) => Math.floor(n / cols);
  switch (key) {
    case 'ArrowRight': return Math.min(at + 1, count - 1);
    case 'ArrowLeft': return Math.max(at - 1, 0);
    // 最後の行が短いときは、下に服が無い列からでも、最後の服へ下りられる。
    case 'ArrowDown': return at + cols < count ? at + cols : row(at) < row(count - 1) ? count - 1 : at;
    case 'ArrowUp': return at - cols >= 0 ? at - cols : at;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return at;
  }
};

/** 購入年を、多い順に [年, 着数] で。まだ入っていない服は '' に数える（countBy は、空のものを数えない）。 */
export const yearsIn = (items, yearIn = (i) => i.purchaseYear) => {
  const count = new Map();
  for (const y of items.map(yearIn)) count.set(y, (count.get(y) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};
/** まとめて購入年を入れるときの、はじめの年。いちばん多い年。どの服も空なら、登録したときと同じく、登録した年。 */
export const yearToStart = (items) => {
  const [year] = yearsIn(items).find(([y]) => y) || yearsIn(items, (i) => presetYear('', i.createdAt || undefined))[0];
  return year;
};

/** まとめて変える前の値。「元に戻す」で、そのまま patchItems に渡す。 */
export const valuesBefore = (items, ...keys) => items.map((i) => ({ id: i.id, ...Object.fromEntries(keys.map((k) => [k, i[k]])) }));
