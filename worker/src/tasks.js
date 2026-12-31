/**
 * AI に頼む用途の一覧。受け取った値を確かめ、モデルへ渡す指示文を組み立てる。
 *
 * 手持ちの服は「1 から始まる番号」で受け取る。画面側の ID（UUID）のままだと、
 * 1 着ごとに無料枠を余分に使ううえ、モデルが長い ID を写しまちがえる。
 * 番号と ID の対応は画面側（src/ai.js）が持っている。
 */
export class InputError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const MAX_IMAGES = 4;
const MAX_IMAGE_CHARS = 900_000;
const MAX_ITEMS = 300;
const MAX_HISTORY = 8;

// 1 行に収める。改行を通すと、服の名前から指示文の見出しを書き足せてしまう。
const line = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

const image = (v) => {
  // 外の URL は受けない。渡せるのは画面が縮めた写真そのものだけ。
  if (typeof v !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(v) || v.length > MAX_IMAGE_CHARS) {
    throw new InputError('bad_image');
  }
  return { type: 'image_url', image_url: { url: v } };
};

const wardrobe = (items) => list(items, MAX_ITEMS).map((i, n) => {
  const seasons = list(i?.seasons, 4).map((s) => line(s, 4)).join('/');
  return `${n + 1}. ${line(i?.name)}（${[line(i?.category, 30), line(i?.color, 30), seasons].filter(Boolean).join('、')}）`;
}).join('\n') || 'アイテムなし';

const user = (text, images = []) => ({ role: 'user', content: [{ type: 'text', text }, ...images] });

const PLAIN = '- ** や # などの記号で飾らず、ふつうの文章で書いてください。';

const numbers = {
  type: 'array', items: { type: 'integer' },
  description: '組み合わせる服の番号（「手持ちの服」の先頭の数字）',
};

