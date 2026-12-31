/**
 * 相談の質問を読む。どの服のことか・いつのことか・どんな条件か。答えの文は chat.js が作る。
 */
import { TYPES, SLOTS, SEASONS, groupInText, isType, typeInText } from './catalog.js';
import { colorInText } from './color.js';
import { readRequest, thingsIn } from './style.js';
import { fold, toPrice, toYear, yen } from '../lib/items.js';
import { shiftDays, weekStart, ymd, fromYmd } from '../lib/date.js';

// --- 質問の言葉 -------------------------------------------------------------
const PICKING = /コーデ|着る|(?:着|履い|はい|かぶっ)て(?:い[くきけこ]|行)|着て(い|行)|着れば|着たら|着よう|着たい|履きたい|かぶりたい|汚れても(?:いい|よい|大丈夫)|服装|何を?着|組み合わせ|合う|合わせ|おすすめ|提案|選んで|考えて|使った|にして/;
/** 服選びの質問か。「着ていたシャツに墨がついた」は、服選びではない。 */
export const isPicking = (t) => PICKING.test(t.replace(/着てい(?:たら|た|て)/g, ''));
// 「何着よう」「何着れば」の「何着」は、数のことではない。
export const COUNTING = /何着(?![よるれてた])|何足|何枚|何本|いくつ|どれくらい(?:ある|持)|数え|一覧|見せて/;
export const HAVING = /ある[?？]?$|あ(?:る|った)(?:かな|っけ)|ありますか|持って(?:い)?(?:る|ます|た|な(?:い|かった))/;
export const MONEY = /いくら(?:使|つか|かか|分)|総額|合計|全部でいくら|服代|被服費/;
/** 着た記録を聞く言い方。「着たい」「着たら」「着たほうがいい」は、これからのこと。 */
export const isPast = (t) => /着た(?!い|ら|く|こと|ほう|方)|着て(?:い)?た|(?:履い|はい)た(?!ら|こと)|何を?着(?:た|て(?:い)?た)/.test(t);
// 服のことではない質問。「今日」「おすすめ」という言葉だけで、コーデの話とみなさない。
// 「明日は映画に行く」「天気は雨」のように、出かける先や天気を伝えているものは、服の話として受けとる。
export const BEYOND = /コツ|髪型|髪の|メイク|化粧|ネイル/;
export const ELSE = /(?:天気(?:予報)?|気温|予定|映画|音楽|曲|の本|料理|献立|レシピ|ごはん|ご飯|ランチ|ニュース|占い)(?:は|は何|はどう|を教えて)?[?？]?$|何曜日|何日[?？]|何時|何を?食べ/;
export const AGAIN = /ほか|他に|他の|別の|違う|もう[一1]|もっと/;
const FOLLOW = /^(?:じゃあ|じゃ|では|それなら|それでは)?[、\s]*[^、。?？\s]{1,12}(?:なら|だったら|は)[?？]?$/;
/** 「雨の日なら？」「仕事だったら？」。前のコーデの、天気や場面だけを変える聞き方か。 */
export const isFollow = (t, now) => {
  if (!FOLLOW.test(t) || isPicking(t) || /服/.test(t)) return false;
  const r = readRequest(t, now);
  return Boolean(r.occasion || r.temp !== null || r.cold || r.hot || r.rain || r.named);
};
// 種類としては知らない服の言葉。名前に書いてあるかどうかだけを見る。
export const NAMED = /ネクタイ|喪服|礼服|浴衣|着物|水着|ベスト|タートルネック|フリース|白衣|エプロン|上履き|長靴|レインコート|手袋|セットアップ|パジャマ|部屋着|タイツ|ストッキング|オーバーオール/;
const KANA = { ユニクロ: 'uniqlo', ジーユー: 'gu', 無印: '無印良品', ビームス: 'beams', ザラ: 'zara', グローバルワーク: 'global work', ナイキ: 'nike', アディダス: 'adidas', ノースフェイス: 'the north face', ワークマン: 'workman', しまむら: 'しまむら' };

