/**
 * 相談・買わないストッパー・逆引きコーデの答えを作る。
 *
 * ⚠️ ここは文章を自由に作る AI ではない。写真を見た結果と手持ちの服から、
 *    分かったことだけを文にする。分からない質問には、分からないと答える。
 */
import { TYPES, SLOTS, PATTERNS, SEASONS, careFor, pickUserCategory, slotInText, typeInText } from './catalog.js';
import { canonicalColor, pickUserColor } from './color.js';
import { buildOutfits, colorFit, explain, likedPairs, matchingColors, profile, readRequest, seasonOf } from './style.js';

const q = (p) => `「${p.name}」`;
const names = (list, max = 4) => list.slice(0, max).map(q).join('、') + (list.length > max ? `など${list.length}着` : '');
const top = (scores) => Object.entries(scores).sort((a, b) => b[1] - a[1])[0];

const MATERIAL_SURE = { denim: ['デニム', 0.85], lace: ['レース', 0.85] };

/** 組成の文から、手入れのしかたを決める素材を選ぶ。 */
const careKind = (text = '') => [['ニット', /ウール|カシミヤ|モヘヤ|アルパカ|アンゴラ/], ['レザー', /革/], ['ナイロン・ポリエステル', /^(?:[^:]*: )?(?:ナイロン|ポリエステル)/]].find(([, re]) => re.test(text))?.[0];

/** 見た結果を、登録する服の情報にする。分からないものは入れない（書いてあったものを消さないため）。 */
export const toMetadata = (looks, categories, colors, page = {}) => {
  // 2 枚目からはタグなどの接写のことが多いので、1 枚目を重く見る。
  const sum = {};
  looks.forEach((l, n) => { for (const [k, v] of Object.entries(l.types)) sum[k] = (sum[k] || 0) + v * (n ? 0.5 : 2); });
  // 商品名に種類が書いてあれば、見た目の判断より確かなので先に使う。
  const type = typeInText(page.name) || top(sum)[0];
  const t = TYPES[type];
  const first = looks[0];
  const [pattern, sure] = top(first.patterns);
  const color = page.color || first.colors[0].name;
  const label = pickUserColor(color, colors);
  const mat = top(first.materials);
  // 商品ページに組成が写っていないときは、見た目の推測を「組成」として入れない。
  const guess = !page.isPage;
  const kind = t.material || (MATERIAL_SURE[mat[0]] && mat[1] > MATERIAL_SURE[mat[0]][1] ? MATERIAL_SURE[mat[0]][0] : '');
  const partner = { tops: 'ボトムス', bottoms: 'トップス', dress: 'アウターや靴', outer: 'トップスやボトムス' }[t.slot] || '服';
  return {
    name: page.name || `${label === 'その他' ? color : label}の${sure > 0.6 ? PATTERNS[pattern] : ''}${t.name}`,
    category: pickUserCategory(type, categories),
    color: label,
    seasons: t.seasons,
    ...((page.material || (guess && kind)) && { material: page.material || kind }),
    ...(page.brand && { brand: page.brand }),
    ...(page.price && { price: page.price }),
    coordinate: `${matchingColors(color).slice(0, 3).join('・')}の${partner}と合わせやすい色です。`,
    advice: careFor(type, careKind(page.material) || kind),
  };
};

