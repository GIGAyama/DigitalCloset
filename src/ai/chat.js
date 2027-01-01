/**
 * 相談の答えを作る。
 *
 * ⚠️ 文章を自由に作る AI ではない。質問の言葉を読み（ask.js）、手持ちの服と記録から、分かったことだけを答える。
 *    分からない質問に、それらしい答えを作らない（聞き方の例を出す）。読みとれなかった言葉があれば、そのことも伝える。
 *
 * 上から順に当てはめ、はじめに当たったものが答えになる：
 *   あいさつ → しみ・手入れ → 天気 → 記録 → 服のこと → 前のコーデの続き → 数・お金 → 整理・買い足し → 色 → 合わせる服 → コーデ
 */
import { TYPES, SLOTS, careFor, groupInText, isType, slotInText, typeInText } from './catalog.js';
import { costPerWear, daysUnworn, isAtHand, seasonNow, wearCount, yen } from '../lib/items.js';
import { ago, daysBetween, jpDate, ymd } from '../lib/date.js';
import { eventChoices, lastTime, lastYear, wornByDay } from '../lib/days.js';
import { toMetadata } from './advice.js';
import { helpWith, isCare } from './care.js';
import { NEUTRALS, colorInText } from './color.js';
import { colorFit, degree, matchingColors, mergeRequest, profile, readAs, readRequest, suggest } from './style.js';
import { AGAIN, BEYOND, COUNTING, ELSE, HAVING, MONEY, NAMED, amountIn, dayIn, hasLeftover, isFollow, isPast, isPicking, isSky, lengthIn, mentioned, narrow, nthIn, outfitAsks, spanIn, threadOf, wearDay } from './ask.js';

const q = (p) => `「${p.name}」`;
/** 答えの形。groups は、文といっしょに写真で見せる服の並び。 */
const say = (text, ...groups) => ({ text, groups: groups.filter((g) => g?.itemIds.length) });
const show = (list, max = Infinity) => ({ kind: 'items', itemIds: list.slice(0, max).map((x) => x.id) });
const unit = (slot) => (slot === 'shoes' ? '足' : '着');
const listed = (list, tail) => list.map((i) => `・${i.name}${tail ? `（${tail(i)}）` : ''}`).join('\n');
/** 条件に合う服が 1 着も無いときの答え。 */
const lacking = (f) => say(`${f.word ? `「${f.word}」` : f.label}は、登録されていません。`);

/** 相談のはじめに見せる例。押すと、そのまま聞ける。 */
export const EXAMPLES = ['きょうのコーデは？', '寒い日の仕事用コーデは？', '最近着ていない服は？', 'よく着る服は？', '足りない服は？', '似た服はある？', 'ニットの洗い方は？'];
export const GREETING = 'こんにちは！手持ちの服と着た記録から、コーデや服のことに答えます。\n下の例を押すか、「最高気温10度の仕事の日のコーデは？」「グレーのニットを前に着たのはいつ？」「3万円以上の服は？」のように書いてください。';

// このアプリの使い方。くわしいことは MANUAL.md にある。
const HOWTO = [
  [/(?:登録|追加|入れ)(?:の)?(?:し方|しかた|方法|やり方|仕方|かた)|どうやって(?:登録|追加)/, 'クローゼットの画面の「＋」を押し、服の写真を選ぶと登録できます。写真を何枚もいっしょに選ぶと、まとめて登録できます。店の商品ページの画面写真を選ぶと、名前・ブランド・値段・素材も読みとります。'],
  [/(?:記録|着た日)(?:の)?(?:し方|しかた|方法|やり方|仕方|つけ方|付け方)|どうやって記録/, '服の詳細の「きょう着た」を押すか、「カレンダー」で日付を選んで「服を選ぶ」から記録できます。'],
  [/バックアップ|機種変|端末を(?:かえ|変え|替え)|引き?継ぎ|(?:書き出|読みこ|読み込)[^、。]{0,4}(?:方|かた|方法)/, '「設定」の「書き出す」で、服の写真と記録を 1 つのファイルに保存できます。新しい端末では、同じ所の「書き出したファイルを読みこむ」で、そのファイルを選びます。'],
  [/(?:無料|有料|お金がかか|料金|課金)|(?:写真|データ|情報)[^。]{0,8}(?:送ら|送信|外に|外へ|漏れ|もれ)/, '写真も質問も、この端末の中だけで調べています。外へは送らないので、何回使っても無料です。天気予報の都市を選んだときだけ、その都市の位置を、予報を取るために送ります。'],
];

// 「これ買っていい？」。手持ちの服とくらべて答える画面が、別にある。
const TO_BUY = /(?:これ|それ|この|その|写真の)[^。]{0,8}買(?:う|っ[てた]|い(?!物|足))|買って(?:も)?(?:いい|よい|大丈夫)|買うべき(?!服|もの|は)|買うか/;
const BUYING = '買うかどうかは、上の「買うか迷う」で服の写真か商品ページの画面写真を選ぶと、手持ちの服とくらべて答えます。';