export const TASKS = {
  /** 写真から服の情報を読み取る */
  analyze({ images, categories, colors }) {
    const parts = list(images, MAX_IMAGES).map(image);
    if (!parts.length) throw new InputError('bad_image');
    const cats = list(categories, 50).map((s) => line(s, 30)).filter(Boolean);
    const cols = list(colors, 50).map((s) => line(s, 30)).filter(Boolean);
    const pick = (values, description) => ({ type: 'string', description, ...(values.length && { enum: [...new Set(values)] }) });

    const schema = {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'アイテムの簡潔な名前' },
        category: pick(cats.length ? [...cats, '未分類'] : [], 'カテゴリ。該当がなければ「未分類」'),
        color: pick(cols, '主な色'),
        seasons: { type: 'array', items: { type: 'string', enum: ['春', '夏', '秋', '冬'] }, description: '適した季節' },
        material: { type: 'string', description: '推測される素材' },
        brand: { type: 'string', description: 'ブランド名。写真から読み取れなければ空文字' },
        price: { type: 'integer', description: '推定価格（円）。分からなければ 0' },
        purchaseYear: { type: 'string', description: '推定購入年（西暦4桁）。分からなければ空文字' },
        coordinate: { type: 'string', description: 'おすすめのコーディネート（2文まで）' },
        advice: { type: 'string', description: '手入れや洗濯のアドバイス（2文まで）' },
      },
      required: ['name', 'category', 'color', 'seasons', 'material', 'brand', 'price', 'purchaseYear', 'coordinate', 'advice'],
    };
    const text = [
      'あなたはプロのスタイリストです。',
      parts.length > 1
        ? `添付した${parts.length}枚の写真は、すべて同じ1つの服を別の角度・距離から撮ったものです。全部を見て、その服の情報を日本語で抜き出してください。`
        : '添付した写真の服の情報を、日本語で抜き出してください。',
      'タグやブランドロゴが写っていれば、ブランド名を特定してください。写っていないブランドを推測で書かないでください。',
      `次の JSON だけを返してください: ${JSON.stringify(schema.properties)}`,
    ].join('\n');
    return { messages: [user(text, parts)], schema, maxTokens: 700, temperature: 0.2 };
  },

  /** 専属スタイリストとの相談 */
  chat({ question, image: img, history, items, favorites }) {
    const q = String(question ?? '').trim().slice(0, 1000);
    if (!q) throw new InputError('bad_request');
    const fav = list(favorites, 20).map((s) => `- ${line(s, 200)}`).join('\n') || 'まだありません';
    const system = `あなたは利用者の専属ファッションスタイリストです。
# 指示
- 質問に、日本語で具体的かつ簡潔に答えてください（長くても300字ほど）。
- 挨拶や結びの言葉は不要です。
- 手持ちの服を組み合わせた提案を積極的にしてください。服は番号ではなく名前で呼んでください。
- 写真が添付されたら、その内容を踏まえて答えてください。
- 服・コーデ・買い物・手入れと関係のない頼みには、服の相談だけを受けていることを短く伝えてください。
${PLAIN}

# 手持ちの服
${wardrobe(items)}

# 好きなコーデの傾向（高評価）
${fav}`;
    const past = list(list(history, 1000).slice(-MAX_HISTORY), MAX_HISTORY).map((m) => ({
      role: m?.role === 'user' ? 'user' : 'assistant',
      content: String(m?.text ?? '').slice(0, 1000),
    }));
    return {
      messages: [{ role: 'system', content: system }, ...past, user(q, img ? [image(img)] : [])],
      maxTokens: 700, temperature: 0.7,
    };
  },

  /** 基準の 1 着に合うコーデを最大 3 通り */
  stylist({ base, request, items }) {
    const count = list(items, MAX_ITEMS).length;
    if (!Number.isInteger(base) || base < 1 || base > count) throw new InputError('bad_request');
    const text = `あなたはプロのファッションスタイリストです。
手持ちの服だけを使い、基準の服に合うコーデを、互いに違うものを最大3つ提案してください。
- どのコーデにも、基準の服（番号 ${base}）を必ず含めてください。
- 1つのコーデは2着以上です。リストに無い番号は使わないでください。
- reason は日本語で2文まで。服は番号ではなく名前で呼んでください。

# 今回の要望
${line(request, 300) || '特になし'}

# 基準の服
${base}. ${line(items[base - 1]?.name)}

# 手持ちの服
${wardrobe(items)}

次の形の JSON だけを返してください: {"suggestions":[{"items":[番号, 番号],"reason":"提案理由"}]}`;
    const schema = {
      type: 'object',
      properties: {
        suggestions: {
          type: 'array',
          items: {
            type: 'object',
            properties: { items: numbers, reason: { type: 'string', description: '提案理由' } },
            required: ['items', 'reason'],
          },
        },
      },
      required: ['suggestions'],
    };
    return { messages: [user(text)], schema, maxTokens: 800, temperature: 0.6 };
  },

  /** 買わないストッパー */
  stopper({ image: img, note, items }) {
    const text = `あなたは辛口で優秀なファッションコンサルタントです。
買おうか迷っている服の写真を添付しました。下の「手持ちの服」と突き合わせて、次の3点を日本語で簡潔に答えてください。
1. この服を買うメリット（手持ちとどう合うかなど）
2. 買わないほうがいい理由（手持ちの〇〇と似ている、着回しにくいなど）
3. 最終的な結論（買うべき／見送るべき）
- 無駄遣いを防ぐため、少しでも懸念があれば「見送るべき」と厳しく助言してください。
- 服は番号ではなく名前で呼んでください。
${PLAIN}

# 利用者のひとこと
${line(note, 300) || '特になし'}

# 手持ちの服
${wardrobe(items)}`;
    return { messages: [user(text, [image(img)])], maxTokens: 700, temperature: 0.5 };
  },

  /** 逆引きコーデ */
  reverse({ image: img, note, items }) {
    const text = `あなたはプロのスタイリストです。
理想のコーデの写真を添付しました。下の「手持ちの服」の中から、写真の雰囲気を最もよく再現できる組み合わせを1つ選んでください。
- 2着以上を組み合わせてください。リストに無い番号は使わないでください。
- reason は日本語で3文まで。どう雰囲気を合わせたかを書き、服は番号ではなく名前で呼んでください。

# 利用者のひとこと
${line(note, 300) || '特になし'}

# 手持ちの服
${wardrobe(items)}

次の形の JSON だけを返してください: {"items":[番号, 番号],"reason":"解説"}`;
    const schema = {
      type: 'object',
      properties: { items: numbers, reason: { type: 'string', description: '元の写真とどう雰囲気を合わせたかの解説' } },
      required: ['items', 'reason'],
    };
    return { messages: [user(text, [image(img)])], schema, maxTokens: 500, temperature: 0.4 };
  },
};