// --- 買わないストッパー -----------------------------------------------------
export const judgePurchase = (look, note, items, looks, similarity) => {
  const guess = toMetadata([look], [], []);
  const wish = { ...profile({ id: '__wish', name: guess.name, seasons: guess.seasons, category: '' }, look), name: guess.name };
  const closet = items.map((i) => profile(i, looks.get(i.id)));
  const same = closet.filter((p) => p.slot === wish.slot);
  const alike = same.map((p) => ({ p, near: (p.type === wish.type) + (p.color === wish.color) + (p.vec && similarity(p.vec, wish.vec) > 0.8 ? 1 : 0) }))
    .filter((x) => x.near >= 2).sort((a, b) => b.near - a.near).map((x) => x.p);
  const kin = same.filter((p) => p.type && p.type === wish.type);
  const req = readRequest(note);
  const season = wish.seasons.includes(req.season) ? req.season : wish.seasons[0];
  const partners = closet.filter((p) => p.slot !== wish.slot && ['tops', 'bottoms', 'dress', 'outer', 'shoes'].includes(p.slot)
    && !(wish.slot === 'dress' && ['tops', 'bottoms'].includes(p.slot))
    && !(p.slot === 'dress' && ['tops', 'bottoms'].includes(wish.slot))
    && colorFit(p.color, wish.color) >= 0.9 && Math.abs(p.formal - wish.formal) < 1.3 && p.seasons.some((s) => wish.seasons.includes(s)));
  const outfit = buildOutfits(closet, { base: wish, req: { ...req, season }, count: 1 })[0];

  const good = [];
  if (partners.length) good.push(`色と雰囲気が合う手持ちが${partners.length}着あります（${names(partners, 3)}）。`);
  if (outfit) good.push(`たとえば${outfit.parts.filter((p) => p !== wish).map(q).join('、')}と合わせられます。`);
  if (!same.length) good.push(`${SLOTS[wish.slot].name}はまだ登録がないので、着回しの幅が広がります。`);

  const bad = [];
  if (alike.length) bad.push(`${names(alike, 3)}と、種類や色がよく似ています。`);
  if (kin.length >= 3) bad.push(`${TYPES[wish.type].name}は、もう${kin.length}着あります。`);
  if (partners.length < 3) bad.push(`合わせやすい手持ちが${partners.length ? `${partners.length}着しか` : 'まだ'}ありません。`);
  if (!wish.seasons.includes(seasonOf())) bad.push(`${wish.seasons.join('・')}向きの服なので、すぐには着られません。`);
  if (wish.pattern !== 'solid' && wish.pattern !== 'print') bad.push(`${PATTERNS[wish.pattern]}は合わせる相手を選びます。`);

  const stopIt = alike.length > 0 || kin.length >= 3 || partners.length < 3;
  const verdict = stopIt
    ? `見送るべきです。${alike.length ? `まず${q(alike[0])}を着て、足りないと感じてから考えましょう。` : kin.length >= 3 ? '同じ種類の服が足りています。' : '買っても出番が少なくなりそうです。'}`
    : '買ってもよさそうです。買う前に、1週間おいてもほしいかを確かめると失敗しにくいです。';
  return [
    `写真は「${guess.name}」に見えます。`,
    `【買うメリット】\n${good.join('') || '手持ちの服からは、はっきりしたメリットが見つかりませんでした。'}`,
    `【買わないほうがいい理由】\n${bad.join('') || '大きな心配は見つかりませんでした。'}`,
    `【結論】\n${verdict}`,
  ].join('\n\n');
};

// --- 逆引きコーデ -----------------------------------------------------------
const bestOf = (look, slots) => {
  const list = Object.entries(look.types).filter(([k]) => slots.includes(TYPES[k].slot)).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((n, [, v]) => n + v, 0);
  const [pattern, sure] = top(look.patterns);
  return { type: list[0][0], slot: TYPES[list[0][0]].slot, sure: total, color: look.colors[0].name, pattern: sure > 0.6 ? pattern : 'solid', vec: look.vec };
};

