/**
 * 相談の答えを作る。
 *
 * ⚠️ 文章を自由に作る AI ではない。質問の言葉を読み、手持ちの服と記録から、分かったことだけを答える。
 *    分からない質問に、それらしい答えを作らない（聞き方の例を出す）。
 *
 * 上から順に当てはめ、はじめに当たったものが答えになる：
 *   お礼 → しみ・手入れ → 記録 → 前のコーデの続き → 数・お金 → 整理・買い足し → 色 → 合わせる服 → コーデ
 */
import { TYPES, SLOTS, SEASONS, careFor, groupInText, slotInText, typeInText } from './catalog.js';
import { costPerWear, daysUnworn, fold, isAtHand, seasonNow, toYear, wearCount, yen } from '../lib/items.js';
import { ago, jpDate, shiftDays, ymd } from '../lib/date.js';
import { eventChoices, lastTime, lastYear, wornByDay } from '../lib/days.js';
import { toMetadata } from './advice.js';
import { NEUTRALS, canonicalColor } from './color.js';
import { colorFit, matchingColors, profile, readAs, readRequest, suggest } from './style.js';

const q = (p) => `「${p.name}」`;
/** 答えの形。groups は、文といっしょに写真で見せる服の並び。 */
const say = (text, ...groups) => ({ text, groups: groups.filter((g) => g?.itemIds.length) });
const show = (list, max = Infinity) => ({ kind: 'items', itemIds: list.slice(0, max).map((x) => x.id) });
const unit = (slot) => (slot === 'shoes' ? '足' : '着');

/** 相談のはじめに見せる例。押すと、そのまま聞ける。 */
export const EXAMPLES = ['きょうのコーデは？', '寒い日の仕事用コーデは？', '最近着ていない服は？', 'よく着る服は？', '足りない服は？', '似た服はある？', 'ニットの洗い方は？'];
export const GREETING = 'こんにちは！手持ちの服と着た記録から、コーデや服のことに答えます。\n下の例を押すか、「最高気温10度の仕事の日のコーデは？」「グレーのニットを前に着たのはいつ？」「3万円以上の服は？」のように書いてください。';

// --- 手入れ -----------------------------------------------------------------
const STAINED = /つい[たて]|付い[たて]|落ち|取れ|とれ|汚|よご|こぼ|しみ|シミ|染み/;
const STAINS = [
  [/墨/, '墨は、乾くとほとんど落ちません。乾く前にティッシュで吸い取り、固形の石けんをぬってもみ出すのを、何度かくり返してください。大事な服は、こすらずにクリーニング店へ持っていくのが安心です。'],
  [/チョーク/, '先にぬらさないでください。外で軽くたたくか、やわらかいブラシで粉を落としてから、ふつうに洗えば落ちます。ぬらすと、粉が生地に入りこみます。'],
  [/インク|ボールペン|マジック|ペン(?!シル)/, '油性のペンは、裏に布を当て、消毒用のアルコールをふくませた布で上からたたいて、下の布へ移してください。水性のペンなら、石けんでもみ洗いします。色落ちしないか、目立たない所で先に試してください。'],
  [/絵の具|のり(?!の)|ボンド|接着剤/, '乾く前なら、水かぬるま湯と石けんでもみ洗いしてください。乾いた木工用ののりは、ぬるま湯につけてやわらかくしてからはがします。'],
  [/えり|襟|そで口|袖口|皮脂|汗|黄ばみ/, 'えりとそで口は、洗う前に台所用の中性洗剤か固形の石けんをぬり、少しおいてから洗うと落ちやすいです。'],
  [/泥/, 'ぬれたまま洗うと広がります。よく乾かして泥を払い落としてから、石けんでもみ洗いしてください。'],
];
const TROUBLES = [
  [/シミ|染み|汚れ|よごれ|(^|[のにがはを、])しみ/, '水でぬらした布で、外側から内側へ軽くたたいてください。こするとしみが広がります。油の汚れは、少量の台所用洗剤をなじませてからすすぐと落ちやすいです。色落ちしないか、目立たない所で先に試してください。'],
  [/アイロン/, '洗濯表示のアイロンの印を見て温度を合わせ、少し湿っているうちに、えり・そで・身ごろの順に、縫い目にそってかけてください。ニットやテカリの気になる服は、当て布をするか、蒸気だけを当てます。'],
  [/毛玉/, '毛玉取り器か小さなはさみで、生地を引っぱらずに表面だけを切ってください。洗うときに裏返してネットに入れると、できにくくなります。'],
  [/しわ|シワ/, '洗ったあと、すぐに形を整えて干すのがいちばん効きます。残ったしわは、洗濯表示に合った温度のアイロンか、蒸気を当ててのばしてください。'],
  [/縮|ちぢ/, 'ニットや綿は、熱い湯と乾燥機で縮みやすいです。水かぬるま湯で洗い、平らに置いて干してください。'],
  [/におい|臭/, '着たあとすぐにしまわず、風通しのよい所で一晩干してください。残るときは、酸素系の漂白剤を洗濯表示の範囲で使うと落ちやすいです。'],
  [/色落ち|色移り/, '濃い色の服は、はじめの数回はほかの服と分けて洗ってください。ぬれたまま置いておくと色が移りやすいので、すぐ干しましょう。'],
  [/保管|収納|衣替え|防虫|しまい方|をしま/, 'しまう前に必ず洗って、よく乾かしてください。防虫剤は服の上に置き、ニットはたたみ、コートはハンガーにかけるのが基本です。'],
];

