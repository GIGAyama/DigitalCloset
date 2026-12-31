/**
 * 服の種類ごとの知識。AI が見分けた種類（labels.json の types）を、
 * 日本語の呼び名・着る場所・季節・手入れへつなぐ。
 *
 * formal … きちんとした度合い（0 = 部屋着、3 = 式典）。離れすぎた組み合わせを避けるのに使う。
 */
const T = (name, slot, seasons, formal, words, material = '') => ({ name, slot, seasons: [...seasons], formal, words, material });

export const TYPES = {
  tshirt: T('Tシャツ', 'tops', '春夏秋', 0.9, /T ?シャツ|ティーシャツ|半袖カットソー/i),
  longtee: T('長袖カットソー', 'tops', '春秋冬', 1, /長袖|ロンT|カットソー/i),
  sweatshirt: T('スウェット', 'tops', '春秋冬', 0.6, /スウェット(?!パンツ)|トレーナー/),
  hoodie: T('パーカー', 'tops', '春秋冬', 0.5, /パーカー|フーディ/),
  cardigan: T('カーディガン', 'tops', '春秋冬', 1.8, /カーディガン/, 'ニット'),
  knit: T('ニット', 'tops', '秋冬', 1.7, /ニット(?!帽)|セーター/, 'ニット'),
  polo: T('ポロシャツ', 'tops', '春夏', 1.6, /ポロ(シャツ)?/),
  shirt: T('シャツ', 'tops', '春夏秋', 2.2, /シャツ/),
  blouse: T('ブラウス', 'tops', '春夏秋', 2.2, /ブラウス/),
  tank: T('タンクトップ', 'tops', '夏', 0.5, /タンク|ノースリーブ|キャミ/),
  top: T('トップス', 'tops', '春夏', 1.5, /トップス/),
  tailored: T('テーラードジャケット', 'outer', '春秋冬', 3, /テーラード|ブレザー|スーツ/),
  denimjacket: T('デニムジャケット', 'outer', '春秋', 1, /デニムジャケット|G ?ジャン/i, 'デニム'),
  leatherjacket: T('レザージャケット', 'outer', '春秋冬', 1.4, /レザージャケット|ライダース/, 'レザー'),
  down: T('ダウンジャケット', 'outer', '冬', 0.9, /ダウン|中綿/, 'ナイロン・ポリエステル'),
  coat: T('コート', 'outer', '秋冬', 2.4, /コート/),
  jacket: T('ジャケット', 'outer', '春秋冬', 1.3, /ジャケット|ブルゾン|ジャンパー|アウター|ウィンドブレーカー/),
  dress: T('ワンピース', 'dress', '春夏秋', 2.1, /ワンピ(ース)?|ドレス/),
  jeans: T('ジーンズ', 'bottoms', '春夏秋冬', 1, /ジーンズ|ジーパン|デニム(?!ジャケット)/, 'デニム'),
  slacks: T('スラックス', 'bottoms', '春夏秋冬', 2.6, /スラックス|センタープレス/),
  sweatpants: T('スウェットパンツ', 'bottoms', '春秋冬', 0.2, /スウェットパンツ|ジャージ|ジョガー|レギンス/),
  shorts: T('ショートパンツ', 'bottoms', '夏', 0.4, /ショートパンツ|短パン|ハーフパンツ/),
  skirt: T('スカート', 'bottoms', '春夏秋冬', 1.9, /スカート/),
  pants: T('パンツ', 'bottoms', '春夏秋冬', 1.7, /パンツ|ズボン|チノ/),
  leathershoes: T('革靴', 'shoes', '春夏秋冬', 2.8, /革靴|ローファー/, 'レザー'),
  boots: T('ブーツ', 'shoes', '秋冬', 1.6, /ブーツ/),
  sandals: T('サンダル', 'shoes', '夏', 0.4, /サンダル/),
  heels: T('パンプス', 'shoes', '春夏秋冬', 2.8, /パンプス|ヒール/),
  sneakers: T('スニーカー', 'shoes', '春夏秋冬', 0.9, /スニーカー|運動靴/),
  beanie: T('ニット帽', 'hat', '秋冬', 0.7, /ニット帽|ビーニー/, 'ニット'),
  cap: T('キャップ', 'hat', '春夏秋冬', 0.6, /キャップ/),
  hat: T('ハット', 'hat', '春夏秋冬', 1.4, /ハット|帽子/),
  backpack: T('リュック', 'bag', '春夏秋冬', 0.8, /リュック|バックパック/),
  bag: T('バッグ', 'bag', '春夏秋冬', 1.8, /バッグ|かばん|鞄|トート/),
  scarf: T('マフラー', 'acc', '秋冬', 1.6, /マフラー|ストール|スカーフ/),
  belt: T('ベルト', 'acc', '春夏秋冬', 1.9, /ベルト/),
  watch: T('腕時計', 'acc', '春夏秋冬', 1.8, /時計/),
  jewelry: T('アクセサリー', 'acc', '春夏秋冬', 1.8, /ネックレス|ピアス|イヤリング|ブレスレット|指輪|アクセ/),
  socks: T('靴下', 'acc', '春夏秋冬', 1, /靴下|ソックス/),
  glasses: T('メガネ', 'acc', '春夏秋冬', 1.5, /メガネ|眼鏡|サングラス/),
};