/** 名前が、そのまま書かれた手持ち。同じ名前の服が何着もあるときは、ぜんぶ返す。 */
const byName = (text, closet) => {
  const hits = closet.filter((p) => p.name.length >= 2 && text.includes(p.name)).sort((a, b) => b.name.length - a.name.length);
  return hits.filter((p) => p.name === hits[0].name);
};
/** 質問に出てくる手持ちの服。名前がそのまま書かれたもの → 色と種類が合うもの、の順に探す。 */
export const mentioned = (text, closet) => {
  const exact = byName(text, closet);
  if (exact.length) return exact;
  for (const { type, slot, color } of thingsIn(text)) {
    const hits = type || color ? closet.filter((p) => p.slot === slot && isType(p, type) && (!color || p.color === color)) : [];
    if (hits.length) return hits;
  }
  return [];
};

// --- 条件 -------------------------------------------------------------------
/**
 * 質問の言葉で、手持ちを絞りこむ。
 *   hits … 当てはまる服（profile の形）/ items … 同じ並びの、もとの服
 *   label … 「UNIQLOの服」「3万円以上のアウター」のような、絞りこみの言葉 / count … 条件の数
 */
export const narrow = (t, { closet, items, now }) => {
  const own = new Map(items.map((i) => [i.id, i]));
  const done = (hits, label, more) => ({ hits, items: hits.map((p) => own.get(p.id)), label, count: 1, bought: false, ...more });
  const exact = byName(t, closet);
  if (exact.length) return done(exact, `「${exact[0].name}」`, { slot: exact[0].slot, exact: true });

  const labels = [];
  let hits = closet;
  const by = (label, test) => { labels.push(label); hits = hits.filter((p) => test(p, own.get(p.id))); };

  const words = fold(t);
  const kana = Object.keys(KANA).find((k) => t.includes(k));
  const brand = [...new Set(items.map((i) => i.brand).filter(Boolean))].sort((a, b) => b.length - a.length).find((b) => words.includes(fold(b)) || (kana && fold(b) === fold(KANA[kana])));
  if (brand || kana) by(`${brand || kana}の`, (p, i) => brand && i.brand === brand);

  const money = t.match(/(\d[\d,.万千]*)\s*円?\s*(以上|より高|以下|より安|未満|くらい|ぐらい|前後|台)/);
  const price = money && toPrice(money[1]);
  if (price) {
    // 「3千円台」は 3,999 円まで、「1万円台」は 19,999 円まで。
    const step = 10 ** String(price).match(/0*$/)[0].length;
    const [low, high] = /以上|高/.test(money[2]) ? [price, Infinity] : /以下|安|未満/.test(money[2]) ? [0, price] : money[2] === '台' ? [price, price + step - 1] : [price * 0.8, price * 1.2];
    by(`${yen(price)}${money[2].replace(/高$/, '高い').replace(/安$/, '安い')}の`, (p, i) => i.price !== null && i.price >= low && i.price <= high && !(money[2] === '未満' && i.price === price));
  }
  const year = (/買|購入/.test(t) || MONEY.test(t)) && (t.match(/(20\d\d)\s*年?/)?.[1] || (/去年|昨年|今年|ことし|おととし|一昨年/.test(t) && toYear(t, now.getTime())));
  if (year) by(`${year}年に買った`, (p, i) => i.purchaseYear === year);

  const season = SEASONS.find((s) => t.includes(s));
  if (season) by(`${season}に着られる`, (p) => p.seasons.includes(season));
  const color = colorInText(t);
  if (color) by(`${color}の`, (p) => p.color === color);

  const word = t.match(NAMED)?.[0];
  const type = word ? null : typeInText(t);
  const slot = word ? null : type ? TYPES[type].slot : groupInText(t);
  if (word) {
    const has = (i) => `${i.name}${i.category}${i.memo}`.includes(word);
    // 「部屋着」と書いてある服が無ければ、くつろぐのに向いた服を挙げる。
    if (/部屋着|パジャマ/.test(word) && !items.some(has)) by('部屋着にできそうな服', (p) => ['tops', 'bottoms'].includes(p.slot) && p.formal <= 0.6);
    else by(word, (p, i) => has(i));
  } else if (type) by(TYPES[type].name, (p) => isType(p, type));
  else if (slot) by(SLOTS[slot].name, (p) => p.slot === slot);
  const thing = word || slot;
  return done(hits, `${labels.join('')}${thing ? '' : '服'}`, { word, type, slot, count: labels.length, bought: Boolean(brand || kana || price || year) });
};

