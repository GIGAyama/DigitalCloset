/**
 * 商品ページや品質表示の写真から読んだ文字を、登録する情報に分ける。
 *
 * ⚠️ 書いてあることだけを使う。見つからないものは返さない（推測で埋めない）。
 */
import { typeInText } from './catalog.js';
import { canonicalColor } from './color.js';

// 表記ゆれを消した、比べるための形
const plain = (s) => String(s || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9ぁ-んァ-ヶー一-龠]/g, '');

// --- ブランド ---------------------------------------------------------------
// いろいろなブランドを売る店。ここの名前は、ブランドとしては使わない。
const MALLS = ['zozo', 'zozotown', 'amazon', 'rakuten', '楽天', '楽天市場', '楽天ファッション', 'yahoo', 'mercari', 'メルカリ', 'ラクマ', 'buyma', 'magaseek', 'shoplist', 'locondo', 'google', 'instagram', 'paypay', 'fashionwalker', 'farfetch', 'ssense', 'セカンドストリート', 'ベイクルーズ', 'baycrews', 'アンドエスティ', 'andst'];
// 自分の名前のブランドも持つ店。ほかに見つからないときだけ使う。
const SHOPS = ['BEAMS', 'UNITED ARROWS', 'SHIPS', 'JOURNAL STANDARD', 'URBAN RESEARCH', 'nano・universe', 'BARNEYS NEW YORK', 'TOMORROWLAND', 'EDIFICE', 'ABC-MART'];
const BRANDS = ['UNIQLO', 'ユニクロ', 'GU', 'ジーユー', '無印良品', 'MUJI', 'しまむら', 'ZARA', 'H&M', 'GAP', 'WEGO', 'LOWRYS FARM', 'GLOBAL WORK', 'niko and...', 'earth music&ecology', 'studio CLIP', 'coen', 'green label relaxing', 'BEAMS PLUS', 'BEAMS BOY', 'BEAUTY&YOUTH', 'THE SHOP TK', 'TAKEO KIKUCHI', 'COMME CA ISM', '洋服の青山', 'AOKI', 'はるやま', 'ORIHICA', 'ミズノ', 'MIZUNO', 'asics', 'アシックス', 'NIKE', 'ナイキ', 'adidas', 'アディダス', 'PUMA', 'プーマ', 'New Balance', 'ニューバランス', 'CONVERSE', 'コンバース', 'VANS', 'Reebok', 'Champion', 'チャンピオン', 'UNDER ARMOUR', 'Le Coq Sportif', 'FILA', 'KAPPA', 'DESCENTE', 'デサント', 'THE NORTH FACE', 'ザ・ノース・フェイス', 'patagonia', 'パタゴニア', 'Columbia', 'コロンビア', 'mont-bell', 'モンベル', 'Snow Peak', 'スノーピーク', 'Marmot', 'MAMMUT', "ARC'TERYX", 'HELLY HANSEN', 'NANGA', 'TAION', 'DANTON', 'ダントン', 'CHUMS', 'GRAMICCI', 'KAVU', "Levi's", 'リーバイス', 'Lee', 'Wrangler', 'EDWIN', 'エドウイン', 'Dickies', 'ディッキーズ', 'Carhartt', 'カーハート', 'RED WING', 'Timberland', 'ティンバーランド', 'Dr.Martens', 'ドクターマーチン', 'Clarks', 'クラークス', 'BIRKENSTOCK', 'ビルケンシュトック', 'crocs', 'クロックス', 'REGAL', 'リーガル', 'Ralph Lauren', 'ラルフローレン', 'LACOSTE', 'ラコステ', 'FRED PERRY', 'フレッドペリー', 'TOMMY HILFIGER', 'Calvin Klein', 'BURBERRY', 'Paul Smith', 'ポールスミス', 'Brooks Brothers', 'agnes b.', 'A.P.C.', 'SAINT JAMES', 'セントジェームス', 'orslow', 'AURALEE', 'COMOLI', 'nanamica', 'KAPTAIN SUNSHINE', 'STUSSY', 'Supreme', 'NEIGHBORHOOD', 'HUMAN MADE', 'A BATHING APE', 'COMME des GARCONS', 'ISSEY MIYAKE', "Y's", 'UNDERCOVER', 'sacai', 'GUCCI', 'PRADA', 'LOUIS VUITTON', 'CHANEL', 'HERMES', 'COACH', 'kate spade', 'PORTER', '吉田カバン', 'Manhattan Portage', 'GREGORY', 'OUTDOOR PRODUCTS', 'anello', 'CA4LA', 'NEW ERA', 'ニューエラ', 'G-SHOCK', 'CASIO', 'SEIKO', 'CITIZEN', 'JINS', 'Zoff', 'ワークマン', 'WORKMAN'];