export const SLOTS = {
  tops: { name: 'トップス', words: /トップス|上着(?!.*アウター)/ },
  bottoms: { name: 'ボトムス', words: /ボトムス|下半身/ },
  dress: { name: 'ワンピース', words: /ワンピース|オールインワン|セットアップ/ },
  outer: { name: 'アウター', words: /アウター|羽織/ },
  shoes: { name: '靴', words: /靴(?!下)|シューズ/ },
  bag: { name: 'バッグ', words: /バッグ|かばん|鞄/ },
  hat: { name: '帽子', words: /帽子/ },
  acc: { name: '小物', words: /アクセサリー|小物|雑貨/ },
};

export const PATTERNS = { solid: '', stripe: 'ストライプ', check: 'チェック', floral: '花柄', dot: 'ドット', print: 'プリント', camo: '迷彩' };
export const SEASONS = ['春', '夏', '秋', '冬'];

// 商品ページの題名は英語のことが多い。
const ENGLISH = {
  tshirt: /T-?SHIRT|\bTEE\b/i, longtee: /LONG ?SLEEVE|CUT ?SEW/i, sweatshirt: /SWEAT ?SHIRT|CREW ?NECK SWEAT/i, hoodie: /HOODIE|PARKA|HOODED/i,
  cardigan: /CARDIGAN/i, knit: /SWEATER|KNIT|PULLOVER/i, polo: /POLO( SHIRT)?/i, shirt: /SHIRT/i, blouse: /BLOUSE/i, tank: /TANK ?TOP/i,
  tailored: /BLAZER|TAILORED JACKET/i, denimjacket: /DENIM JACKET|TRUCKER JACKET/i, leatherjacket: /LEATHER JACKET/i, down: /DOWN (JACKET|COAT|PARKA|VEST)|PUFFER( JACKET)?/i,
  coat: /COAT/i, jacket: /JACKET|BLOUSON/i, dress: /\bDRESS\b|ONE ?PIECE/i, jeans: /JEANS|DENIM PANTS/i, slacks: /SLACKS/i, sweatpants: /SWEAT ?PANTS|JOGGER/i,
  shorts: /\bSHORTS\b|SHORT PANTS/i, skirt: /SKIRT/i, pants: /PANTS|TROUSERS|CHINOS?/i, leathershoes: /LOAFERS?|LEATHER SHOES/i, boots: /BOOTS/i, sandals: /SANDALS?/i,
  heels: /PUMPS|HEELS/i, sneakers: /SNEAKERS?/i, beanie: /BEANIE|KNIT CAP/i, cap: /\bCAP\b/i, hat: /\bHAT\b/i, backpack: /BACK ?PACK|RUCKSACK/i, bag: /\bBAG\b|TOTE/i,
  scarf: /SCARF|MUFFLER/i, belt: /\bBELT\b/i, socks: /\bSOCKS\b/i,
};

/** 文章の中の、いちばん長く一致した種類。「スウェットパンツ」を「スウェット」と読まないため。 */
export const typeInText = (text) => {
  let best = null;
  let len = 0;
  for (const [key, t] of Object.entries(TYPES)) {
    for (const words of [t.words, ENGLISH[key]]) {
      const m = words && String(text || '').match(words);
      if (m && m[0].length > len) { best = key; len = m[0].length; }
    }
  }
  return best;
};

/** 文章の中の着る場所。「トップス」「靴」のような大きなくくりを先に見る。 */
export const slotInText = (text) => Object.keys(SLOTS).find((k) => SLOTS[k].words.test(text || ''))
  || TYPES[typeInText(text)]?.slot || null;

/** 利用者のカテゴリ候補から、その種類に合うものを選ぶ。 */
export const pickUserCategory = (type, options) => {
  const t = TYPES[type];
  return options.find((o) => o === t.name)
    || options.find((o) => typeInText(o) === type)
    || options.find((o) => slotInText(o) === t.slot)
    || (options.includes('その他') ? 'その他' : '未分類');
};

const CARE = {
  デニム: '色落ちしやすいので、裏返して、ほかの服と分けて洗うと安心です。',
  ニット: 'ネットに入れておしゃれ着用の洗剤でやさしく洗い、平らに置いて干すと形がくずれにくいです。',
  レザー: '水洗いは避け、乾いた布でほこりを落として、風通しのよい所にしまってください。',
  'ナイロン・ポリエステル': '熱に弱いので、乾燥機や高い温度のアイロンは避けると安心です。',
  レース: '引っかかりやすいので、ネットに入れてやさしく洗ってください。',
};
const CARE_SLOT = {
  tops: '裏返してネットに入れて洗うと、表の生地やプリントが傷みにくいです。',
  bottoms: 'ファスナーを閉め、裏返して洗うと生地が長持ちします。',
  dress: 'ネットに入れて洗い、肩の形に合うハンガーで干すと型くずれしにくいです。',
  outer: '着たあとにブラシでほこりを落とし、厚みのあるハンガーにかけると長持ちします。',
  shoes: '続けてはかずに 1 日休ませると、湿気がぬけて長持ちします。',
  bag: '中身を出して紙などをつめておくと、形がくずれにくいです。',
  hat: '汗をかいたら内側をかたくしぼった布でふき、形を整えて陰干ししてください。',
  acc: '使ったあとにやわらかい布でふいてからしまうと、きれいなまま保てます。',
};
export const careFor = (type, material) => `${CARE[material] || CARE_SLOT[TYPES[type]?.slot] || CARE_SLOT.tops}洗う前に、洗濯表示を確かめてください。`;