// --- いつのことか -----------------------------------------------------------
const two = (n) => String(n).padStart(2, '0');
const STARTS = { 春: 3, 夏: 6, 秋: 9, 冬: 12 };
/**
 * 「先週」「10月」「去年の夏」のような、いつの間の話か。書いてなければ null。
 *   name … 見せる言葉 / has(日付) … その間の日か / week … 1 週間か / year … 年だけの話なら、その年 / rest … 期間の言葉をのぞいた文
 * 月や季節だけが書いてあるときは、もう始まっている、いちばん近いものにする。
 */
export const spanIn = (t, today) => {
  const [y, m] = today.split('-').map(Number);
  const ago = [[2, /おととし|一昨年/], [1, /去年|昨年/], [0, /今年|ことし/]].find(([, re]) => re.test(t))?.[0];
  const said = Number(t.match(/(20\d\d)年/)?.[1]) || (ago === undefined ? null : y - ago);
  const rest = t.replace(/先週|今週|先月|今月|おととし|一昨年|去年|昨年|今年|ことし|20\d\d年の?|\d{1,2}月/g, '');
  const span = (name, from, to, more) => ({ name, has: (d) => d >= from && d <= to, rest, ...more });
  const prefix = (year) => (year === y ? '' : year === y - 1 ? '去年の' : `${year}年の`);

  const week = t.match(/先週|今週/)?.[0];
  if (week) { const from = shiftDays(weekStart(today), week === '先週' ? -7 : 0); return span(week, from, shiftDays(from, 6), { week: true }); }

  const near = t.match(/先月|今月/)?.[0];
  if (near) { const head = ymd(new Date(y, m - (near === '先月' ? 2 : 1), 1)).slice(0, 7); return span(near, `${head}-01`, `${head}-31`); }
  const month = Number(t.match(/(\d{1,2})月(?!\s*\d)/)?.[1]);
  if (month >= 1 && month <= 12) { const year = said || (month <= m ? y : y - 1); return span(`${prefix(year)}${month}月`, `${year}-${two(month)}-01`, `${year}-${two(month)}-31`); }

  const season = SEASONS.find((s) => t.includes(s));
  if (season) {
    const year = said || (`${y}-${two(STARTS[season])}-01` <= today ? y : y - 1);
    return span(`${prefix(year)}${season}`, `${year}-${two(STARTS[season])}-01`, ymd(new Date(year, STARTS[season] + 2, 0)), { rest: rest.replace(season, '') });
  }
  return said ? span(ago === undefined ? `${said}年` : t.match(/おととし|一昨年|去年|昨年|今年|ことし/)[0], `${said}-01-01`, `${said}-12-31`, { year: String(said) }) : null;
};

/** 「きのう」「3日前」「12月25日」「先週の金曜日」のような、もう来た日。書いてなければ空文字。 */
export const dayIn = (t, today) => {
  const near = [[2, /おととい|一昨日/], [1, /きのう|昨日/], [0, /きょう|今日/]].find(([, re]) => re.test(t))?.[0] ?? t.match(/(\d{1,3})日前/)?.[1];
  if (near !== undefined) return shiftDays(today, -near);
  const on = t.match(/(?:(20\d\d)[年/])?(\d{1,2})[月/](\d{1,2})日?/);
  if (on) {
    const [y] = today.split('-').map(Number);
    const days = (on[1] ? [Number(on[1])] : [y, y - 1]).map((year) => `${year}-${two(on[2])}-${two(on[3])}`);
    return days.find((d) => d <= today && ymd(fromYmd(d)) === d) || '';
  }
  const week = '日月火水木金土'.indexOf(t.match(/([日月火水木金土])曜/)?.[1] || '？');
  if (week < 0) return '';
  if (t.includes('先週')) return shiftDays(weekStart(today), week - 7);
  return shiftDays(today, -(((fromYmd(today).getDay() - week + 6) % 7) + 1));
};