/** 写真の [全体, 上半分, 下半分] を見た結果から、いちばん近い手持ちを選ぶ。 */
export const recreate = ([whole, upper, lower], note, items, looks, similarity) => {
  const closet = items.map((i) => profile(i, looks.get(i.id)));
  const req = readRequest(note);
  const near = (p, want) => {
    const color = p.color === want.color ? 1 : colorFit(p.color, want.color) > 0.9 && NEAR_TONE.some((g) => g.includes(p.color) && g.includes(want.color)) ? 0.6 : 0;
    return (p.type === want.type ? 1 : Math.max(0, 0.5 - Math.abs(p.formal - TYPES[want.type].formal) * 0.3))
      + color * 1.2 + (p.pattern === want.pattern ? 0.3 : 0) + (p.vec ? similarity(p.vec, want.vec) : 0.4)
      + (req.avoid.includes(p.color) || req.avoid.includes(p.type) ? -5 : 0);
  };
  const choose = (slot, want) => closet.filter((p) => p.slot === slot).map((p) => ({ p, s: near(p, want) })).sort((a, b) => b.s - a.s)[0]?.p;

  const one = bestOf(whole, ['dress']);
  const up = bestOf(upper, ['tops', 'outer']);
  const low = bestOf(lower, ['bottoms']);
  const isDress = one.sure > 0.6 && closet.some((p) => p.slot === 'dress');
  const wants = isDress ? [one] : [up, low];
  const chosen = wants.map((w) => choose(w.slot, w));
  // 上に見えたのが羽織りものなら、その下に着るものも足す。
  if (!isDress && up.slot === 'outer') {
    const inner = closet.filter((p) => p.slot === 'tops')
      .map((p) => ({ p, s: colorFit(p.color, up.color) + colorFit(p.color, low.color) - Math.abs(p.formal - TYPES[up.type].formal) * 0.3 }))
      .sort((a, b) => b.s - a.s)[0]?.p;
    chosen.splice(1, 0, chosen[0] ? inner : choose('tops', { ...up, slot: 'tops' }));
  }
  const parts = [...new Set(chosen.filter(Boolean))];
  const shoes = closet.filter((p) => p.slot === 'shoes' && p.seasons.includes(req.season))
    .map((p) => ({ p, s: parts.reduce((n, x) => n + colorFit(p.color, x.color) - Math.abs(p.formal - x.formal) * 0.3, 0) })).sort((a, b) => b.s - a.s)[0]?.p;
  if (shoes && parts.length) parts.push(shoes);

  const say = (w) => `${w.color}の${PATTERNS[w.pattern]}${TYPES[w.type].name}`;
  const exact = wants.map((w, i) => [w, chosen.find((p) => p?.slot === w.slot), i]).filter(([w, p]) => p && p.color === w.color);
  const missing = wants.filter((w) => !chosen.some((p) => p?.slot === w.slot));
  return {
    itemIds: parts.map((p) => p.id),
    reason: `写真は${wants.map(say).join('と')}のコーデに見えます。${exact.length
      ? `${exact.map(([, p]) => q(p)).join('と')}で色を合わせました。`
      : '同じ色の服が無かったので、形や雰囲気の近いものを選びました。'}${missing.length
      ? `${missing.map((w) => SLOTS[w.slot].name).join('と')}は手持ちに見つかりませんでした。` : ''}`,
  };
};
const NEAR_TONE = [['ブラック', 'ネイビー', 'グレー'], ['ホワイト', 'ベージュ', 'グレー'], ['ブルー', 'ネイビー', '水色'], ['ブラウン', 'ベージュ', 'カーキ'], ['レッド', 'ワインレッド', 'ピンク']];

// --- 相談 -------------------------------------------------------------------
const TROUBLES = [
  [/シミ|染み|汚れ|よごれ|(^|[のにがはを、])しみ/, '水でぬらした布で、外側から内側へ軽くたたいてください。こするとしみが広がります。油の汚れは、少量の台所用洗剤をなじませてからすすぐと落ちやすいです。色落ちしないか、目立たない所で先に試してください。'],
  [/毛玉/, '毛玉取り器か小さなはさみで、生地を引っぱらずに表面だけを切ってください。洗うときに裏返してネットに入れると、できにくくなります。'],
  [/しわ|シワ/, '洗ったあと、すぐに形を整えて干すのがいちばん効きます。残ったしわは、洗濯表示に合った温度のアイロンか、蒸気を当ててのばしてください。'],
  [/縮|ちぢ/, 'ニットや綿は、熱い湯と乾燥機で縮みやすいです。水かぬるま湯で洗い、平らに置いて干してください。'],
  [/におい|臭/, '着たあとすぐにしまわず、風通しのよい所で一晩干してください。残るときは、酸素系の漂白剤を洗濯表示の範囲で使うと落ちやすいです。'],
  [/色落ち|色移り/, '濃い色の服は、はじめの数回はほかの服と分けて洗ってください。ぬれたまま置いておくと色が移りやすいので、すぐ干しましょう。'],
  [/保管|収納|衣替え|防虫|しまい方|をしま/, 'しまう前に必ず洗って、よく乾かしてください。防虫剤は服の上に置き、ニットはたたみ、コートはハンガーにかけるのが基本です。'],
];

const HELP = '次のようなことに答えられます。\n・「寒い日の仕事用コーデは？」\n・「ネイビーのパンツに合う服は？」\n・「黒い服は何着ある？」\n・「足りない服は？」\n・「似た服はある？」\n・「ニットの洗い方は？」';