// --- 質問の言葉 -------------------------------------------------------------
const PICKING = /コーデ|着る|着て(い|行)|着れば|着たら|着よう|着たい|履きたい|かぶりたい|服装|何を?着|組み合わせ|合う|合わせ|おすすめ|提案|選んで|考えて|使った|にして/;
const COUNTING = /何着|何足|何枚|何本|いくつ|どれくらい|数え|一覧|見せて/;
const HAVING = /ある[?？]?$|あるかな|ありますか|持って(い)?(る|ます)/;
// 服のことではない質問。「今日」「おすすめ」という言葉だけで、コーデの話とみなさない。
// 「明日は映画に行く」「天気は雨」のように、出かける先や天気を伝えているものは、服の話として受けとる。
const ELSE = /(?:天気(?:予報)?|気温|予定|映画|音楽|曲|の本|料理|献立|レシピ|ごはん|ご飯|ランチ|ニュース|占い)(?:は|は何|はどう|を教えて)?[?？]?$|何曜日|何日[?？]|何時|何を?食べ/;
const AGAIN = /ほか|他に|他の|別の|違う|もう[一1]|もっと/;
// 種類としては知らない服の言葉。名前に書いてあるかどうかだけを見る。
const NAMED = /ネクタイ|喪服|礼服|浴衣|着物|水着|ベスト|タートルネック|フリース|白衣|エプロン|上履き|長靴|レインコート|手袋|セットアップ|パジャマ|部屋着|タイツ|ストッキング|オーバーオール/;
const KANA = { ユニクロ: 'uniqlo', ジーユー: 'gu', 無印: '無印良品', ビームス: 'beams', ザラ: 'zara', グローバルワーク: 'global work', ナイキ: 'nike', アディダス: 'adidas', ノースフェイス: 'the north face', ワークマン: 'workman', しまむら: 'しまむら' };

/** 「パンツ」「帽子」のように、いくつかの種類をまとめて呼ぶ言葉。 */
const WIDE = { pants: ['pants', 'jeans', 'slacks', 'sweatpants', 'shorts'], top: ['top', 'tshirt', 'longtee', 'sweatshirt', 'hoodie', 'cardigan', 'knit', 'polo', 'shirt', 'blouse', 'tank'], hat: ['hat', 'cap', 'beanie'], bag: ['bag', 'backpack'] };
const isType = (p, type) => !type || p.type === type || Boolean(WIDE[type]?.includes(p.type));

/**
 * 質問に出てくる手持ちの服。名前がそのまま書かれたもの → 色と種類が合うもの、の順に探す。
 * 同じ名前の服が何着もあるときは、ぜんぶ返す。
 */
const mentioned = (text, closet) => {
  const exact = closet.filter((p) => p.name.length >= 2 && text.includes(p.name)).sort((a, b) => b.name.length - a.name.length);
  if (exact.length) return exact.filter((p) => p.name === exact[0].name);
  const type = typeInText(text);
  const slot = type ? TYPES[type].slot : groupInText(text);
  const color = canonicalColor(text);
  if (!slot || (!color && !type)) return [];
  return closet.filter((p) => p.slot === slot && isType(p, type) && (!color || p.color === color));
};

