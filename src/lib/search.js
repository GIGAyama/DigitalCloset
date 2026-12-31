/**
 * 検索の言葉と、服をくらべる。
 *
 * 探すときの言葉は、登録したときの言葉とちがうことが多い。「ユニクロ」と「UNIQLO」、「セーター」と「ニット」、
 * 「黒パンツ」と「ブラックのスラックス」。同じものだと分かる言いかえは、ここでぜんぶ引き受ける。
 */
import { canonicalColor, splitColor } from '../ai/color.js';

/** 全角と半角、大文字と小文字、ひらがなとカタカナのちがいを無くす。 */
export const fold = (s) => (s === null || s === undefined ? '' : String(s)).normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
/** くらべるときの形。「ネイビーのパンツ」と「ネイビーパンツ」、「mont-bell」と「montbell」を同じにする。 */
const plain = (s) => fold(s).replace(/[の・\-'’.,&/ ]/g, '');
const katakana = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

// ブランドは、カタカナでも英字でも探せるように。どちらで登録したかは、覚えていられない。
const BRANDS = {
  ユニクロ: 'UNIQLO', ジーユー: 'GU', 無印: 'MUJI', ザラ: 'ZARA', ギャップ: 'GAP', ビームス: 'BEAMS', シップス: 'SHIPS', グローバルワーク: 'GLOBAL WORK', ローリーズファーム: 'LOWRYS FARM',
  アーバンリサーチ: 'URBAN RESEARCH', ユナイテッドアローズ: 'UNITED ARROWS', ワークマン: 'WORKMAN', ナイキ: 'NIKE', アディダス: 'adidas', プーマ: 'PUMA', アシックス: 'asics', ミズノ: 'MIZUNO',
  ニューバランス: 'New Balance', コンバース: 'CONVERSE', チャンピオン: 'Champion', デサント: 'DESCENTE', ノースフェイス: 'NORTH FACE', ザノースフェイス: 'NORTH FACE', パタゴニア: 'patagonia', コロンビア: 'Columbia',
  モンベル: 'mont-bell', リーバイス: "Levi's", ラルフローレン: 'Ralph Lauren', ラコステ: 'LACOSTE',
};
// 左の言葉で探したら、右の言葉でも探す。
const WORDS = {
  むじ: '無印|MUJI', セーター: 'ニット', ニット: 'セーター', ズボン: 'パンツ|スラックス|ジーンズ|チノ', ジーパン: 'ジーンズ|デニム', ジーンズ: 'デニム|ジーパン', デニム: 'ジーンズ|ジーパン',
  半袖: 'Tシャツ|ポロシャツ', はんそで: '半袖|Tシャツ|ポロシャツ', トレーナー: 'スウェット', スウェット: 'トレーナー', ワイシャツ: 'シャツ', ジャンパー: 'ジャケット|ブルゾン', 上着: 'アウター', うわぎ: 'アウター', くつ: '靴', 運動靴: 'スニーカー', ぼうし: '帽子', かばん: 'バッグ|リュック', 鞄: 'バッグ|リュック',
  コットン: '綿', 綿: 'コットン', リネン: '麻', 麻: 'リネン', レザー: '革', 革: 'レザー', ウール: '毛', はる: '春', なつ: '夏', あき: '秋', ふゆ: '冬',
  くろ: 'ブラック', しろ: 'ホワイト', はいいろ: 'グレー', こん: 'ネイビー', あお: 'ブルー', みずいろ: '水色', あか: 'レッド', みどり: 'グリーン', きいろ: 'イエロー', ちゃいろ: 'ブラウン', むらさき: 'パープル',
};
const ALSO = [...Object.entries(BRANDS), ...Object.entries(BRANDS).map(([kana, name]) => [name, kana]), ...Object.entries(WORDS)].map(([from, to]) => [plain(from), to.split('|').map(plain)]);
// 打っている途中（「ゆにく」）でも見つかるように、はじめが合えばよいことにする。
const alsoOf = (w) => ALSO.filter(([from]) => (w.length < 2 ? from === w : from.startsWith(w))).flatMap(([, to]) => to);

/**
 * 「冬物」を「冬」に、「黒い服」を「黒い」に、「2024年」を「2024」にする。
 * 「物」や「服」は、どの服にも当てはまる。さがす言葉に入れると、名前に「服」と書いた服しか見つからない。
 * 「着物」「制服」のように、それで 1 つの言葉になっているものは、そのまま探す。
 */
const ANY = /^(.*?)(?:服|物|もの|やつ|用)$/;
const trim = (w) => {
  const front = w.match(ANY)?.[1] ?? w;
  const [color, left] = splitColor(katakana(front));
  const known = !front || /^(?:[春夏秋冬]+|はる|なつ|あき|ふゆ)$/.test(front) || (color && !left.replace(/^[色イ]+/, ''));
  return (known ? front : w).replace(/^((?:19|20)\d\d)年(?:もの|物)?$/, '$1');
};

/** 1 つの言葉を、打ったまま・言いかえ・色と残り に分けておく。1 着ごとに分けなおすと重い。 */
const readWord = (given) => {
  // 「パーカー」と「パーカ」のように、終わりの長音はあったり無かったりする。
  const word = given.length > 3 ? given.replace(/ー$/, '') : given;
  const [color, left] = splitColor(katakana(given));
  const rest = color ? plain(left.replace(/^[色イ]+/, '')) : '';
  return { word, also: alsoOf(word), color, rest: rest && readWord(rest) };
};

const texts = new WeakMap();
const textOf = (i) => {
  if (!texts.has(i)) texts.set(i, `\n${[i.name, i.brand, i.category, i.color, i.size, i.material, i.memo, i.place, i.seasons.join(''), i.purchaseYear].map(plain).join('\n')}\n`);
  return texts.get(i);
};
// 「GU」のような短い名前は、ほかの言葉の中にもある。言いかえのときは、欄の中身がちょうど同じものだけにする。
const hasAlso = (item, w) => textOf(item).includes(/^[a-z]{1,2}$/.test(w) ? `\n${w}\n` : w);
const hit = (item, { word, also, color, rest }) => textOf(item).includes(word) || also.some((w) => hasAlso(item, w))
  || (color !== null && color === canonicalColor(item.color) && (!rest || hit(item, rest)));

/** 検索の言葉から、「この服は合うか」を答える関数を作る。空白か「の」で区切った言葉に、ぜんぶ合うものだけを選ぶ。 */
export const finder = (query) => {
  const words = fold(query).replace(/([^\s・])の(?=[^\sー])/g, '$1 ').split(/\s+/).map((w) => plain(trim(w))).filter(Boolean).map(readWord);
  return (item) => words.every((w) => hit(item, w));
};