const isIn = (list, text) => list.some((b) => plain(b) === plain(text));
const SITE = /https?:|www\.|\.(com|jp|net|shop|store|tokyo)\b/i;
const isMall = (text) => SITE.test(text) || MALLS.some((m) => plain(text) === plain(m) || (plain(m).length > 4 && plain(text).startsWith(plain(m))));

/** 行の中にある、知っているブランド。短い名前は、行がその名前だけのときに限る（"GU" など）。 */
const knownBrand = (text, list) => list.filter((b) => {
  if (plain(text) === plain(b)) return true;
  if (plain(b).length < 4) return false;
  // 単語の途中には当てない（"coach" と "approach" など）
  const at = text.toLowerCase().indexOf(b.toLowerCase());
  const letter = (c) => /[a-z0-9ァ-ヶー]/i.test(c || '');
  return at >= 0 && !letter(text[at - 1]) && !letter(text[at + b.length]);
}).sort((a, b) => b.length - a.length)[0];

/** 2 つの文字列に続けて共通する、いちばん長い部分の長さ */
const shared = (a, b) => {
  let best = 0;
  let row = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const next = [0];
    for (let j = 1; j <= b.length; j++) { next[j] = a[i - 1] === b[j - 1] ? row[j - 1] + 1 : 0; best = Math.max(best, next[j]); }
    row = next;
  }
  return best;
};

const MENU = /^(menu|login|log ?in|sign ?in|cart|search|home|sale|new|news|men|women|mens|womens|kids|shop|shopping|items?|top|online ?store|official|free|share|close|back|next|sold ?out|size|color|price|detail|description)\b|made in|point/i;

// --- 値段 -------------------------------------------------------------------
const PRICE = /[¥￥]\s*(\d{1,3}(?:[,，.]\d{3})+|\d{3,7})|(\d{1,3}(?:[,，]\d{3})+|\d{3,7})\s*円/g;
const NOT_PRICE = /送料|ポイント|point|pt\b|以上|以下|未満|割引|値引|クーポン|coupon|\boff\b|月々|分割|手数料|無料|最大|獲得|還元/i;
const OLD_PRICE = /定価|参考|通常|元の|メーカー希望|値下げ前|本体|税抜|税別|セール前/;

const prices = (pages) => pages.flatMap((page) => page.lines.flatMap((l) => {
  if (NOT_PRICE.test(l.text)) return [];
  return [...l.text.matchAll(PRICE)].map((m) => {
    const value = Number((m[1] || m[2]).replace(/[,，.]/g, ''));
    const before = l.text.slice(Math.max(0, m.index - 8), m.index);
    return { value, line: l, page, score: (l.y1 - l.y0) / page.w * 40 + (/税込/.test(l.text) ? 1 : 0) - (OLD_PRICE.test(before) ? 3 : 0) };
  });
})).filter((p) => p.value >= 100 && p.value < 10_000_000).sort((a, b) => b.score - a.score);