/** 質問の言葉で、手持ちを絞りこむ。label は「UNIQLOの」「3万円以上の」のような、絞りこみの言葉。 */
const narrow = (t, { closet, items, now }) => {
  const own = new Map(items.map((i) => [i.id, i]));
  const labels = [];
  let hits = closet;
  const by = (label, test) => { labels.push(label); hits = hits.filter((p) => test(p, own.get(p.id))); };

  const words = fold(t);
  const kana = Object.keys(KANA).find((k) => t.includes(k));
  const brand = [...new Set(items.map((i) => i.brand).filter(Boolean))].sort((a, b) => b.length - a.length).find((b) => words.includes(fold(b)) || (kana && fold(b) === fold(KANA[kana])));
  if (brand || kana) by(`${brand || kana}の`, (p, i) => brand && i.brand === brand);

  const money = t.match(/([\d,]+(?:\.\d+)?)\s*(万|千)?\s*円?\s*(以上|より高|以下|より安|未満|くらい|ぐらい|前後|台)/);
  if (money) {
    const v = Number(money[1].replace(/,/g, '')) * ({ 万: 10000, 千: 1000 }[money[2]] || 1);
    const [low, high] = /以上|高/.test(money[3]) ? [v, Infinity] : /以下|安|未満/.test(money[3]) ? [0, v] : money[3] === '台' ? [v, v * 2 - 1] : [v * 0.8, v * 1.2];
    by(`${yen(v)}${money[3].replace(/高$/, '高い').replace(/安$/, '安い')}の`, (p, i) => i.price !== null && i.price >= low && i.price <= high && !(money[3] === '未満' && i.price === v));
  }
  const year = /買|購入/.test(t) && (t.match(/(20\d\d)\s*年?/)?.[1] || (/去年|昨年|今年|ことし|おととし|一昨年/.test(t) && toYear(t, now.getTime())));
  if (year) by(`${year}年に買った`, (p, i) => i.purchaseYear === year);

  const season = SEASONS.find((s) => t.includes(s));
  if (season) by(`${season}に着られる`, (p) => p.seasons.includes(season));
  const color = canonicalColor(t);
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
  return { hits, labels, word, type, slot, label: `${labels.join('')}${thing ? '' : '服'}`, count: labels.length, bought: Boolean(brand || kana || money || year) };
};

// --- 記録 -------------------------------------------------------------------
const listed = (list, tail) => list.map((i) => `・${i.name}${tail ? `（${tail(i)}）` : ''}`).join('\n');