// --- 記録 -------------------------------------------------------------------
const PLACES = [['洗濯中', /洗濯(中|に出|してる|している)/], ['クリーニング中', /クリーニング(中|に出し(て|た服))/], ['しまってある', /しまって(ある|いる|る)/]];
const UNWORN = /(?:着|履い|はい|使っ|かぶっ)て(?:い)?な[いく]|着なく|眠って|出番(?:が|の)(?:ない|少な)|しばらく(?:着|履|使|出番)|着たことが?な/;
const NEVER = /(?:一度|1度|いちど|1回|一回|まだ)も?、?(?:着|履い|はい|使っ|かぶっ)て(?:い)?な|着たことが?な/;
const NO_LOGS = '着た記録がまだありません。服の詳細の「きょう着た」か、カレンダーから記録すると答えられます。';

const fromRecords = (t, ctx) => {
  const { closet, items, all, wears, wearLogs, notes, today, picking } = ctx;
  const span = spanIn(t, today);
  const place = PLACES.find(([, re]) => re.test(t));
  if (place) {
    const f = narrow(t.replace(place[1], ''), ctx);
    const list = f.items.filter((i) => i.place === place[0]);
    const name = `${place[0]}${place[0] === 'しまってある' ? '' : 'の'}${f.label}`;
    return list.length ? say(`${name}は${list.length}${unit(f.slot)}です。`, show(list)) : say(`${name}は、ありません。`);
  }
  if (/(?:手放した|捨てた|処分した|売った|ゆずった|譲った)(?!い|ほう|方|ら)/.test(t)) {
    const gone = all.filter((i) => i.disposedAt && (!span || span.has(ymd(new Date(i.disposedAt))))).sort((a, b) => b.disposedAt - a.disposedAt);
    const f = narrow((span?.rest ?? t).replace(/売った|捨てた/g, ''), { ...ctx, items: gone, closet: gone.map((i) => profile(i)) });
    return say(f.items.length ? `${span ? `${span.name}` : ''}手放した${f.label}は${f.items.length}${unit(f.slot)}です。` : `${span ? `${span.name}` : ''}手放した${f.label}は、ありません。`, show(f.items));
  }
  if (/お気に入り/.test(t) && !picking) {
    const f = narrow(t, ctx);
    const list = f.items.filter((i) => i.favorite);
    return list.length ? say(`お気に入りの${f.label}は${list.length}${unit(f.slot)}です。`, show(list)) : say(`お気に入りの印を付けた${f.label}は、まだありません。服の詳細にあるハートを押すと、印を付けられます。`);
  }
  if (!wears) return null;
  const byDay = wornByDay(wearLogs.filter((l) => l.date <= today));
  const own = new Map(items.map((i) => [i.id, i]));
  const wornOn = (date) => (byDay.get(date) || []).map((id) => own.get(id)).filter(Boolean);
  // 「きのう着たシャツに合うパンツは？」「先週着た服以外で」は、記録ではなく服選びの質問。
  const past = isPast(t) && !/合う|合わせ|以外|のぞ[いく]|除[いく]|同じ/.test(t);
  const day = past ? dayIn(t, today) : '';
  if (day) {
    const list = wornOn(day);
    return list.length ? say(`${jpDate(day, today)}に着た服です。`, show(list)) : say(`${jpDate(day, today)}に着た服は、記録されていません。カレンダーから記録できます。`);
  }
  const often = /よく(?:着|履|はく|はい|使|かぶ)|(?:いちばん|一番|最も)(?:よく)?(?:着て(?!(?:い)?な)|着た|着る|履[いく](?!て(?:い)?な))|ヘビロテ|出番(?:が|の)多/.test(t);
  if (/去年|昨年|[1一]年前/.test(t) && !/買|購入/.test(t) && !MONEY.test(t) && !often && !COUNTING.test(t) && span?.year && (past || /今ごろ|今頃|いまごろ|この時期|服|コーデ/.test(t)) && !UNWORN.test(t)) {
    const days = lastYear(byDay, today).slice(0, 3);
    return days.length ? say(`去年の今ごろは、次の服を着ていました。\n${days.map((d) => `・${jpDate(d.date, today)}`).join('\n')}`, ...days.map((d) => show(wornOn(d.date))))
      : say('去年の今ごろの記録は、まだありません。');
  }
  const event = eventChoices(notes).find((e) => t.includes(e) && notes.some((n) => n.events.includes(e)));
  if (event && (past || /前の|この前|前回/.test(t))) {
    const last = lastTime(event, today, notes, byDay);
    if (last) return say(`前の${event}は${jpDate(last.date, today)}で、次の服を着ていました。`, show(wornOn(last.date)));
  }
  const asked = !event && past && !span && eventChoices(notes).find((e) => t.includes(e));
  if (asked) return say(`「${asked}」と書いて服を記録した日が、まだありません。カレンダーで行事を付けておくと、次から答えられます。`);
  if (/いつ|最後に|何回|どれくらい着/.test(t) && /着|履|はい|使/.test(t) && !/何回も|買/.test(t)) {
    const hits = mentioned(t, closet).slice(0, 5).map((p) => own.get(p.id));
    if (hits.length) {
      return say(hits.map((i) => { const w = wears.get(i.id); return w?.last ? `「${i.name}」を最後に着たのは${jpDate(w.last, today)}（${ago(w.last, today)}）です。これまでに${w.count}回着ています。` : `「${i.name}」は、着た記録がまだありません。`; }).join('\n'), show(hits));
    }
  }
  if (UNWORN.test(t)) return unworn(t, ctx);
  if (/元(が|を|は)?(取|と)れ|コスパ|[1一]回あたり/.test(t)) {
    const f = narrow(t, ctx);
    const list = f.items.filter((i) => costPerWear(i, wears) !== null).sort((a, b) => costPerWear(a, wears) - costPerWear(b, wears));
    return list.length ? say(`1回あたりの値段が安い（よく元が取れている）${f.label}です。\n${listed(list.slice(0, 5), (i) => `1回あたり${yen(costPerWear(i, wears))}`)}`, show(list, 5)) : say(`値段と着た記録の両方がある${f.label}が、まだありません。`);
  }
  // 「夏によく着る服」は、夏に着た回数ではなく、夏の服の中でよく着るもの。
  const when = span && (past || !/[春夏秋冬]$/.test(span.name)) ? span : null;
  const times = (i) => (when ? (wears.get(i.id)?.dates || []).filter(when.has).length : wearCount(wears, i.id));
  const most = (f) => f.items.filter(times).sort((a, b) => times(b) - times(a));
  const at = when && `${when.name}${/[月春夏秋冬]$/.test(when.name) && !/[今先]月/.test(when.name) ? 'に' : ''}`;
  if (/色|ブランド/.test(t) && (often || /似合う|多い|少ない/.test(t))) return tallied(t, ctx, times, at);
  if (often) {
    const f = narrow(when ? when.rest : t, ctx);
    if (!f.hits.length) return lacking(f);
    const list = most(f).slice(0, 5);
    if (list.length) return say(`${at ? `${at}よく着た` : 'よく着ている'}${f.label}です。\n${listed(list, (i) => `${times(i)}回`)}`, show(list));
    return say(f.count || when ? `${at || ''}着た${f.label}は、記録されていません。` : NO_LOGS);
  }
  if (past && span) {
    const f = narrow(span.rest, ctx);
    if (!f.hits.length) return lacking(f);
    const list = most(f);
    const days = [...byDay.keys()].filter((d) => span.has(d) && wornOn(d).length).sort();
    if (!list.length) return say(`${at}着た${f.label}は、記録されていません。カレンダーから記録できます。`);
    if (span.week && !f.count && !COUNTING.test(t)) return say(`${span.name}は、次の服を着ていました。\n${days.map((d) => `・${jpDate(d, today)}`).join('\n')}`, ...days.map((d) => show(wornOn(d))));
    return say(`${at}着た${f.label}は${list.length}${unit(f.slot)}です（${days.length}日分の記録）。${list.length > 6 ? 'よく着た6着を出します。' : ''}\n${listed(list.slice(0, 6), (i) => `${times(i)}回`)}`, show(list, 6));
  }
  // 日にちも服も読みとれない「前に着た…」に、新しいコーデで答えない。
  if (past && !/コーデ|おすすめ|考えて|選んで/.test(t)) return say(byDay.size ? '着た記録は、日にちか服の名前で調べられます。「12月25日に着た服は？」「先週着た服は？」「グレーのニットを前に着たのはいつ？」のように聞いてください。' : NO_LOGS);
  return null;
};

