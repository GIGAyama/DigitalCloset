/**
 * 登録する服の説明と、「買うか迷う」「写真をまねする」の答えを作る。相談の答えは chat.js。
 *
 * ⚠️ ここは文章を自由に作る AI ではない。写真を見た結果と手持ちの服から、
 *    分かったことだけを文にする。分からないことは、分からないと書く。
 */
import { TYPES, SLOTS, PATTERNS, careFor, pickUserCategory, slotInText, typeInText } from './catalog.js';
import { seasonNow, wearCount, yen } from '../lib/items.js';
import { canonicalColor, pickUserColor } from './color.js';
import { buildOutfits, colorFit, matchingColors, profile, readRequest, suggest } from './style.js';

const q = (p) => `「${p.name}」`;
const names = (list, max = 4) => list.slice(0, max).map(q).join('、') + (list.length > max ? `など${list.length}着` : '');
const top = (scores) => Object.entries(scores).sort((a, b) => b[1] - a[1])[0];

const MATERIAL_SURE = { denim: ['デニム', 0.85], lace: ['レース', 0.85] };

/** 組成の文から、手入れのしかたを決める素材を選ぶ。 */
const careKind = (text = '') => [['ニット', /ウール|カシミヤ|モヘヤ|アルパカ|アンゴラ/], ['レザー', /革/], ['ナイロン・ポリエステル', /^(?:[^:]*: )?(?:ナイロン|ポリエステル)/]].find(([, re]) => re.test(text))?.[0];

const PARTNER = { tops: 'ボトムス', bottoms: 'トップス', dress: 'アウターや靴', outer: 'トップスやボトムス' };

/**
 * 種類と色から書ける欄をまとめる。見立てを選び直したときにも、これで書き直す。
 * color は AI の色名。利用者の候補に無ければ近い候補を入れるが、名前には見たままの色を使う
 * （候補に「ピンク」が無くても、「レッドの花柄ワンピース」とは書かない）。
 */
export const describe = ({ type = null, color = null, pattern = 'solid', material = '' }, categories, colors) => {
  const t = TYPES[type];
  const label = color && pickUserColor(color, colors);
  return {
    ...(t && {
      name: `${color ? `${canonicalColor(label) === color ? label : color}の` : ''}${PATTERNS[pattern] || ''}${t.name}`,
      category: pickUserCategory(type, categories), seasons: t.seasons, advice: careFor(type, t.material || material),
    }),
    ...(color && { color: label }),
    ...(t && color && { coordinate: `${matchingColors(color).slice(0, 3).join('・')}の${PARTNER[t.slot] || '服'}と合わせやすい色です。` }),
  };
};

/**
 * 見立ての種類（TYPES の key）や色を選び直したときの、名前・カテゴリ・色・季節・素材・合わせ方・手入れ。
 * 素材も書き直す。「ニット」を「シャツ」に選び直したのに、素材に「ニット」が残らないように。商品ページの組成は、見た目からは決めない。
 */
export const remake = (seen, { type = seen.types[0]?.key, color = seen.colors[0] }, categories, colors) => ({
  ...describe({ ...seen, type, color }, categories, colors),
  ...(TYPES[type] && !seen.page && { material: TYPES[type].material || seen.material }),
});

/**
 * 写真の見立て。あとで選び直せるよう、2 番目・3 番目の候補も残す。
 *   page … 商品ページの画面写真か / sure … 種類に自信があるか。0.7 に届かない見立ては、まちがいが多い
 */
export const reading = (looks, page = {}) => {
  const [first] = looks;
  // 2 枚目からはタグなどの接写のことが多いので、1 枚目を重く見る。
  const sum = {};
  looks.forEach((l, n) => { for (const [k, v] of Object.entries(l.types)) sum[k] = (sum[k] || 0) + v * (n ? 0.5 : 2); });
  const ranked = Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  // 商品名に種類や色が書いてあれば、見た目の判断より確かなので先に使う。
  const named = typeInText(page.name);
  const tone = page.color || (page.name && canonicalColor(page.name));
  const [pattern, share] = first ? top(first.patterns) : ['solid', 0];
  const mat = first ? top(first.materials) : null;
  return {
    types: [...new Set([named, ...ranked].filter(Boolean))].slice(0, 3),
    colors: [...new Set([page.color, ...(first ? first.colors.map((c) => c.name) : [tone])].filter(Boolean))].slice(0, 3),
    pattern: share > 0.6 ? pattern : 'solid',
    material: mat && MATERIAL_SURE[mat[0]] && mat[1] > MATERIAL_SURE[mat[0]][1] ? MATERIAL_SURE[mat[0]][0] : '',
    page: Boolean(page.isPage),
    sure: Boolean(named) || (first ? first.types[ranked[0]] >= 0.7 : false),
  };
};