/** 質問に出てくる手持ちの服。名前がそのまま書かれたもの → 色と種類が合うもの、の順に探す。 */
const mentioned = (text, closet) => {
  const exact = closet.filter((p) => p.name.length >= 2 && text.includes(p.name)).sort((a, b) => b.name.length - a.name.length)[0];
  if (exact) return exact;
  const type = typeInText(text);
  const slot = type ? TYPES[type].slot : slotInText(text);
  const color = canonicalColor(text);
  if (!slot || (!color && !type)) return null;
  const hits = closet.filter((p) => p.slot === slot && (!type || type === 'pants' || type === 'top' || p.type === type) && (!color || p.color === color));
  return hits[0] || null;
};

const offerOutfits = (closet, { base, text, coords, said, count }) => {
  const req = readRequest(text);
  const liked = likedPairs(coords);
  // 「ほかには？」のとき、前に出したコーデをもう一度出さない。
  const skip = (parts) => said.some((t) => t.includes(' ＋ ') && parts.filter((p) => ['tops', 'bottoms', 'dress'].includes(p.slot)).every((p) => t.includes(q(p))));
  const list = buildOutfits(closet, { base, req, liked, count, skip });
  if (!list.length) return null;
  return list.map((o, i) => `${list.length > 1 ? `【案${i + 1}】` : ''}${o.parts.map(q).join(' ＋ ')}\n${explain(o.parts, req, liked)}`).join('\n\n');
};

const gaps = (closet) => {
  const n = (slot) => closet.filter((p) => p.slot === slot).length;
  const out = [];
  if (!n('bottoms') && !n('dress')) out.push('ボトムスの登録がありません。1着あると、組み合わせを作れるようになります。');
  else if (n('tops') > n('bottoms') * 4) out.push(`トップス${n('tops')}着に対して、ボトムスは${n('bottoms')}着です。ボトムスを1着足すと、いちばん組み合わせが増えます。`);
  if (!n('tops') && !n('dress')) out.push('トップスの登録がありません。');
  for (const [slot, colors] of [['tops', ['ホワイト', 'グレー']], ['bottoms', ['ブラック', 'ネイビー', 'ベージュ']]]) {
    if (n(slot) && !closet.some((p) => p.slot === slot && colors.includes(p.color))) out.push(`${colors.join('・')}の${SLOTS[slot].name}がありません。どの服にも合わせやすい色です。`);
  }
  const s = seasonOf();
  if (s === '冬' && !closet.some((p) => p.slot === 'outer' && p.seasons.includes('冬'))) out.push('冬に着られるアウターがありません。');
  if (!n('shoes')) out.push('靴の登録がありません。登録すると、足元まで含めて提案できます。');
  return out;
};

