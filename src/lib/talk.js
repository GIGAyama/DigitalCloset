/**
 * AI相談室の、話の並びの計算。
 *
 * 話の 1 回分（turn）は { id, ask: { text, photo }, reply, error, halted }。
 *   reply … 答え / error … 答えられなかったわけ / halted … 自分でやめたか
 *   どれも無いのは、答えを待っているか、待っている間に画面を離れたもの。
 */

/** askChat に渡す、前のやりとり。答えの無い質問は、続きの話の手がかりにならないので入れない。 */
export const historyOf = (turns) => turns.filter((t) => t.reply)
  .flatMap(({ ask, reply }) => [{ role: 'user', text: ask.text }, { role: 'model', text: reply.text, groups: reply.groups }]);

const bulletsOf = (lines) => lines.filter((l) => l.startsWith('・')).map((l) => l.slice(1));

/**
 * 答えの文の「・」の行は、写真の並びと同じ名前をくり返している。書いてある回数や日付を写真のそばへ移し、文を短くする。
 *   行の名前が並びの服と合うとき       … notes（服の ID → 「223回」）
 *   行の数が、並びの数と同じとき       … label（並びの題。「12月30日（火）」など）
 * どちらにも合わない行があれば、大事なことを落とさないよう、文をそのまま残す。
 */
export const splitReply = ({ text, groups }, byId) => {
  const lines = text.split('\n');
  const bullets = bulletsOf(lines);
  if (!bullets.length || !groups.length || groups.some((g) => g.kind !== 'items')) return { text, groups };
  const rest = lines.filter((l) => !l.startsWith('・')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

  const left = groups.flatMap((g) => g.itemIds);
  const notes = {};
  const known = bullets.every((b) => {
    // 名前そのものに（）が付いている服もあるので、行まるごとが名前かどうかを先に見る。
    return [[b, ''], b.match(/^(.+)（([^（）]*)）$/)?.slice(1)].some((pair) => {
      const at = pair ? left.findIndex((id) => byId.get(id)?.name === pair[0]) : -1;
      if (at < 0) return false;
      notes[left[at]] = pair[1];
      left.splice(at, 1);
      return true;
    });
  });
  if (known) return { text: rest, groups: groups.map((g) => ({ ...g, notes })) };
  if (bullets.length === groups.length) return { text: rest, groups: groups.map((g, n) => ({ ...g, label: bullets[n] })) };
  return { text, groups };
};

// --- 続けて聞けること -------------------------------------------------------
// ⚠️ 相談の AI は、決まりごとで答える。ここに書くのは、必ず答えられる聞き方だけにする（test/talk.test.mjs で確かめる）。
const TOPICS = [
  [/洗|手入れ|干|しみ|シミ|染み|汚|落と|アイロン|毛玉|しわ|シワ|縮|におい|色落|色移|しまい方|保管|衣替え|チョーク|墨|インク|絵の具|泥/, ['シャツのしみの落とし方は？', '毛玉の取り方は？', 'ニットの洗い方は？', 'アイロンのかけ方は？']],
  [/手放|減ら|捨て|整理|多すぎ|似た|似て|かぶ|足りな|買い足|買うなら|必要/, ['手放すならどの服？', '似た服はある？', '足りない服は？']],
  [/高い|安い|いくら|円|買った|購入|元[がはをも]|コスパ|1回あたり/, ['元が取れている服は？', '今年買った服は？', 'いちばん高い服は？']],
  [/きのう|昨日|おととい|去年|昨年|前の|前回|いつ|最後に|着ていた|何を着/, ['去年の今ごろは何を着ていた？', 'きのう何を着た？', 'きょうのコーデは？']],
];
const USUAL = ['最近着ていない服は？', 'よく着る服は？', 'きょうのコーデは？', '手放すならどの服？'];
// 服がこれだけ無いと、聞いても役に立たないもの。
const ENOUGH = { 'きょうのコーデは？': 2, '似た服はある？': 2, '手放すならどの服？': 10 };

/** 服の登録が足りなくて、答えられなかったか。このときは、続けて聞くより、登録するのが近道になる。 */
export const lacksClothes = ({ text, groups, unsure }) => !unsure && !groups.length && /登録(?:されていません|がありません|が必要)/.test(text);

const PLACES = [['バッグ', /バッグ|かばん|鞄|リュック/], ['アウター', /アウター|コート|ジャケット|上着/], ['靴', /靴(?!下)|シューズ|スニーカー|ブーツ|サンダル|パンプス/]];
const inPlace = (re) => (i) => re.test(`${i.category} ${i.name}`);

/** 「じゃあ靴は？」。はじめのコーデに入っていない場所を先に、どこもそろっていれば、替えのある靴を聞く。 */
const placeAsk = (outfit, items) => {
  const parts = outfit.map((id) => items.find((i) => i.id === id)).filter(Boolean);
  const [name] = PLACES.find(([, re]) => !parts.some(inPlace(re)) && items.some(inPlace(re)))
    || PLACES.find(([, re]) => items.filter(inPlace(re)).length > 1) || [];
  return name && `じゃあ${name}は？`;
};

/**
 * 答えのあとに出す、続けて聞けること（3 つまで）。
 *   question・reply … いまの質問と答え / asked … この話でもう聞いたこと / items … いま持っている服 / season … いまの季節
 */
export const nextAsks = ({ question, reply, asked = [], items, season = '' }) => {
  if (reply.unsure || !items.length) return [];
  const outfit = reply.groups.find((g) => g.kind === 'outfit');
  const first = !outfit && reply.groups[0] && items.find((i) => i.id === reply.groups[0].itemIds[0]);
  const list = outfit
    ? ['ほかには？', placeAsk(outfit.itemIds, items), season === '夏' ? '暑い日なら？' : '寒い日なら？', '雨の日なら？']
    : [first && !/合う/.test(question) && `${first.name}に合う服は？`, ...(TOPICS.find(([re]) => re.test(question))?.[1] || []), ...USUAL];
  // 「ほかには？」は、何度でも次の組み合わせが出る。
  const done = new Set([question, ...asked].filter((t) => t !== 'ほかには？'));
  return [...new Set(list)].filter((t) => t && !done.has(t) && items.length >= (ENOUGH[t] || 1)).slice(0, 3);
};