/** 見た結果と読んだ文字を、登録する服の情報にする。分からないものは入れない。 */
export const toMetadata = (looks, categories, colors, page = {}) => {
  const seen = reading(looks, page);
  const [type] = seen.types;
  // 組成が写っていない商品ページでは、見た目の推測を「組成」として入れない。
  const guess = page.isPage ? '' : TYPES[type]?.material || seen.material;
  return {
    ...describe({ type, color: seen.colors[0], pattern: seen.pattern, material: careKind(page.material) || seen.material }, categories, colors),
    ...(page.name && { name: page.name }),
    ...((page.material || guess) && { material: page.material || guess }),
    ...(page.brand && { brand: page.brand }),
    ...(page.price && { price: page.price }),
  };
};

/**
 * 利用者の候補に無くて、近いものに置きかえた項目。「候補に足す」をすすめるのに使う。
 * { color: 'ピンク', category: 'ワンピース' } のように、足すとよい名前を返す。
 */
export const missingOptions = ({ types, colors: tones }, categories, colors) => {
  const color = tones[0] && canonicalColor(pickUserColor(tones[0], colors)) !== tones[0] ? tones[0] : null;
  const slot = TYPES[types[0]]?.slot;
  const category = slot && slotInText(pickUserCategory(types[0], categories)) !== slot ? SLOTS[slot].name : null;
  return { ...(color && { color }), ...(category && { category }) };
};

// --- 買うか迷う --------------------------------------------------------------
/** 文の中の値段。「12,000円」「¥12000」「1万2千円」のうち、数字で書いてあるものだけを読む。 */
export const priceInText = (text = '') => {
  const m = String(text).normalize('NFKC').match(/[¥\\]\s*([\d,]{3,})|([\d,]{3,})\s*円/);
  return m ? Number((m[1] || m[2]).replace(/,/g, '')) : null;
};

const ENOUGH = 10;   // これより少ない手持ちでは、買うかどうかを言い切らない
/** 「ひとこと」に書いてある、その服の種類。「ジーンズに合わせたい」「ニットは持っている」の服は、買おうとしているものではない。 */
const typeInNote = (note) => typeInText(String(note).normalize('NFKC').split(/[、。\n]/).filter((s) => !/(?:に|と)(?:は|も)?(?:よく)?(?:似?合|使)|持って|ある|くらべ|比べ|似て/.test(s)).join('、'));
/**
 * 買おうか迷っている服を、手持ちの服とくらべる。look は写真を見た結果。商品名しか分からなければ null。
 * 返り値は { text 答えの文, stop 見送るべきか, name, price, brand, alike 似ている手持ちの ID, outfit { itemIds, reason } | null }
 */