// --- 組成 -------------------------------------------------------------------
const FIBERS = {
  綿: /綿|コットン|cotton/, ウール: /ウール|羊毛|毛|wool/, カシミヤ: /カシミ[ヤア]|cashmere/, ポリエステル: /ポリエステル|polyester/, ポリウレタン: /ポリウレタン|polyurethane|elastane|spandex/,
  ナイロン: /ナイロン|nylon|polyamide/, アクリル: /アクリル|acrylic/, レーヨン: /レーヨン|rayon|viscose/, キュプラ: /キュプラ|cupro/, 麻: /麻|リネン|linen|ramie|hemp/, 絹: /絹|シルク|silk/,
  モヘヤ: /モヘ[ヤア]|mohair/, アルパカ: /アルパカ|alpaca/, アンゴラ: /アンゴラ|angora/, テンセル: /テンセル|リヨセル|tencel|lyocell/, モダール: /モダール|modal/, アセテート: /トリアセテート|アセテート|acetate/,
  牛革: /牛革|cow ?leather/, 羊革: /羊革|ラムレザー|lamb ?skin/, 合成皮革: /合成皮革|合皮/, 天然皮革: /天然皮革|本革|leather/, ダウン: /ダウン|down/, フェザー: /フェザー|feather/, 複合繊維: /複合繊維|指定外繊維/,
};
const FIBER = Object.values(FIBERS).map((r) => r.source).join('|');
const PARTS = '表地|裏地|本体|身頃|中わた|中綿|詰め物|詰物|つめもの|袖裏|袖|衿|襟|リブ部分|リブ|別布|配色|底材|甲材|ポケット裏|shell|lining|body|filling|fill';
const PART_NAMES = { shell: '表地', body: '本体', lining: '裏地', filling: '中わた', fill: '中わた' };

export const readMaterial = (text) => {
  // 行の切れ目で「裏 / 地」のように分かれるので、つなげてから読む。
  const t = String(text).normalize('NFKC').replace(/\s*\n\s*/g, ' ').toLowerCase()
    .replace(/([ぁ-んァ-ヶー一-龠]) (?=[ぁ-んァ-ヶー一-龠])/g, '$1');
  // 「綿 60%」の順か「60% cotton」の順かを、先に決める。混ぜて読むと、知らない素材が
  // 1 つあるだけで「毛 80% ナイロン 20%」を「ナイロン 80%」と取りちがえる。
  const after = `(?<fiber>${FIBER})\\s*[:：]?\\s*(?<rate>\\d{1,3})\\s*%`;
  const before = `(?<rate>\\d{1,3})\\s*%\\s*(?<fiber>${FIBER})`;
  const count = (re) => [...t.matchAll(new RegExp(re, 'g'))].length;
  const token = new RegExp(`(?<part>${PARTS})|${count(before) > count(after) ? before : after}`, 'g');
  const groups = [];
  let part = '';
  for (const m of t.matchAll(token)) {
    if (m.groups.part) { part = PART_NAMES[m.groups.part] || m.groups.part; continue; }
    const rate = Number(m.groups.rate);
    const word = m.groups.fiber;
    if (!rate || rate > 100) continue;
    const fiber = Object.keys(FIBERS).find((k) => new RegExp(`^(${FIBERS[k].source})$`).test(word));
    let g = groups[groups.length - 1];
    if (!g || g.part !== part || g.sum + rate > 100) { g = { part, sum: 0, list: [] }; groups.push(g); }
    if (g.list.some((x) => x.startsWith(fiber))) continue;
    g.sum += rate;
    g.list.push(`${fiber}${rate}%`);
  }
  // 日本語と英語で 2 度書いてあるページがあるので、同じ内容は 1 つにする。
  const said = new Set();
  return groups.filter((g) => { const k = g.list.join(); const seen = said.has(k) && !g.part; said.add(k); return !seen; })
    .map((g) => (g.part ? `${g.part}: ` : '') + g.list.join('・') + (g.sum < 100 ? `・ほか${100 - g.sum}%` : '')).join(' / ');
};

/** 同じ高さの文字を左から順に並べて、1 行の文にする。表や品質表示は、素材と割合が離れている。 */
const inRows = (lines) => {
  const rows = [];
  for (const l of [...lines].sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)) {
    const mid = (l.y0 + l.y1) / 2;
    const row = rows[rows.length - 1];
    if (row && Math.abs(mid - row.mid) < (l.y1 - l.y0) * 0.4) row.list.push(l); else rows.push({ mid, list: [l] });
  }
  return rows.map((r) => r.list.sort((a, b) => a.x0 - b.x0).map((l) => l.text).join(' ')).join('\n');
};