/** 「最近着ていない服は？」「半年着ていない靴は？」「1度も着ていない服を使いたい」 */
const unworn = (t, ctx) => {
  const { wears, today, now, offer } = ctx;
  const f = narrow(t, ctx);
  if (!f.hits.length) return lacking(f);
  const never = NEVER.test(t);
  const least = lengthIn(t) || 30;
  // 「半年」より長い話では、いまの季節の服かどうかは問わない。
  const inSeason = (i) => never || least >= 180 || !i.seasons.length || i.seasons.includes(seasonNow(now));
  const away = (i) => { const last = wears.get(i.id)?.last; return last ? daysBetween(last, today) : daysUnworn(i, wears, today); };
  const all = f.items.filter((i) => isAtHand(i) && inSeason(i) && (never ? !wearCount(wears, i.id) : away(i) >= least)).sort((a, b) => away(b) - away(a));
  const asked = never ? '1度も着た記録がない' : lengthIn(t) ? `${t.match(/半年|\d+\s*(?:年|[かカヶヵケ]月|週間|日)|[一二三](?:年|[かカヶヵケ]月|週間)/)?.[0] || `${least}日`}以上着ていない` : 'いまの季節に着られるのに、しばらく着ていない';
  if (!all.length) return say(`${asked}${f.label}は、ありません。`);
  const tail = (i) => (wears.get(i.id)?.last ? `${away(i)}日ぶり` : '記録なし');
  // 「着ていない服でコーデを考えて」。いちばん長く着ていない服を、主役にする。
  if (/コーデ|組み合わせ|着(?:たい|よう)|使(?:って|いたい)|考えて|提案/.test(t)) {
    for (const i of all.slice(0, 5)) {
      const list = offer({ base: profile(i), count: 2 });
      if (list.length) return say(`${q(i)}（${tail(i)}）を使ったコーデはどうでしょう。`, ...list);
    }
  }
  const list = all.slice(0, 6);
  return say(`${asked}${f.label}です。${all.length > 6 ? `${all.length}${unit(f.slot)}のうち、長いものから6${unit(f.slot)}を出します。` : ''}\n${listed(list, tail)}\n\n「${list[0].name}に合う服は？」と聞くと、コーデを考えます。`, show(list));
};