const fromRecords = (t, ctx) => {
  const { closet, items, wears, wearLogs, notes, today } = ctx;
  const place = [['洗濯中', /洗濯(中|に出|してる|している)/], ['クリーニング中', /クリーニング(中|に出)/], ['しまってある', /しまって(ある|いる|る)/]].find(([, re]) => re.test(t))?.[0];
  if (place) {
    const list = items.filter((i) => i.place === place);
    return list.length ? say(`${place}の服は${list.length}着です。`, show(list)) : say(`${place}にしている服はありません。`);
  }
  if (/お気に入り/.test(t) && !PICKING.test(t)) {
    const list = items.filter((i) => i.favorite);
    return list.length ? say(`お気に入りの服は${list.length}着です。`, show(list)) : say('お気に入りの印を付けた服は、まだありません。服の詳細にあるハートを押すと、印を付けられます。');
  }
  if (/サイズ/.test(t)) {
    const own = narrow(t.replace(/サイズ/g, ''), ctx);
    const ids = new Set(own.hits.map((p) => p.id));
    const list = items.filter((i) => i.size && ids.has(i.id));
    return list.length ? say(`${listed(list.slice(0, 12), (i) => i.size)}`, show(list)) : say(`${own.count ? `${own.label}で、` : ''}サイズを書いてある服が見つかりませんでした。服の編集で「サイズ」を書いておくと、ここで見返せます。`);
  }
  if (!wears) return null;
  const byDay = wornByDay(wearLogs.filter((l) => l.date <= today));
  const own = new Map(items.map((i) => [i.id, i]));
  const wornOn = (date) => (byDay.get(date) || []).map((id) => own.get(id)).filter(Boolean);
  const worn = /着た|着て(い)?た|履いた|履いて(い)?た|何を?着/.test(t);

  const day = [[0, /きょう|今日/], [2, /おととい|一昨日/], [1, /きのう|昨日/]].find(([, re]) => re.test(t))?.[0];
  if (day !== undefined && /着た(?!ら|い|く)|着て(い)?た|履いた(?!ら)/.test(t)) {
    const date = shiftDays(today, -day);
    const list = wornOn(date);
    return list.length ? say(`${jpDate(date, today)}に着た服です。`, show(list)) : say(`${jpDate(date, today)}に着た服は、記録されていません。カレンダーから記録できます。`);
  }
  if (/去年|昨年|[1一]年前/.test(t) && !/買|購入/.test(t) && (worn || /今ごろ|今頃|いまごろ|服|コーデ/.test(t))) {
    const days = lastYear(byDay, today).slice(0, 3);
    return days.length ? say(`去年の今ごろは、次の服を着ていました。\n${days.map((d) => `・${jpDate(d.date, today)}`).join('\n')}`, ...days.map((d) => show(wornOn(d.date))))
      : say('去年の今ごろの記録は、まだありません。');
  }
  const event = eventChoices(notes).find((e) => t.includes(e) && notes.some((n) => n.events.includes(e)));
  if (event && (worn || /前の|この前|前回/.test(t))) {
    const last = lastTime(event, today, notes, byDay);
    if (last) return say(`前の${event}は${jpDate(last.date, today)}で、次の服を着ていました。`, show(wornOn(last.date)));
  }
  if (/いつ|最後に|何回/.test(t) && /着|履|はい|使/.test(t) && !/何回も/.test(t)) {
    const hits = mentioned(t, closet).slice(0, 5).map((p) => own.get(p.id));
    if (hits.length) {
      return say(hits.map((i) => { const w = wears.get(i.id); return w?.last ? `「${i.name}」を最後に着たのは${jpDate(w.last, today)}（${ago(w.last, today)}）です。これまでに${w.count}回着ています。` : `「${i.name}」は、着た記録がまだありません。`; }).join('\n'), show(hits));
    }
  }
  if (/着ていない|着てない|着なく|眠って|出番(が|の)(ない|少な)|しばらく/.test(t)) {
    const list = items.filter((i) => isAtHand(i) && (!i.seasons.length || i.seasons.includes(seasonNow(ctx.now)))).map((i) => [i, daysUnworn(i, wears, today)]).filter(([, n]) => n >= 30).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return list.length ? say(`いまの季節に着られるのに、しばらく着ていない服です。\n${list.map(([i, n]) => `・${i.name}（${wears.get(i.id)?.last ? `${n}日ぶり` : '記録なし'}）`).join('\n')}\n\n「${list[0][0].name}に合う服は？」と聞くと、コーデを考えます。`, show(list.map(([i]) => i)))
      : say('いまの季節の服は、どれも最近着ています。');
  }
  if (/よく着|(いちばん|一番|最も)(よく)?(着て|着る|履)|ヘビロテ|出番(が|の)多/.test(t)) {
    const list = items.filter((i) => wearCount(wears, i.id)).sort((a, b) => wearCount(wears, b.id) - wearCount(wears, a.id)).slice(0, 5);
    return list.length ? say(`よく着ている服です。\n${listed(list, (i) => `${wearCount(wears, i.id)}回`)}`, show(list)) : say('着た記録がまだありません。服の詳細の「きょう着た」か、カレンダーから記録すると答えられます。');
  }
  if (/元(が|を|は)?(取|と)れ|コスパ|[1一]回あたり/.test(t)) {
    const list = items.filter((i) => costPerWear(i, wears) !== null).sort((a, b) => costPerWear(a, wears) - costPerWear(b, wears));
    return list.length ? say(`1回あたりの値段が安い（よく元が取れている）服です。\n${listed(list.slice(0, 5), (i) => `1回あたり${yen(costPerWear(i, wears))}`)}`, show(list, 5)) : say('値段と着た記録の両方がある服が、まだありません。');
  }
  return null;
};