// --- 全体 -------------------------------------------------------------------
/** 「ラベル：値」か、ラベルのすぐ右・すぐ下に書いてある値 */
const labelled = (lines, label) => {
  for (const l of lines) {
    const m = l.text.match(new RegExp(`^[\\s【\\[■●・]*(?:${label})[】\\]]?\\s*(?:名)?\\s*[:：/／]?\\s*(.*)$`, 'i'));
    if (!m) continue;
    if (m[1]) { if (/^[】\]:：/／]|[:：】]/.test(l.text.slice(0, l.text.length - m[1].length).slice(-2)) || /\s$/.test(l.text.slice(0, l.text.length - m[1].length))) return m[1].trim(); continue; }
    const h = l.y1 - l.y0;
    const right = lines.filter((x) => x !== l && Math.abs((x.y0 + x.y1) / 2 - (l.y0 + l.y1) / 2) < h * 0.7 && x.x0 >= l.x1 - h * 0.5).sort((a, b) => a.x0 - b.x0)[0];
    const below = lines.filter((x) => x.y0 >= l.y1 - h * 0.4 && x.y0 < l.y1 + h * 1.5 && Math.abs(x.x0 - l.x0) < h * 2).sort((a, b) => a.y0 - b.y0)[0];
    if (right || below) return (right || below).text.trim();
  }
  return '';
};

/** 文字の無い、いちばん広い帯。商品ページでは、そこに商品の写真がある。 */
const photoBand = ({ lines, h }) => {
  let end = 0;
  let best = [0, 0];
  for (const l of [...lines, { y0: h, y1: h }].sort((a, b) => a.y0 - b.y0)) {
    if (l.y0 - end > best[1] - best[0]) best = [end, l.y0];
    end = Math.max(end, l.y1);
  }
  return best[1] - best[0] > h * 0.2 ? [best[0] / h, (best[1] - best[0]) / h] : null;
};

/**
 * pages … 写真 1 枚ごとの { w, h, lines: [{ text, sure, x0, y0, x1, y1 }] }
 * 返り値の isPage は「商品ページらしいか」。ふつうの服の写真に写った文字を、
 * 商品名や値段と思いこまないために使う。
 */