/** 「きょう」「あした」「土曜日」のような、これから着る日。書いてなければ空文字。 */
export const wearDay = (t, today) => {
  const near = [[0, /きょう|今日|本日/], [2, /あさって|明後日/], [1, /あした|明日/]].find(([, re]) => re.test(t));
  if (near) return shiftDays(today, near[0]);
  const week = '日月火水木金土'.indexOf(t.match(/([日月火水木金土])曜/)?.[1] || '？');
  if (week < 0 || isPast(t)) return '';
  return t.includes('来週') ? shiftDays(weekStart(today), week + 7) : shiftDays(today, (week - fromYmd(today).getDay() + 7) % 7);
};
/** 天気そのものを聞いているか。「雨が降る日のコーデは？」は、服の質問。 */
export const isSky = (t) => !isPicking(t) && /(?:天気(?:予報)?|気温)(?:は|は何度?|はどう|を教えて)?[?？]?$|(?:雨|雪)(?:は|が|って)?、?(?:降[るり]|ふ[るり])|傘(?:は|が|を|って)?、?(?:いる|要る|必要|持)/.test(t);

/** 「半年」「3か月以上」「2週間」を、日数で。書いてなければ null。 */
export const lengthIn = (t) => {
  const m = t.match(/(?:^|\D)(半|\d{1,3}|[一二三])\s*(年|[かカヶヵケ]月|週間|日)(?:間|以上|も|くらい|ぐらい|ほど|前|着|履|は)/);
  return m && Math.round(({ 半: 0.5, 一: 1, 二: 2, 三: 3 }[m[1]] ?? Number(m[1])) * ({ 年: 365, 週間: 7, 日: 1 }[m[2]] || 30));
};

// --- 前の話の続き -----------------------------------------------------------
const NTH = { 1: 0, 一: 0, ひと: 0, 2: 1, 二: 1, ふた: 1, 3: 2, 三: 2, みっ: 2, 4: 3, 5: 4 };
/** 「2つ目」が、何番めか（0 から）。書いてなければ null。 */
export const nthIn = (t) => { const w = t.match(/(ひと|ふた|みっ|[1-5一二三])(?:つ|番|個|組)目/)?.[1]; return w ? NTH[w] : null; };
/** 「3つ考えて」「1週間分」。出す組の数。書いてなければ null。 */
export const amountIn = (t) => {
  if (/[1一]週間分|平日|[5五]日分/.test(t)) return 5;
  const w = t.match(/([1-5一二三四五])\s*(?:つ|組|パターン|通り|案|コーデ)(?!目)/)?.[1];
  return w ? Number(w) || '一二三四五'.indexOf(w) + 1 : null;
};
/** コーデを出したときの、もとの質問の並び（新しい順）。 */
export const outfitAsks = (history) => history.flatMap((m, n) => (m.groups?.some((g) => g.kind === 'outfit') ? [String(history[n - 1]?.text || '').normalize('NFKC').trim()] : [])).reverse();
/** 「ほかには？」「寒い日なら？」から、もとの質問までさかのぼった並び（古い順）。いまの質問は入らない。 */
export const threadOf = (history, now) => {
  const out = [];
  for (const text of outfitAsks(history)) { out.unshift(text); if (!AGAIN.test(text) && !isFollow(text, now)) break; }
  return out;
};

// 服選びの質問なら、たいてい書いてある言葉。これをのぞいて何か残れば、読みとれなかったことが書いてある。
const COMMON = /きょう|今日|本日|明日|あした|あさって|明後日|今週|来週|週末|今度|次の|朝|夜|午前|午後|[月火水木金土日]曜日?|日|コーデ(?:ィネート)?|服装?|組み合わせ|おすすめ|オススメ|何|なに|どんな|どう|どれ|いい|良い|よい|かな|だろう?|でしょう|ですか?|ます(?:か)?|ください|下さい|お願い(?:します)?|教えて|考えて|提案|選んで|決めて|見せて|出して|着(?:て(?:い[くけ]|行[くけ])?|る|れば|よう|たら|たい)?|合(?:う|わせ)|ほし(?:い|く)|欲し(?:い|く)|して|する|ある|しか|分|平日|[1-9一二三四五]\s*(?:つ|組|日|週間|パターン|通り|案)|から|まで|けど|とき|時|用|私|わたし|[はがをにでとものへやかばねよ、。,.!?！？\s「」・ー〜~…]/g;
/** 読みとれなかった言葉が、残っているか。 */
export const hasLeftover = (t) => t.replace(COMMON, '').length >= 2;