// --- 数・お金 ---------------------------------------------------------------
const fromNumbers = (t, ctx) => {
  const { items } = ctx;
  const f = narrow(t, ctx);
  const own = new Map(items.map((i) => [i.id, i]));
  const hits = f.hits.map((p) => own.get(p.id));
  const extreme = t.match(/(?:いちばん|一番|最も)(高|安)/)?.[1];
  if (extreme) {
    const list = hits.filter((i) => i.price !== null).sort((a, b) => (extreme === '高' ? b.price - a.price : a.price - b.price)).slice(0, 5);
    return list.length ? say(`${f.label}のうち、いちばん${extreme}いのは「${list[0].name}」（${yen(list[0].price)}）です。${list.length > 1 ? `\n${listed(list.slice(1), (i) => yen(i.price))}` : ''}`, show(list)) : say(`${f.label}に、値段の入っているものがありません。`);
  }
  if (/いくら(使|かか|分)|総額|合計|全部でいくら/.test(t)) {
    const priced = hits.filter((i) => i.price !== null);
    return say(priced.length ? `${f.label}の金額は、合わせて${yen(priced.reduce((n, i) => n + i.price, 0))}です（${priced.length}${unit(f.slot)}分）。${hits.length > priced.length ? `値段の入っていない${hits.length - priced.length}${unit(f.slot)}は、数えていません。` : ''}` : `${f.label}に、値段の入っているものがありません。`);
  }
  if (/似た|似て|かぶ[っりる]|合う|合わせ/.test(t)) return null;
  // 「懇談会に着る服ある？」は、数ではなく服選びの質問。
  const picks = PICKING.test(t) && !COUNTING.test(t) && !f.bought;
  const asks = COUNTING.test(t) || (f.count && HAVING.test(t)) || f.bought || (f.word && !picks) || (f.count && !PICKING.test(t) && !AGAIN.test(t) && /は[?？]?$/.test(t)) || (f.count && /に着られる/.test(t) && !/コーデ/.test(t));
  if (!asks || picks) return null;
  if (!f.hits.length) return say(`${f.word ? `「${f.word}」` : f.label}は、登録されていません。`);
  return say(`${f.label}は${f.hits.length}${unit(f.slot)}あります。`, show(f.hits));
};

const gaps = (closet, now) => {
  const n = (slot) => closet.filter((p) => p.slot === slot).length;
  const out = [];
  if (!n('bottoms') && !n('dress')) out.push('ボトムスの登録がありません。1着あると、組み合わせを作れるようになります。');
  else if (n('tops') > n('bottoms') * 4) out.push(`トップス${n('tops')}着に対して、ボトムスは${n('bottoms')}着です。ボトムスを1着足すと、いちばん組み合わせが増えます。`);
  if (!n('tops') && !n('dress')) out.push('トップスの登録がありません。');
  for (const [slot, colors] of [['tops', ['ホワイト', 'グレー']], ['bottoms', ['ブラック', 'ネイビー', 'ベージュ']]]) {
    if (n(slot) && !closet.some((p) => p.slot === slot && colors.includes(p.color))) out.push(`${colors.join('・')}の${SLOTS[slot].name}がありません。どの服にも合わせやすい色です。`);
  }
  if (seasonNow(now) === '冬' && !closet.some((p) => p.slot === 'outer' && p.seasons.includes('冬'))) out.push('冬に着られるアウターがありません。');
  if (!n('shoes')) out.push('靴の登録がありません。登録すると、足元まで含めて提案できます。');
  return out;
};

const twins = (closet) => {
  const same = new Map();
  for (const p of closet) if (p.type && p.color) { const k = `${p.color}の${TYPES[p.type].name}`; same.set(k, [...(same.get(k) || []), p]); }
  return [...same].filter(([, g]) => g.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, 4);
};