export const readPage = (input) => {
  const pages = input.map((p) => {
    // 時計があれば、その行は端末の表示（電池や電波）なので除く。切り抜いた写真には無い。
    const clock = p.lines.find((l) => l.y0 < p.w * 0.1 && /^\D{0,2}\d{1,2}[:：]\d{2}/.test(l.text));
    const top = clock ? clock.y1 : -1;
    return { ...p, lines: p.lines.filter((l) => l.sure > 0.6 && plain(l.text) && (l.y0 + l.y1) / 2 > top).sort((a, b) => a.y0 - b.y0) };
  });
  const lines = pages.flatMap((p) => p.lines);
  // 2 枚目からは「おすすめ商品」の値段が混ざりやすい。前の写真にあれば、そちらを使う。
  const cost = pages.map((p) => prices([p])[0]).find(Boolean);
  const material = readMaterial(pages.map((p) => inRows(p.lines)).join('\n'));
  const isPage = Boolean(cost || material);
  const out = { isPage, photo: null };
  if (material) out.material = material;

  const tag = pages.map((p) => labelled(p.lines, 'ブランド|brand')).find((v) => v && v.length <= 40 && !isMall(v));
  if (!isPage) {
    // 服の写真に写ったロゴ。知っている名前のときだけ使う。
    const logo = tag || lines.map((l) => knownBrand(l.text, [...BRANDS, ...SHOPS])).find(Boolean);
    return { ...out, ...(logo && { brand: logo }) };
  }

  // 発売年が書いてあっても、買った年とは限らないので、購入年には入れない。
  const tone = labelled(lines, 'カラー|色|colou?r');
  // 「ネイビー / ブラック」のように並んでいるときは、どれを買うのか分からない。
  if (tone && !/[/／、,|]/.test(tone) && canonicalColor(tone)) out.color = canonicalColor(tone);

  if (!cost) return { ...out, ...(tag && { brand: tag }), photo: pages[0] ? photoBand(pages[0]) : null };
  out.price = cost.value;

  const { page } = cost;
  out.photo = page === pages[0] ? photoBand(page) : null;
  const tall = (l) => l.y1 - l.y0;
  const head = page.lines.filter((l) => l.y0 < cost.line.y0);
  // アドレス欄。空白の無い英字で、画面の上のほうにある。
  const address = page.lines.filter((l) => l.y0 < page.w * 0.35 && (SITE.test(l.text) || (!/\s/.test(l.text.trim()) && /[a-z]{5}/i.test(l.text) && plain(l.text).length >= 6)));
  const own = page.lines.find((l) => !address.includes(l) && /^[^\d¥￥]+$/.test(l.text) && plain(l.text).length >= 4 && !isMall(l.text) && !isIn(SHOPS, l.text)
    && address.some((a) => shared(plain(a.text), plain(l.text)) >= Math.max(4, Math.min(plain(a.text).length, plain(l.text).length) * 0.75)));

  const isTitle = (l) => !address.includes(l) && l !== own && plain(l.text).length >= 4 && !/[>＞›»]|https?:|\.(com|jp|net)|%|^\d[\d,.:]*$/.test(l.text)
    && !MENU.test(l.text) && !isMall(l.text) && !isIn([...BRANDS, ...SHOPS], l.text) && !/^(ブランド|カラー|サイズ|素材|品番|販売価格|価格|税込|レビュー)/.test(l.text) && !NOT_PRICE.test(l.text);
  const title = head.filter(isTitle).map((l) => ({ l, s: tall(l) / page.w * 40 + (typeInText(l.text) ? 1.5 : 0) + (l.y0 / cost.line.y0) * 0.5 })).sort((a, b) => b.s - a.s)[0]?.l;
  // 2 行、3 行に折り返した商品名をつなぐ。
  const whole = title ? [title] : [];
  const joins = (a, b) => a.x0 - b.x0 < tall(a) && b.x0 - a.x0 < tall(a) && b.y0 - a.y1 < tall(a) * 0.6 && b.y0 > a.y0 && Math.abs(tall(a) - tall(b)) < tall(a) * 0.2;
  for (let more = true; more && whole.length < 3;) {
    const up = head.find((l) => !whole.includes(l) && isTitle(l) && joins(l, whole[0]));
    const down = head.find((l) => !whole.includes(l) && isTitle(l) && joins(whole[whole.length - 1], l));
    if (up) whole.unshift(up); else if (down) whole.push(down);
    more = Boolean(up || down);
  }
  const first = whole[0];
  if (title) {
    const latinEnd = (a, b) => /[A-Za-z0-9.,]$/.test(a) && /^[A-Za-z0-9]/.test(b);
    out.name = whole.map((l) => l.text.trim()).reduce((a, b) => a + (latinEnd(a, b) ? ' ' : '') + b).replace(/\s+/g, ' ').slice(0, 60);
  }

  const latin = (l) => /^[A-Za-zÀ-ÿ0-9 .,&'’・·•×+\-®™]+$/.test(l.text) && /[A-Za-z]{3}/.test(l.text);
  const tidy = (s) => s.replace(/[®™"“”]+/g, '').replace(/\s+/g, ' ').trim();
  const near = title && head.filter((l) => !whole.includes(l) && !address.includes(l) && l.y1 <= first.y0 + tall(title) * 0.3 && first.y0 - l.y1 < tall(title) * 3 && latin(l) && !MENU.test(l.text) && !isMall(l.text)).pop();
  const logo = page.lines.filter((l) => l.y0 < page.h * 0.35 && !whole.includes(l) && !address.includes(l) && latin(l) && l.sure > 0.9 && plain(l.text).length >= 4 && !MENU.test(l.text) && !isMall(l.text))
    .sort((a, b) => tall(b) - tall(a))[0];
  const known = [...head.filter((l) => l !== title), ...(title ? [title] : []), ...lines].map((l) => knownBrand(l.text, BRANDS)).find(Boolean);
  const brand = tag || (own && tidy(own.text)) || known || (near && tidy(near.text)) || (logo && tidy(logo.text)) || lines.map((l) => knownBrand(l.text, SHOPS)).find(Boolean);
  // 「nano · universe」のような字の間のずれは、知っている名前ならその書き方にそろえる。
  if (brand) out.brand = [...BRANDS, ...SHOPS].find((b) => plain(b) === plain(brand)) || brand;
  return out;
};