export const judgePurchase = ({ look: shot, page = {}, note = '', items, looks, similarity, wears = null, now = new Date() }) => {
  // 「ニットです」と書いてあれば、見た目の判断より確か。商品名に種類が書いてあれば、それを使う。
  const told = !typeInText(page.name) && typeInNote(note);
  const look = shot && told ? { ...shot, types: { [told]: 1 } } : shot;
  const { sure, types } = reading(look ? [look] : [], page);
  const guess = toMetadata(look ? [look] : [], [], [], page);
  const wish = { ...profile({ id: '__wish', name: guess.name, seasons: guess.seasons, category: '' }, look), name: guess.name };
  const price = guess.price ?? priceInText(note);
  const own = items.filter((i) => !i.disposedAt);
  const few = own.length < ENOUGH;
  const closet = own.map((i) => profile(i, looks.get(i.id)));
  const same = closet.filter((p) => p.slot === wish.slot);
  const alike = same.map((p) => ({ p, near: (p.type === wish.type) + (p.color === wish.color) + (p.vec && wish.vec && similarity(p.vec, wish.vec) > 0.8 ? 1 : 0) }))
    .filter((x) => x.near >= 2).sort((a, b) => b.near - a.near).map((x) => x.p);
  const kin = same.filter((p) => p.type && p.type === wish.type);
  const season = wish.seasons.includes(readRequest(note, now).season) ? '' : wish.seasons[0];
  const partners = closet.filter((p) => p.slot !== wish.slot && ['tops', 'bottoms', 'dress', 'outer', 'shoes'].includes(p.slot)
    && !(wish.slot === 'dress' && ['tops', 'bottoms'].includes(p.slot))
    && !(p.slot === 'dress' && ['tops', 'bottoms'].includes(wish.slot))
    && colorFit(p.color, wish.color) >= 0.9 && Math.abs(p.formal - wish.formal) < 1.3 && p.seasons.some((s) => wish.seasons.includes(s)));
  const outfit = suggest({ request: `${season} ${note}`, items: own, base: wish, count: 1, looks, now })[0];

  const good = [];
  if (partners.length) good.push(`色と雰囲気が合う手持ちが${partners.length}着あります（${names(partners, 3)}）。`);
  if (outfit) good.push(`たとえば${outfit.parts.filter((p) => p !== wish).map(q).join('、')}と合わせられます。`);
  if (!same.length) good.push(`${SLOTS[wish.slot].name}はまだ登録がないので、着回しの幅が広がります。`);

  const bad = [];
  if (alike.length) bad.push(`${names(alike, 3)}と、種類や色がよく似ています。`);
  if (kin.length >= 3) bad.push(`${TYPES[wish.type].name}は、もう${kin.length}着あります。`);
  // 商品の写真が無いと、色が分からない。分からないことを「合う服が無い」と言わない。
  const blind = !wish.color;
  if (!few && !blind && partners.length < 3) bad.push(`合わせやすい手持ちが${partners.length ? `${partners.length}着しか` : 'まだ'}ありません。`);
  if (!wish.seasons.includes(seasonNow(now))) bad.push(`${wish.seasons.join('・')}向きの服なので、すぐには着られません。`);
  if (wish.pattern !== 'solid' && wish.pattern !== 'print') bad.push(`${PATTERNS[wish.pattern]}は合わせる相手を選びます。`);

  // 値段と、手持ちの着た回数・サイズ。店の前で、いちばん知りたいこと。
  const facts = [];
  if (price) {
    facts.push(`${yen(price)}なら、30回着て1回あたり${yen(Math.round(price / 30))}です。`);
    const ids = same.map((p) => p.id);
    const most = own.filter((i) => ids.includes(i.id) && wears && wearCount(wears, i.id)).sort((a, b) => wearCount(wears, b.id) - wearCount(wears, a.id))[0];
    if (most) facts.push(`手持ちの${SLOTS[wish.slot].name}でいちばん着ているのは「${most.name}」の${wearCount(wears, most.id)}回です。`);
  }
  const sized = own.filter((i) => i.size && same.some((p) => p.id === i.id));
  const brand = sized.filter((i) => page.brand && i.brand === page.brand);
  const from = brand.length ? brand : sized;
  if (from.length) facts.push(`${brand.length ? `${page.brand}の` : ''}手持ちの${SLOTS[wish.slot].name}のサイズは、${sizeList(from)}です。`);

  // よく似た服があるとき、それをよく着ているなら買い足す理由に、着ていないなら見送る理由になる。
  const near = alike[0] && wears?.get(alike[0].id);
  if (near) facts.push(near.count ? `${q(alike[0])}は、これまでに${near.count}回着ています。${near.count >= 20 ? 'よく着る形なので、くたびれているなら買いかえどきかもしれません。' : ''}` : `${q(alike[0])}は、まだ着た記録がありません。`);
  const stop = !few && sure && (alike.length > 0 || kin.length >= 3 || (!blind && partners.length < 3));
  const verdict = few ? `登録が${own.length}着なので、まだはっきりとは言えません。${alike.length ? `ただ、${q(alike[0])}とよく似ています。` : ''}ふだん着る服を${ENOUGH}着ほど登録すると、くらべられるようになります。`
    : !sure ? `写真からは種類がはっきり分からなかったので、まだはっきりとは言えません。${types.map((k) => TYPES[k].name).join('・')}のどれかに見えます。「ひとこと」に「${TYPES[types[1] || types[0]].name}です」のように書くと、くらべ直せます。`
    : stop ? `見送るのがおすすめです。${alike.length ? `まず${q(alike[0])}を着て、足りないと感じてから考えましょう。` : kin.length >= 3 ? '同じ種類の服が足りています。' : '買っても出番が少なくなりそうです。'}`
      : blind ? '色が分からないので、まだはっきりとは言えません。商品の写真も写っている画面だと、合う服をくらべられます。'
      : '買ってもよさそうです。買う前に、1週間おいてもほしいかを確かめると失敗しにくいです。';
  const text = [
    page.name ? `「${guess.name}」${page.price ? `（${yen(page.price)}）` : ''}のページですね。` : `写真は「${guess.name}」に見えます。`,
    `【買うメリット】\n${good.join('') || '手持ちの服からは、はっきりしたメリットが見つかりませんでした。'}`,
    `【買わないほうがいい理由】\n${bad.join('') || '大きな心配は見つかりませんでした。'}`,
    facts.length && `【値段とサイズの目安】\n${facts.join('')}`,
    `【結論】\n${verdict}`,
  ].filter(Boolean).join('\n\n');
  return {
    text, stop, name: guess.name, price, brand: page.brand || '', alike: alike.map((p) => p.id),
    outfit: outfit ? { itemIds: outfit.itemIds.filter((id) => id !== wish.id), reason: '' } : null,
  };
};