/** 整理と買い足し。 */
const fromTidying = (t, { closet, items, wears, today, now }) => {
  if (/多すぎ|減ら|手放|捨て|断捨離|整理/.test(t)) {
    const list = wears ? items.map((i) => ({ i, days: daysUnworn(i, wears, today), n: wearCount(wears, i.id) })).filter((x) => x.days >= 180).sort((a, b) => a.n - b.n || b.days - a.days).slice(0, 8) : [];
    if (list.length) return say(`半年以上着ていない服です。この中から、もう着ないものを選ぶと困りにくいです。\n${listed(list.map((x) => x.i), (i) => { const w = wears.get(i.id); return w?.last ? `${ago(w.last, today)}・${w.count}回` : '記録なし'; })}`, show(list.map((x) => x.i)));
    const same = twins(closet);
    return same.length ? say(`半年以上着ていない服はありませんでした。種類と色が同じ服の中から、着る回数の少ないほうを考えるのがおすすめです。\n${same.map(([k, g]) => `・${k}：${g.length}着`).join('\n')}`, ...same.map(([, g]) => show(g)))
      : say('半年以上着ていない服も、種類と色が同じ服も見つかりませんでした。いまの服は、どれも出番があるようです。');
  }
  if (/似た|似て|かぶ[っりる]て|ダブ|重複/.test(t)) {
    const same = twins(closet);
    return same.length ? say(`種類と色が同じ服がありました。\n${same.map(([k, g]) => `・${k}：${g.length}着`).join('\n')}\n\n手放すなら、この中で最近着ていないものから考えると困りにくいです。`, ...same.map(([, g]) => show(g)))
      : say('種類と色がどちらも同じ服は、見つかりませんでした。');
  }
  if (/足りな|買い足|買うなら|何を買|必要な服|ほしい|欲しい/.test(t)) {
    const list = gaps(closet, now);
    return say(list.length ? `手持ちの服を見ると、次のことに気づきました。\n${list.slice(0, 3).map((s) => `・${s}`).join('\n')}` : '基本の服はそろっています。買い足す前に、いまの服の組み合わせを試してみましょう。「おすすめのコーデは？」と聞いてください。');
  }
  return null;
};

// --- 合わせる服 -------------------------------------------------------------
/** その場所の服のうち、相手（1 着か、コーデ 1 組）によく合うもの。 */
const partnersFor = (others, slot, type, closet, req) => closet
  .filter((p) => p.slot === slot && !others.some((o) => o.id === p.id) && isType(p, type) && ![p.color, p.type, p.slot].some((k) => k && req.avoid.includes(k)))
  .map((p) => ({ p, s: others.reduce((n, o) => n + colorFit(p.color, o.color) - Math.abs(p.formal - o.formal) * 0.3, 0) / others.length + (p.seasons.includes(req.season) ? 0.3 : 0) + (req.want.includes(p.color) ? 0.3 : 0)
    + (NEUTRALS.includes(p.color) ? 0.15 : 0) - (p.pattern === 'solid' ? 0 : 0.2) }))
  .sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.p);

const NTH = { 1: 0, 一: 0, ひと: 0, 2: 1, 二: 1, ふた: 1, 3: 2, 三: 2, みっ: 2 };
/** 「じゃあ靴は？」「2つ目に合うバッグは？」のように、前に出したコーデの続きを聞く質問。 */
const fromLast = (t, { closet, history, req }) => {
  const slot = slotInText(req.plain);
  const nth = t.match(/(ひと|ふた|みっ|[1-3一二三])(?:つ|番|個)目/)?.[1];
  const loose = /合わせれば|合わせる|合わせよ/.test(t) && !mentioned(req.plain, closet).length && !/に(?:は|も)?[^、]{0,4}合わせ/.test(t);
  if (!slot || !(nth || /^(じゃあ|じゃ|では|それなら|あと)/.test(t) || /最初の|最後の|さっきの|それに|この(コーデ|組み合わせ)/.test(t) || loose)) return null;
  const last = [...history].reverse().find((m) => m.groups?.some((g) => g.kind === 'outfit'))?.groups.filter((g) => g.kind === 'outfit');
  if (!last) return loose ? say(`どの服に合わせる${SLOTS[slot].name}かを教えてください。たとえば「ネイビーのパンツに合う${SLOTS[slot].name}は？」のように聞くと答えられます。`) : null;
  const at = Math.min(last.length - 1, nth ? NTH[nth] : /最後の/.test(t) ? last.length - 1 : 0);
  const parts = last[at].itemIds.map((id) => closet.find((p) => p.id === id)).filter(Boolean);
  const list = partnersFor(parts.filter((p) => p.slot !== slot), slot, null, closet, req);
  const lead = last.length > 1 ? `${at + 1}つ目のコーデ` : 'そのコーデ';
  return list.length ? say(`${lead}には、次の${SLOTS[slot].name}が合います。`, show(list)) : say(`${SLOTS[slot].name}は、登録されていません。`);
};