/** 「よく着る色は？」「どのブランドが多い？」。色とブランドを、着た回数か、持っている数で数える。 */
const tallied = (t, { items }, times, at) => {
  const [key, name] = /ブランド/.test(t) ? ['brand', 'ブランド'] : ['color', '色'];
  const worn = /よく|似合う|着/.test(t);
  const count = new Map();
  for (const i of items) if (i[key]) count.set(i[key], (count.get(i[key]) || 0) + (worn ? times(i) : 1));
  const list = [...count].filter(([, n]) => n).sort((a, b) => (/少ない/.test(t) ? a[1] - b[1] : b[1] - a[1])).slice(0, 5);
  if (!list.length) return say(worn ? NO_LOGS : `${name}の書いてある服が、まだありません。`);
  return say(`${/似合う/.test(t) ? '似合うかどうかまでは分かりませんが、よく着ている色なら分かります。' : ''}${worn ? `${at || 'これまで'}${at ? '' : 'に'}よく着た${name}` : `${/少ない/.test(t) ? '少ない' : '多い'}${name}`}は、${list.map(([k, n]) => `${k}（${n}${worn ? '回' : '着'}）`).join('、')}です。`);
};

// --- 服のこと ---------------------------------------------------------------
// [ことば, 名前, 書いてあること]。書いてないときは空にする
const FACTS = [
  [/サイズ/, 'サイズ', (i) => i.size],
  [/いくら(?!使|つか|かか|分|くらい使)|値段(?:は|を教)/, '値段', (i, wears) => i.price !== null && `${yen(i.price)}${wears && costPerWear(i, wears) !== null ? `・1回あたり${yen(costPerWear(i, wears))}` : ''}`],
  [/いつ(?:ごろ|頃)?(?:に)?(?:、)?買|買ったのは?いつ|何年に買|購入年/, '購入年', (i) => i.purchaseYear && `${i.purchaseYear}年`],
  [/素材|組成|何でできて/, '素材', (i) => i.material],
  [/ブランドは|どこの(?:服|ブランド)|どこで買/, 'ブランド', (i) => i.brand],
  [/メモは|のメモ/, 'メモ', (i) => i.memo],
  [/どこに(?:ある|しま|置)|置き場所/, '置き場所', (i) => i.place || '印なし'],
];
/** 「グレーのニットはいくら？」「ニットのサイズは？」。服に書いてあることを、そのまま答える。 */
const fromFacts = (t, ctx) => {
  const fact = FACTS.find(([re]) => re.test(t));
  if (!fact || /総額|合計|全部で|以上|以下|未満|いちばん|一番|最も/.test(t)) return null;
  const [re, name, read] = fact;
  const f = narrow(t.replace(re, ' ').replace(/ブランド|買った/g, ' '), ctx);
  if (!f.count && name !== 'サイズ') return null;
  if (!f.hits.length) return lacking(f);
  const list = f.items.filter((i) => read(i, ctx.wears));
  if (list.length) return say(`${f.count ? `${f.label}の` : ''}${name}です。\n${listed(list.slice(0, 12), (i) => read(i, ctx.wears))}`, show(list, 12));
  return say(`${f.count ? `${f.label}で、` : ''}${name}を書いてある服が見つかりませんでした。服の編集で「${name}」を書いておくと、ここで見返せます。`);
};

// --- 数・お金 ---------------------------------------------------------------
const fromNumbers = (t, ctx) => {
  const span = spanIn(t, ctx.today);
  // 買った日は、年までしか残していない。月や週で聞かれたら、そのことを伝えて、その年の分を答える。
  const short = span && !span.year && !/[春夏秋冬]$/.test(span.name) && (MONEY.test(t) || /買|購入/.test(t));
  const lead = short ? `買った日は、年までしか記録していないので、${span.name}の分だけは分かりません。` : '';
  const f = narrow(short ? `${span.rest} ${ctx.today.slice(0, 4)}年に買った` : t, ctx);
  const hits = f.items;
  const extreme = t.match(/(?:いちばん|一番|最も)(高|安|古|新し)/)?.[1];
  if (extreme) {
    const byPrice = '高安'.includes(extreme);
    const of = (i) => (byPrice ? i.price : Number(i.purchaseYear) || null);
    const list = hits.filter((i) => of(i) !== null).sort((a, b) => (('高新し'.includes(extreme) ? -1 : 1) * (of(a) - of(b))) || b.createdAt - a.createdAt).slice(0, 5);
    const tail = (i) => (byPrice ? yen(i.price) : `${i.purchaseYear}年`);
    return list.length ? say(`${f.count ? `${f.label}のうち、` : ''}いちばん${extreme}い${f.count ? 'の' : '服'}は「${list[0].name}」（${tail(list[0])}）です。${list.length > 1 ? `\n${listed(list.slice(1), tail)}` : ''}`, show(list)) : say(`${f.label}に、${byPrice ? '値段' : '購入年'}の入っているものがありません。`);
  }
  if (/最近(?:買|購入|登録)|新しく(?:買|登録)/.test(t)) {
    const list = [...hits].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
    return list.length ? say(`最近登録した${f.label}です。`, show(list)) : lacking(f);
  }
  if (MONEY.test(t)) {
    const priced = hits.filter((i) => i.price !== null);
    return say(lead + (priced.length ? `${f.label}の金額は、合わせて${yen(priced.reduce((n, i) => n + i.price, 0))}です（${priced.length}${unit(f.slot)}分）。${hits.length > priced.length ? `値段の入っていない${hits.length - priced.length}${unit(f.slot)}は、数えていません。` : ''}` : `${f.label}に、値段の入っているものがありません。`));
  }
  if (/似た|似て|かぶ[っりる]|合う|合わせ|買うべき|買えば|買ったら/.test(t)) return null;
  // 「懇談会に着る服ある？」は、数ではなく服選びの質問。
  const picks = ctx.picking && !COUNTING.test(t) && !f.bought;
  const asks = COUNTING.test(t) || (f.count && HAVING.test(t)) || f.bought || (f.word && !picks) || (f.count && !ctx.picking && !AGAIN.test(t) && /は[?？]?$/.test(t)) || (f.count && /に着られる/.test(t) && !/コーデ/.test(t));
  if (!asks || picks) return null;
  if (!hits.length) return f.word || !lead ? lacking(f) : say(`${lead}${f.label}は、登録されていません。`);
  return say(`${lead}${f.label}は${hits.length}${unit(f.slot)}あります。`, show(hits));
};