export const answer = (text, history, items, coords, look = null) => {
  const t = String(text);
  const closet = items.map((i) => profile(i));
  const type = typeInText(t);
  const color = canonicalColor(t);

  if (look) {
    const m = toMetadata([look], [], []);
    const wish = { ...profile({ id: '__photo', name: m.name, category: '' }, look), name: m.name };
    const ideas = closet.length ? buildOutfits(closet, { base: wish, req: readRequest(t), liked: likedPairs(coords), count: 1 })[0] : null;
    return `写真は「${m.name}」に見えます。${m.coordinate}${ideas
      ? `\n\n手持ちの服なら、${ideas.parts.filter((p) => p !== wish).map(q).join(' ＋ ')}と合わせるのがおすすめです。` : ''}\n\n買うか迷っているなら「買わないストッパー」、写真のコーデをまねしたいなら「逆引きコーデ」に切りかえて送ってください。`;
  }

  const trouble = TROUBLES.find(([re]) => re.test(t));
  if (trouble) return trouble[1];
  if (/洗|手入れ|アイロン|干し|クリーニング/.test(t)) {
    const target = mentioned(t, closet);
    const k = type || target?.type;
    return k || target
      ? `${target && t.includes(target.name) ? q(target) : TYPES[k]?.name || SLOTS[target.slot].name}は、${careFor(k || 'tshirt', TYPES[k]?.material)}`
      : 'どの服の手入れかを教えてください。たとえば「ニットの洗い方は？」のように聞くと答えられます。';
  }
  if (!closet.length) return 'まだ服が登録されていません。右上の「＋」から服を登録すると、手持ちの服でコーデを提案できます。';

  if (/何着|何枚|いくつ|どれくらい|数え|ある[?？]|あるかな|一覧|見せて/.test(t) && !/似た|似て|かぶ|合う/.test(t)) {
    const slot = type ? TYPES[type].slot : slotInText(t);
    const season = SEASONS.find((s) => t.includes(s));
    const generic = type === 'top' || type === 'pants';
    const hits = closet.filter((p) => (!slot || p.slot === slot) && (!type || generic || p.type === type) && (!color || p.color === color) && (!season || p.seasons.includes(season)));
    const label = [season && `${season}に着られる`, color && `${color}の`, type && !generic ? TYPES[type].name : slot ? SLOTS[slot].name : '服'].filter(Boolean).join('');
    return hits.length ? `${label}は${hits.length}着あります。\n${hits.slice(0, 12).map((p) => `・${p.name}`).join('\n')}${hits.length > 12 ? `\nほか${hits.length - 12}着` : ''}` : `${label}は、登録されていません。`;
  }
  if (/似た|似て|かぶ|ダブ|重複|手放|捨て|断捨離|減ら|整理/.test(t)) {
    const groups = Object.values(Object.groupBy ? Object.groupBy(closet.filter((p) => p.type && p.color), (p) => `${p.color}の${TYPES[p.type].name}`)
      : closet.filter((p) => p.type && p.color).reduce((m, p) => { const k = `${p.color}の${TYPES[p.type].name}`; (m[k] ||= []).push(p); return m; }, {})).filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
    return groups.length
      ? `種類と色が同じ服がありました。\n${groups.slice(0, 4).map((g) => `・${g[0].color}の${TYPES[g[0].type].name}：${names(g)}`).join('\n')}\n\n手放すなら、この中で最近着ていないものから考えると困りにくいです。着た回数は「ダッシュボード」で確かめられます。`
      : '種類と色がどちらも同じ服は見つかりませんでした。手放す服を選ぶなら、「ダッシュボード」で着た回数の少ないものから考えるのがおすすめです。';
  }
  if (/足りな|買い足|買うなら|何を買|必要な服|ほしい|欲しい/.test(t)) {
    const g = gaps(closet);
    return g.length ? `手持ちの服を見ると、次のことに気づきました。\n${g.slice(0, 3).map((s) => `・${s}`).join('\n')}` : '基本の服はそろっています。買い足す前に、いまの服の組み合わせを試してみましょう。「おすすめのコーデは？」と聞いてください。';
  }

  const base = mentioned(t, closet);
  if (color && !type && !slotInText(t) && /合う|合わせ|相性/.test(t)) {
    const list = matchingColors(color);
    const own = closet.filter((p) => list.slice(0, 4).includes(p.color) && ['tops', 'bottoms', 'outer', 'shoes'].includes(p.slot));
    return `${color}には、${list.slice(0, 4).join('・')}が合わせやすいです。${own.length ? `手持ちでは${names(own)}が使えます。` : ''}`;
  }
  const again = /ほか|他に|別の|違う|もう一|もっと/.test(t);
  if (base || again || /コーデ|着|服|組み合わせ|合う|合わせ|おすすめ|提案|デート|仕事|通勤|休日|出かけ|明日|今日|寒|暑|雨|式|参観|旅行|選んで/.test(t)) {
    // 「ほかには？」だけでは何の話か分からないので、前の質問も合わせて読む。
    const before = again ? history.filter((m) => m.role === 'user').slice(-1)[0]?.text || '' : '';
    const said = again ? history.filter((m) => m.role !== 'user').flatMap((m) => String(m.text || '').split('\n')) : [];
    const full = `${before} ${t}`;
    const offer = offerOutfits(closet, { base: base || (again ? mentioned(before, closet) : null), text: full, coords, said, count: 2 });
    if (offer) return offer;
    return again ? 'これまでに出したもの以外の組み合わせは、見つかりませんでした。季節や場面を変えて聞いてみてください。' : '組み合わせを作るには、トップスとボトムスのように、2着以上の登録が必要です。';
  }
  return `ごめんなさい、その質問にはうまく答えられません。${HELP}`;
};

export const GREETING = `こんにちは！手持ちの服からコーデを考えるスタイリストです。\n\n${HELP}\n\n「買わないストッパー」と「逆引きコーデ」は、下のボタンから切りかえられます。`;