/** 「グレーのジャケットに合うパンツは？」。相手の服と、ほしい場所の両方が分かる質問。 */
const fromPair = (t, { closet, req, offer }) => {
  const m = req.plain.match(/^(.+?)(?:に|と)(?:は|も)?\s*(?:よく)?(?:似合|合う|合わせ|合い)(.*)$/);
  if (!m || !slotInText(m[1])) return null;
  const word = m[2].match(NAMED)?.[0];
  if (word && !closet.some((p) => p.name.includes(word))) return say(`「${word}」は、登録されていません。`);
  const [slot, type] = [slotInText(m[2]), typeInText(m[2])];
  if (!slot) return null;
  const [mine] = mentioned(m[1], closet);
  const base = mine || profile({ id: '__wish', name: m[1].replace(/^(この|その|あの)/, ''), category: '' });
  if (base.slot === slot) return null;
  const list = partnersFor([base], slot, type, closet, req);
  const name = type ? TYPES[type].name : SLOTS[slot].name;
  if (!list.length) return say(`${q(base)}に合わせる${name}が、登録されていません。`);
  return say(`${mine ? '' : `${q(base)}は登録されていませんが、`}${q(base)}に合わせるなら、次の${name}がよさそうです。`, show(list), ...(mine ? offer({ base: mine, count: 1 }) : []));
};

// --- 答え -------------------------------------------------------------------
/** 写真つきの相談。 */
const aboutPhoto = (look, { closet, offer }) => {
  const m = toMetadata([look], [], []);
  const wish = { ...profile({ id: '__photo', name: m.name, category: '' }, look), name: m.name };
  const [idea] = closet.length ? offer({ base: wish, count: 1 }) : [];
  return say(`写真は「${m.name}」に見えます。${m.coordinate}${idea ? '\n\n手持ちの服なら、次の服と合わせるのがおすすめです。' : ''}`, idea && { kind: 'items', itemIds: idea.itemIds.filter((id) => id !== wish.id) });
};

/**
 * 相談に答える。返り値は { text, groups, unsure }。
 *   groups … [{ kind: 'outfit', itemIds, reason } | { kind: 'items', itemIds }]
 *   unsure … 答えられなかったか。画面は、聞き方の例を出す
 * items は手放していない服、all は手放した服も入れたもの（suggest に渡す）。
 * history は前のやりとり [{ role: 'user' | 'model', text, groups }]。
 */