// --- 整理と買い足し ---------------------------------------------------------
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
/** ある服（wish）に、種類か色が同じ手持ち。両方が同じものを先に。 */
const alikeTo = (wish, closet) => {
  const near = (p) => (p.type && p.type === wish.type ? 2 : 0) + (p.color && p.color === wish.color ? 1 : 0);
  return closet.filter((p) => p.id !== wish.id && p.slot === wish.slot && near(p)).sort((a, b) => near(b) - near(a)).slice(0, 6);
};

const fromTidying = (t, ctx) => {
  const { closet, wears, today, now } = ctx;
  const f = narrow(t, ctx);
  if (/多すぎ|減ら|手放|捨て|処分|断捨離|整理/.test(t)) {
    if (!f.hits.length) return lacking(f);
    const list = wears ? f.items.map((i) => ({ i, days: daysUnworn(i, wears, today), n: wearCount(wears, i.id) })).filter((x) => x.days >= 180).sort((a, b) => a.n - b.n || b.days - a.days).slice(0, 8) : [];
    if (list.length) return say(`半年以上着ていない${f.label}です。この中から、もう着ないものを選ぶと困りにくいです。\n${listed(list.map((x) => x.i), (i) => { const w = wears.get(i.id); return w?.last ? `${ago(w.last, today)}・${w.count}回` : '記録なし'; })}`, show(list.map((x) => x.i)));
    const same = twins(f.hits);
    return same.length ? say(`半年以上着ていない${f.label}はありませんでした。種類と色が同じ服の中から、着る回数の少ないほうを考えるのがおすすめです。\n${same.map(([k, g]) => `・${k}：${g.length}着`).join('\n')}`, ...same.map(([, g]) => show(g)))
      : say(`半年以上着ていない${f.label}も、種類と色が同じ服も見つかりませんでした。いまの服は、どれも出番があるようです。`);
  }
  if (/似た|似て|かぶ(?:って|り(?:は|が))|ダブ|重複/.test(t) && !/帽子|キャップ|ハット/.test(t)) {
    // 「グレーのニットに似た服は？」
    const [mine] = /[にと](?:よく)?似/.test(t) ? mentioned(t, closet) : [];
    if (mine) { const list = alikeTo(mine, closet); return list.length ? say(`${q(mine)}に、種類や色が似ている服です。`, show(list)) : say(`${q(mine)}に似ている服は、手持ちに見つかりませんでした。`); }
    const same = twins(f.hits);
    return same.length ? say(`種類と色が同じ服がありました。\n${same.map(([k, g]) => `・${k}：${g.length}着`).join('\n')}\n\n手放すなら、この中で最近着ていないものから考えると困りにくいです。`, ...same.map(([, g]) => show(g)))
      : say('種類と色がどちらも同じ服は、見つかりませんでした。');
  }
  if (/足りな|買い足|買うなら|買うべき|何を買|必要な服|ほしい|欲しい/.test(t)) {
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

/** 「じゃあ靴は？」「2つ目に合うバッグは？」のように、前に出したコーデの続きを聞く質問。 */
const fromLast = (t, { closet, history, req }) => {
  const slot = slotInText(req.plain);
  const nth = nthIn(t);
  const loose = /合わせれば|合わせる|合わせよ/.test(t) && !mentioned(req.plain, closet).length && !/に(?:は|も)?[^、]{0,4}合わせ/.test(t);
  if (!slot || !(nth !== null || /^(じゃあ|じゃ|では|それなら|あと)/.test(t) || /最初の|最後の|さっきの|それに|この(コーデ|組み合わせ)/.test(t) || loose)) return null;
  const last = [...history].reverse().find((m) => m.groups?.some((g) => g.kind === 'outfit'))?.groups.filter((g) => g.kind === 'outfit');
  if (!last) return loose ? say(`どの服に合わせる${SLOTS[slot].name}かを教えてください。たとえば「ネイビーのパンツに合う${SLOTS[slot].name}は？」のように聞くと答えられます。`) : null;
  const at = Math.min(last.length - 1, nth ?? (/最後の/.test(t) ? last.length - 1 : 0));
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
  return say(`${q(base)}${mine ? 'に' : 'は登録されていませんが、'}合わせるなら、次の${name}がよさそうです。`, show(list), ...(mine ? offer({ base: mine, count: 1 }) : []));
};

// --- 答え -------------------------------------------------------------------
/** 写真つきの相談。文に書いてある質問に、先に答える。 */
const aboutPhoto = (look, t, { closet, offer, req }) => {
  const m = toMetadata([look], [], []);
  const wish = { ...profile({ id: '__photo', name: m.name, category: '' }, look), name: m.name };
  const lead = Math.max(...Object.values(look.types)) >= 0.7 ? `写真は「${m.name}」に見えます。` : `写真は「${m.name}」に近く見えますが、種類ははっきり分かりませんでした。`;
  const help = helpWith(t);
  if (help) return say(help);
  if (TO_BUY.test(t)) return say(`${lead}${BUYING}`);
  if (/(?:同じ|似た|近い)色/.test(t)) {
    const list = closet.filter((p) => p.color === wish.color);
    return list.length ? say(`${lead}手持ちの${wish.color}の服は${list.length}着です。`, show(list)) : say(`${lead}${wish.color}の服は、手持ちに見つかりませんでした。`);
  }
  if (/似(?:た|て|る)|同じ|持って(?:い)?(?:る|ます|た)/.test(t)) {
    const list = alikeTo(wish, closet);
    return list.length ? say(`${lead}手持ちの中で、種類や色が似ているのは、次の服です。`, show(list)) : say(`${lead}似ている服は、手持ちに見つかりませんでした。`);
  }
  if (isCare(t) || /アイロン|しまい方|保管/.test(t)) return say(`${lead}${m.advice}`);
  if (/(?:春|夏|秋|冬|いつ|何月|季節|今|いま)[^。]{0,8}(?:着られ|着れ|向き)|季節は|どの季節/.test(t)) return say(`${lead}${TYPES[wish.type].name}は、${wish.seasons.join('・')}に着やすい服です。`);
  const slot = slotInText(req.plain);
  // 「グレーのニットに合う？」。合わせたい相手が書いてあるときは、その服との相性を答える。
  const [mate] = /合う[?？]?$|合い(?:そう|ます)|似合う/.test(t) ? mentioned(req.plain, closet) : [];
  if (mate && mate.slot !== wish.slot) {
    const near = Math.abs(mate.formal - wish.formal) < 1.3;
    return say(`${lead}${q(mate)}とは、${colorFit(mate.color, wish.color) < 0.9 ? '色の組み合わせがむずかしめです。白・黒・グレーの服をあいだに入れると、落ち着いて見えます。' : near ? '色も雰囲気も合わせやすいです。' : '色は合いますが、きちんとした服とくだけた服の組み合わせになります。'}`, show([mate]));
  }
  if (slot && slot !== wish.slot) {
    const list = partnersFor([wish], slot, typeInText(req.plain), closet, req);
    if (list.length) return say(`${lead}合わせるなら、次の${SLOTS[slot].name}がよさそうです。`, show(list));
  }
  const { note, list: [idea] } = closet.length ? offer({ base: wish, count: 1, noted: true }) : { list: [] };
  return say(`${lead}${m.coordinate}${idea ? `\n\n手持ちの服なら、次の服と合わせるのがおすすめです。${note ? `\n${note}` : ''}` : ''}`, idea && { kind: 'items', itemIds: idea.itemIds.filter((id) => id !== wish.id) });
};

/** 避けてほしいと書いてある、前に着た服。{ name, ids }。書いてなければ null。 */
const wornBefore = (t, { today, wearLogs, closet }) => {
  if (!/(?:着た|履いた|同じ)/.test(t) || !/以外|のぞ[いく]|除[いく]|いや|嫌|避け|じゃな|やめ|使わ/.test(t)) return null;
  const day = dayIn(t, today);
  const span = day ? null : spanIn(t, today);
  if (!day && !span) return null;
  const mine = new Map(closet.map((p) => [p.id, p.slot]));
  const ids = new Set(wearLogs.filter((l) => (day ? l.date === day : span.has(l.date)) && ['tops', 'bottoms', 'dress'].includes(mine.get(l.itemId))).map((l) => l.itemId));
  return ids.size ? { ids, name: day ? `${jpDate(day, today)}に` : `${span.name}` } : null;
};

// --- 天気予報 ---------------------------------------------------------------
const tidy = (text) => String(text).normalize('NFKC').trim();
/** 天気予報の要る質問なら、その日付。要らなければ空文字。「ほかには？」のような続きの質問は、もとの質問までさかのぼる。 */
export const dayToWear = ({ text, history = [], today = ymd(), now = new Date() }) => {
  const t = tidy(text);
  const thread = AGAIN.test(t) || isFollow(t, now) ? threadOf(history, now).reverse() : [];
  return [t, ...thread].map((x) => wearDay(x, today)).find(Boolean) || (isSky(t) ? today : '');
};
const forecastText = ({ date, name, day }, today) => `${ago(date, today)}の${name}は「${day.text}」、最高${degree(day.max)}・最低${degree(day.min)}の予報です。`;
/** 「きょうの天気は？」「傘は要る？」。予報があるときだけ答える。 */
const fromSky = (t, { sky, today }) => {
  if (!isSky(t)) return null;
  if (!sky) return { ...say('その日の天気予報は、見られませんでした。「コーデ」の画面で都市を選んでおくと、きょうから7日分の天気に答えます。'), unsure: true };
  const { rain, snow, max, maybe, chance, drop } = sky.day;
  return { ...say([forecastText(sky, today), snow && max > 0 ? '傘を持って、すべりにくい靴で出かけてください。' : snow ? '雪に備えて、足元はすべりにくい靴が安心です。' : rain ? '傘を持って出かけてください。' : maybe && drop === '雪' ? '雪が降るかもしれません。足元に気をつけてください。' : maybe ? '折りたたみ傘があると安心です。' : '傘は、いらなさそうです。', chance !== null && `降水確率は、いちばん高い時間で${chance}%です。`].filter(Boolean).join('\n')), forecast: true };
};

/** コーデを考える。前の話の続きなら、もとの質問に重ねて読む。 */
const fromStyling = (t, ctx, { again, follow }) => {
  const { closet, items, history, now, today, req, picking, offer } = ctx;
  // 「帽子をかぶりたい」「ワンピースを使ったコーデ」のように、使いたい服があるとき。
  const [named] = mentioned(req.plain, closet);
  const slot = groupInText(req.plain) || TYPES[typeInText(req.plain)]?.slot;
  const some = closet.filter((p) => p.slot === 'outer' || p.slot === 'bottoms').slice(0, 6);
  const base = named || (picking && ['hat', 'bag', 'acc', 'shoes', 'dress'].includes(slot) ? partnersFor(some, slot, typeInText(req.plain), closet, req)[0] || partnersFor(some, slot, null, closet, req)[0] : null) || null;
  const weather = req.temp !== null || req.cold || req.hot || req.rain;
  const more = again && outfitAsks(history).length > 0;
  if (!(picking || more || weather || req.occasion || req.avoid.length || base || (req.want.length && /(?:使い|持ち)たい/.test(t)) || /服|明日|あした|今日|きょう|週末|出かけ|旅行/.test(t))) return null;

  const before = again || follow ? threadOf(history, now).map((x) => readRequest(x, now)) : [];
  const all = [...before, req].reduce(mergeRequest);
  const seen = again ? history.flatMap((m) => m.groups || []).filter((g) => g.kind === 'outfit').map((g) => g.itemIds) : [];
  const from = base || before.reverse().map((r) => mentioned(r.plain, closet)[0]).find(Boolean) || null;
  // 「きのう着た服以外で」「先週と同じ服はいや」。その日に着た服のうち、上と下は使わない。
  const worn = wornBefore(t, ctx);
  // 暑さや寒さが書いてあれば、予報は使わない（「寒い日なら？」は、きょうのことではない）。
  const sky = all.temp !== null || all.cold || all.hot || all.freezing || all.named ? null : ctx.sky;
  const { note, list } = offer({ request: all, weather: sky?.day, base: from, seen, count: amountIn(t) || 2, noted: true, ...(worn && { items: ctx.all.filter((i) => !worn.ids.has(i.id)) }) });
  if (!list.length) {
    return say(seen.length ? 'これまでに出したもの以外の組み合わせは、見つかりませんでした。季節や場面を変えて聞いてみてください。'
      : items.filter(isAtHand).length > 1 ? '条件に合う組み合わせを、作れませんでした。季節や色の条件を減らして、もう一度聞いてください。' : '組み合わせを作るには、トップスとボトムスのように、2着以上の登録が必要です。');
  }
  // 手持ちに無いものまで「使う」と書くと、頼みが通ったように読める。無いことを、そのまま伝える。
  const has = (w) => closet.some((p) => p.color === w || p.slot === w || isType(p, w));
  // 「白いスニーカー」が無いときは、白い服とスニーカーがどちらもあっても、無いことを伝える。
  const lost = req.things.filter((x) => has(x.type) && !closet.some((p) => p.color === x.color && isType(p, x.type)));
  const none = [...lost.map((x) => `${x.color}の${TYPES[x.type].name}`), ...all.want.filter((w) => !has(w) && !lost.some((x) => x.color === w)).map((w) => (w === 'hat' ? SLOTS.hat : TYPES[w] || SLOTS[w])?.name || `${w}の服`)];
  const as = readAs({ ...all, want: from ? [] : all.want.filter(has) });   // 使う服は、すぐあとの文に名前で出る
  const lead = `${as.length ? `【${as.join('・')}】で考えました。` : ''}${worn ? `${worn.name}着た上下の服を使わない組み合わせです。` : seen.length ? 'ほかの組み合わせです。' : from ? `${q(from)}に合わせるなら、こちらはどうでしょう。`
    : /何回も|同じ.*ばかり|いつもと/.test(t) ? 'この1週間に着た服は後まわしにして、しばらく着ていない服を先に選びました。' : list.length > 2 ? `${list.length}組を考えました。` : 'こんなコーデはどうでしょう。'}`;
  const vague = !as.length && !from && !worn && !seen.length && !none.length && !/何回も|同じ|いつもと/.test(t) && hasLeftover(t) && (sky ? '場面は読みとれなかったので、天気に合わせて選びました。「仕事の日」のように書くと、それにも合わせます。'
    : '場面や天気は読みとれなかったので、いまの季節に合わせて選びました。「仕事の日」「寒い日」「雨の日」のように書くと、それに合わせます。');
  return { ...say([none.length && `${none.join('・')}は、手持ちに見つかりませんでした。`, sky && forecastText(sky, today), lead, note, vague].filter(Boolean).join('\n'), ...list), ...(sky && { forecast: true }) };
};

/**
 * 相談に答える。返り値は { text, groups, unsure, forecast }。
 *   groups … [{ kind: 'outfit', itemIds, reason } | { kind: 'items', itemIds }]
 *   unsure … 答えられなかったか。画面は、聞き方の例を出す
 *   forecast … 天気予報を使ったか。画面は、予報の出どころを添える
 * items は手放していない服、all は手放した服も入れたもの（suggest に渡す）。
 * history は前のやりとり [{ role: 'user' | 'model', text, groups }]。
 * sky は、dayToWear() の日の天気予報 { date, name 都市, day }。無ければ null で、いまの季節に合わせる。
 */
export const answer = ({ text, history = [], items, all = items, coords = [], wears = null, wearLogs = [], notes = [], today = ymd(), look = null, sky = null, now = new Date() }) => {
  // 「1年以上着ていない」の中の「上着」を、服の種類と読まない。
  const t = tidy(text).replace(/以上(?=着)/g, '以上 ');
  const closet = items.map((i) => profile(i));
  const req = readRequest(t, now);
  const picking = isPicking(t);
  /** 手持ちからコーデを選ぶ。noted を付けると、どの案にも当てはまる注意（note）もいっしょに返す。 */
  const offer = ({ noted = false, ...more }) => {
    const list = suggest({ request: req, items: all, coords, wears, today, now, count: 2, ...more });
    const outfits = list.map(({ itemIds, reason }) => ({ kind: 'outfit', itemIds, reason }));
    return noted ? { note: list.note, list: outfits } : outfits;
  };
  const ctx = { closet, items, all, wears, wearLogs, notes, today, now, history, req, picking, offer, sky };
  if (look) return aboutPhoto(look, t, ctx);

  if (t.length < 20 && /^(どうも|本当に)?\s*(ありがと|サンキュ|助かっ|了解|わかり?まし|わかった|なるほど|OK|オッケー)/i.test(t)) return say('どういたしまして。着た日は、服の詳細の「きょう着た」を押しておくと、次からのおすすめがよくなります。');
  if (/^(こんにちは|こんばんは|おはよう|はじめまして|やあ|ヘルプ|使い方|(あなたは)?何が(でき|聞け))/.test(t) && t.length < 20) return { ...say(GREETING), unsure: true };
  const how = HOWTO.find(([re]) => re.test(t));
  if (how) return say(how[1]);
  if (TO_BUY.test(t) && !/何を買|最近/.test(t)) return say(BUYING);
  // 「図工で汚れる日のコーデは？」は、しみ抜きではなく服選びの質問。
  const help = !picking && helpWith(t);
  if (help) return say(help);
  const weatherOnly = fromSky(t, ctx);
  if (weatherOnly) return weatherOnly;
  const again = AGAIN.test(t);
  const follow = !again && isFollow(t, now) && outfitAsks(history).length > 0;
  const record = !follow && fromRecords(t, ctx);
  if (record) return record;
  if (!picking && isCare(t)) {
    const [target] = mentioned(t, closet);
    const kind = typeInText(t) || target?.type;
    return kind || target ? say(`${target && t.includes(target.name) ? q(target) : TYPES[kind]?.name || SLOTS[target.slot].name}は、${careFor(kind || 'tshirt', TYPES[kind]?.material)}`)
      : say('どの服の手入れかを教えてください。たとえば「ニットの洗い方は？」のように聞くと答えられます。');
  }
  if (!closet.length) return say('まだ服が登録されていません。服を登録すると、手持ちの服でコーデを提案できます。');

  const known = !follow && (fromFacts(t, ctx) || fromLast(t, ctx) || fromNumbers(t, ctx) || fromTidying(t, ctx));
  if (known) return known;

  const color = colorInText(req.plain);
  if (color && !slotInText(req.plain) && /合う|合わせ|相性/.test(t)) {
    const list = matchingColors(color).slice(0, 4);
    const own = closet.filter((p) => list.includes(p.color) && ['tops', 'bottoms', 'outer', 'shoes'].includes(p.slot));
    return say(`${color}には、${list.join('・')}が合わせやすいです。${own.length ? '手持ちでは、次の服が使えます。' : ''}`, show(own, 8));
  }
  const pair = fromPair(t, ctx);
  if (pair) return pair;
  if (/^(?:この|その|あの|これ|それ)(?:服|アイテム|写真)?に/.test(t) && /合う|合わせ/.test(t)) return say('どの服のことかが、分かりませんでした。「ネイビーのカーディガンに合う服は？」のように名前を書くか、写真を付けて聞いてください。');

  const lost = { ...say('ごめんなさい、その質問にはうまく答えられません。手持ちの服・着た記録・コーデ・服の手入れのことなら答えられます。たとえば、次のように聞いてください。'), unsure: true };
  const weather = req.temp !== null || req.cold || req.hot || req.rain;
  if (BEYOND.test(t)) return lost;
  if (ELSE.test(t) && !weather && !req.occasion && !/服|コーデ|着|履|合う|合わせ/.test(t)) return lost;
  return fromStyling(t, ctx, { again, follow }) || lost;
};