/** 「M が3着、L が1着」 */
const sizeList = (list) => {
  const count = new Map();
  for (const i of list) count.set(i.size, (count.get(i.size) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([size, n]) => `${size}が${n}着`).join('、');
};

// --- 写真をまねする ----------------------------------------------------------
const bestOf = (look, slots) => {
  const list = Object.entries(look.types).filter(([k]) => slots.includes(TYPES[k].slot)).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((n, [, v]) => n + v, 0);
  const [pattern, sure] = top(look.patterns);
  return { type: list[0][0], slot: TYPES[list[0][0]].slot, sure: total, color: look.colors[0].name, pattern: sure > 0.6 ? pattern : 'solid', vec: look.vec };
};

const VISIBLE = 0.4;   // 上半分・下半分が「その服らしい」度合い。これより小さければ、写っていないとみなす
/** 写真に見えた服（want）と、手持ちの服の近さ。 */
const nearness = (p, want, similarity) => {
  const color = p.color === want.color ? 1 : colorFit(p.color, want.color) > 0.9 && NEAR_TONE.some((g) => g.includes(p.color) && g.includes(want.color)) ? 0.6 : 0;
  return (p.type === want.type ? 1 : Math.max(0, 0.5 - Math.abs(p.formal - TYPES[want.type].formal) * 0.3))
    + color * 1.2 + (p.pattern === want.pattern ? 0.3 : 0) + (p.vec ? similarity(p.vec, want.vec) : 0.4);
};

/**
 * 着ている写真から、その服らしい手持ちを近い順に挙げる。カレンダーの記録に使う。
 * 1 番目が当たるとは限らないので、決めつけずに候補を並べて、選んでもらう。
 */
export const candidates = ([whole, upper, lower], items, looks, similarity, count = 6) => {
  const closet = items.map((i) => profile(i, looks.get(i.id)));
  const list = (slots, want) => closet.filter((p) => slots.includes(p.slot)).map((p) => ({ p, s: nearness(p, want, similarity) })).sort((a, b) => b.s - a.s).slice(0, count).map((x) => x.p.id);
  const one = bestOf(whole, ['dress']);
  const dress = one.sure > 0.6 ? [{ label: 'ワンピース', itemIds: list(['dress'], one) }] : [];
  const [up, low] = [bestOf(upper, ['tops', 'outer']), bestOf(lower, ['bottoms'])];
  return [...dress, { label: 'トップス・アウター', itemIds: list(['tops', 'outer'], up) }, ...(low.sure >= VISIBLE / 2 ? [{ label: 'ボトムス', itemIds: list(['bottoms'], low) }] : [])].filter((g) => g.itemIds.length);
};

/** 写真の [全体, 上半分, 下半分] を見た結果から、いちばん近い手持ちを選ぶ。 */
export const recreate = ([whole, upper, lower], note, items, looks, similarity) => {
  const closet = items.map((i) => profile(i, looks.get(i.id)));
  const req = readRequest(note);
  const near = (p, want) => nearness(p, want, similarity) + (req.avoid.includes(p.color) || req.avoid.includes(p.type) ? -5 : 0);
  const choose = (slot, want) => closet.filter((p) => p.slot === slot).map((p) => ({ p, s: near(p, want) })).sort((a, b) => b.s - a.s)[0]?.p;

  const one = bestOf(whole, ['dress']);
  const up = bestOf(upper, ['tops', 'outer']);
  const low = bestOf(lower, ['bottoms']);
  const isDress = one.sure > 0.6 && closet.some((p) => p.slot === 'dress');
  const halves = [up, low].filter((w) => w.sure >= VISIBLE);
  const wants = isDress ? [one] : halves.length ? halves : [up.sure >= low.sure ? up : low];
  const chosen = wants.map((w) => choose(w.slot, w));
  // 上に見えたのが羽織りものなら、その下に着るものも足す。
  if (wants.includes(up) && up.slot === 'outer') {
    const inner = closet.filter((p) => p.slot === 'tops')
      .map((p) => ({ p, s: colorFit(p.color, up.color) + (wants.includes(low) ? colorFit(p.color, low.color) : 0) - Math.abs(p.formal - TYPES[up.type].formal) * 0.3 }))
      .sort((a, b) => b.s - a.s)[0]?.p;
    chosen.splice(1, 0, chosen[0] ? inner : choose('tops', { ...up, slot: 'tops' }));
  }
  let parts = [...new Set(chosen.filter(Boolean))];
  // 半分しか写っていないときは、残りを手持ちから選ぶ。写っていないものを、言い当てようとしない。
  const hidden = !isDress && wants.length === 1 && (wants[0] === low ? 'トップス' : 'ボトムス');
  if (hidden && parts.length) {
    const more = buildOutfits(closet, { base: parts[0], req, count: 1 })[0]?.parts.filter((p) => p.slot === (wants[0] === low ? 'tops' : 'bottoms')) || [];
    parts = [...new Set([...parts, ...more])];
  }
  const shoes = closet.filter((p) => p.slot === 'shoes' && p.seasons.includes(req.season))
    .map((p) => ({ p, s: parts.reduce((n, x) => n + colorFit(p.color, x.color) - Math.abs(p.formal - x.formal) * 0.3, 0) })).sort((a, b) => b.s - a.s)[0]?.p;
  if (shoes && parts.length) parts.push(shoes);

  const say = (w) => `${w.color}の${PATTERNS[w.pattern]}${TYPES[w.type].name}`;
  const exact = wants.map((w) => [w, chosen.find((p) => p?.slot === w.slot)]).filter(([w, p]) => p && p.color === w.color);
  const missing = wants.filter((w) => !chosen.some((p) => p?.slot === w.slot)).map((w) => SLOTS[w.slot].name);
  return {
    itemIds: parts.map((p) => p.id), missing,
    reason: [
      hidden ? `写真は「${say(wants[0])}」に見えます。` : `写真は${wants.map(say).join('と')}のコーデに見えます。`,
      missing.length === wants.length ? '' : exact.length ? `${exact.map(([, p]) => q(p)).join('と')}で色を合わせました。` : '同じ色の服が無かったので、形や雰囲気の近いものを選びました。',
      hidden && parts.length > 1 ? `${hidden}ははっきり見えなかったので、手持ちから合うものを選びました。` : '',
      missing.length ? `${missing.join('と')}は、手持ちに登録がありません。` : '',
    ].join(''),
  };
};
const NEAR_TONE = [['ブラック', 'ネイビー', 'グレー'], ['ホワイト', 'ベージュ', 'グレー'], ['ブルー', 'ネイビー', '水色'], ['ブラウン', 'ベージュ', 'カーキ'], ['レッド', 'ワインレッド', 'ピンク']];