export const answer = ({ text, history = [], items, all = items, coords = [], wears = null, wearLogs = [], notes = [], today = ymd(), look = null, now = new Date() }) => {
  const t = String(text).normalize('NFKC').trim();
  const closet = items.map((i) => profile(i));
  const req = readRequest(t, now);
  let note = '';
  const offer = (more) => { const list = suggest({ request: t, items: all, coords, wears, today, now, count: 2, ...more }); note = list.note; return list.map(({ itemIds, reason }) => ({ kind: 'outfit', itemIds, reason })); };
  const ctx = { closet, items, wears, wearLogs, notes, today, now, history, req, offer };
  if (look) return aboutPhoto(look, ctx);

  if (t.length < 20 && /^(どうも|本当に)?\s*(ありがと|サンキュ|助かっ|了解|わかり?まし|わかった|なるほど|OK|オッケー)/i.test(t)) return say('どういたしまして。着た日は、服の詳細の「きょう着た」を押しておくと、次からのおすすめがよくなります。');
  // 「図工で汚れる日のコーデは？」は、しみ抜きではなく服選びの質問。
  const picking = PICKING.test(t);
  if (!picking) {
    const stain = STAINED.test(t) && STAINS.find(([re]) => re.test(t));
    const trouble = stain || TROUBLES.find(([re]) => re.test(t));
    if (trouble) return say(trouble[1]);
  }
  const record = fromRecords(t, ctx);
  if (record) return record;
  if (!picking && /洗|手入れ|干し|クリーニング/.test(t)) {
    const [target] = mentioned(t, closet);
    const kind = typeInText(t) || target?.type;
    return kind || target ? say(`${target && t.includes(target.name) ? q(target) : TYPES[kind]?.name || SLOTS[target.slot].name}は、${careFor(kind || 'tshirt', TYPES[kind]?.material)}`)
      : say('どの服の手入れかを教えてください。たとえば「ニットの洗い方は？」のように聞くと答えられます。');
  }
  if (!closet.length) return say('まだ服が登録されていません。服を登録すると、手持ちの服でコーデを提案できます。');

  const known = fromLast(t, ctx) || fromNumbers(t, ctx) || fromTidying(t, ctx);
  if (known) return known;

  const color = canonicalColor(req.plain);
  if (color && !slotInText(req.plain) && /合う|合わせ|相性/.test(t)) {
    const list = matchingColors(color).slice(0, 4);
    const own = closet.filter((p) => list.includes(p.color) && ['tops', 'bottoms', 'outer', 'shoes'].includes(p.slot));
    return say(`${color}には、${list.join('・')}が合わせやすいです。${own.length ? '手持ちでは、次の服が使えます。' : ''}`, show(own, 8));
  }
  const pair = fromPair(t, ctx);
  if (pair) return pair;

  const lost = { ...say('ごめんなさい、その質問にはうまく答えられません。手持ちの服・着た記録・コーデ・服の手入れのことなら答えられます。たとえば、次のように聞いてください。'), unsure: true };
  const again = AGAIN.test(t);
  const weather = req.temp !== null || req.cold || req.hot || req.rain;
  if (ELSE.test(t) && !weather && !req.occasion && !/服|コーデ|着|履|合う|合わせ/.test(t)) return lost;
  // 「帽子をかぶりたい」「ワンピースを使ったコーデ」のように、使いたい服があるとき。
  const [named] = mentioned(req.plain, closet);
  const slot = groupInText(req.plain) || TYPES[typeInText(req.plain)]?.slot;
  const base = named || (picking && ['hat', 'bag', 'acc', 'shoes', 'dress'].includes(slot) ? partnersFor(closet.filter((p) => p.slot === 'outer' || p.slot === 'bottoms').slice(0, 6), slot, null, closet, req)[0] : null) || null;
  if (picking || again || weather || req.occasion || req.avoid.length || base || (req.want.length && /(?:使い|持ち)たい/.test(t)) || /服|明日|あした|今日|きょう|週末|出かけ|旅行/.test(t)) {
    // 「ほかには？」だけでは何の話か分からないので、もとの質問までさかのぼって、合わせて読む。
    const before = again ? [...history].reverse().find((m) => m.role === 'user' && !AGAIN.test(m.text || ''))?.text || '' : '';
    const seen = again ? history.flatMap((m) => m.groups || []).filter((g) => g.kind === 'outfit').map((g) => g.itemIds) : [];
    const from = base || (again ? mentioned(readRequest(before, now).plain, closet)[0] : null) || null;
    const list = offer({ request: `${before} ${t}`, base: from, seen });
    if (list.length) {
      const all = readRequest(`${before} ${t}`, now);
      // 手持ちに無いものまで「使う」と書くと、頼みが通ったように読める。無いことを、そのまま伝える。
      const has = (w) => closet.some((p) => p.color === w || p.slot === w || isType(p, w));
      const none = all.want.filter((w) => !has(w)).map((w) => (w === 'hat' ? SLOTS.hat : TYPES[w] || SLOTS[w])?.name || `${w}の服`);
      const as = readAs({ ...all, want: from ? [] : all.want.filter(has) });   // 使う服は、すぐあとの文に名前で出る
      const lead = `${as.length ? `【${as.join('・')}】で考えました。` : ''}${again ? 'ほかの組み合わせです。' : from ? `${q(from)}に合わせるなら、こちらはどうでしょう。`
        : /何回も|同じ.*ばかり/.test(t) ? 'この1週間に着た服は後まわしにして、しばらく着ていない服を先に選びました。' : 'こんなコーデはどうでしょう。'}`;
      return say([lead, none.length && `${none.join('・')}は、手持ちに見つかりませんでした。`, note].filter(Boolean).join('\n'), ...list);
    }
    return say(again ? 'これまでに出したもの以外の組み合わせは、見つかりませんでした。季節や場面を変えて聞いてみてください。' : '組み合わせを作るには、トップスとボトムスのように、2着以上の登録が必要です。');
  }
  return lost;
};
