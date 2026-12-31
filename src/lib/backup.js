/**
 * 書き出しと読み込みのファイルの形と、いまの内容との合わせ方。
 *
 *   { app, version, exportedAt, items, wearLogs, coords, notes, wishes, photos, gone, categories, colors }
 *   gone … 消したものの印 { id, at }
 *
 * 前の版の { items, wearLogs, coords } と、服だけを並べた [ … ] も読める。
 */
import { isDay, tidyCoord, tidyItem, tidyLog } from './items.js';
import { isEmptyNote, tidyNote } from './days.js';
import { tidyWish } from './wishes.js';

export const makeBackup = (data, at = new Date()) => {
  // ここに在るものの「消した印」は書かない（ほかの端末で消した写真が、この端末にはまだ在るときに残る）。
  // 書くと、新しい端末へ移したときに「前に消したもの」に数えて、入れずに終わる。
  const here = new Set([data.items, data.wearLogs, data.coords, data.wishes, data.photos].flatMap((l) => l || []).map((x) => x.id));
  return JSON.stringify({
    app: 'digital-wardrobe', version: 3, exportedAt: at.toISOString(),
    counts: { items: data.items.length, wearLogs: data.wearLogs.length, coords: data.coords.length },
    ...data, gone: (data.gone || []).filter((g) => !here.has(g.id)),
  });
};

const list = (v) => (Array.isArray(v) ? v : []);
const words = (v) => [...new Set(list(v).filter((s) => typeof s === 'string').map((s) => s.trim()).filter(Boolean))];
const isId = (v) => (typeof v === 'string' && v !== '') || typeof v === 'number';
const isPhoto = (v) => typeof v === 'string' && v.startsWith('data:');
// 写真が無くても、名前があれば入れる。名前・値段・着た回数まで捨てることはない。
const isThing = (x) => isId(x.id) && (isPhoto(x.imageUrl) || (typeof x.name === 'string' && x.name.trim() !== ''));
const thing = (x) => ({ ...x, imageUrl: isPhoto(x.imageUrl) ? x.imageUrl : '' });

/**
 * ファイルの中身を、保存できる形にする。使えるものが 1 つも無ければ Error。
 * skipped は、形がおかしくて読み込めなかった数。だまって捨てずに伝えるために数える。
 */
export const readBackup = (source) => {
  let raw;
  try { raw = JSON.parse(source); } catch { throw new Error('このファイルは読めませんでした。書き出したファイルかどうかを確かめてください'); }
  const src = Array.isArray(raw) ? { items: raw } : raw && typeof raw === 'object' ? raw : {};
  let skipped = 0;
  const good = (v, ok, tidy) => {
    const all = list(v);
    const kept = all.filter((x) => x && typeof x === 'object' && ok(x));
    skipped += all.length - kept.length;
    return kept.map(tidy);
  };
  const data = {
    items: good(src.items, isThing, (i) => tidyItem(thing(i))),
    wearLogs: good(src.wearLogs, (l) => isId(l.id) && isId(l.itemId) && isDay(l.date), tidyLog),
    coords: good(src.coords, (c) => isId(c.id) && Array.isArray(c.itemIds) && c.itemIds.length > 0, tidyCoord),
    notes: good(src.notes, (n) => isDay(n.date), tidyNote),
    wishes: good(src.wishes, isThing, (w) => tidyWish(thing(w))),
    photos: good(src.photos, (p) => isId(p.id) && isId(p.itemId) && isPhoto(p.imageUrl), (p) => ({ id: p.id, itemId: p.itemId, imageUrl: p.imageUrl, createdAt: Number(p.createdAt) || 0 })),
  };
  if (!Object.values(data).some((v) => v.length)) throw new Error('このファイルには、服の記録が入っていませんでした');
  const gone = good(src.gone, (g) => isId(g.id), (g) => ({ id: g.id, at: Number(g.at) || 0 }));
  return { ...data, gone, categories: words(src.categories), colors: words(src.colors), skipped, exportedAt: Date.parse(src.exportedAt) || 0 };
};

// --- 合わせる ---------------------------------------------------------------
/** いつの内容か。前の版のデータには updatedAt が無いので、登録や廃棄の日時で代える。 */
const when = (x) => Math.max(Number(x.updatedAt) || 0, Number(x.createdAt) || 0, Number(x.disposedAt) || 0);
const flat = (x) => JSON.stringify(Object.keys(x).filter((k) => k !== 'updatedAt').sort().map((k) => [k, x[k]]));

/**
 * いまの内容（now）に、ファイルの内容（file）を合わせる。新しいほうを残すので、
 * 古い控えを読みこんでも、あとから直したことや消したことが昔に戻らない。
 *
 *   preferFile … どちらが新しいか分からないときに、ファイルの内容にする
 *   revive     … 前に消したものも、もう一度入れる
 *
 * 返り値の put は、書きこむもの。1 つずつ、add 新しく入る / update 新しい内容に直す / keep いまのまま /
 * unsure どちらが新しいか分からない / gone 前に消した のどれかに分けて、入れるかどうかを決める。
 */
export const mergeBackup = (now, file, { preferFile = false, revive = false } = {}) => {
  // この端末で消したものと、ファイルを書き出した端末で消したもの。
  const gone = new Set([...now.gone, ...file.gone].map((g) => g.id));
  const goes = { add: true, update: true, keep: false, unsure: preferFile, gone: revive };
  const put = {};
  const sort = (name, pick) => { put[name] = file[name].filter((x) => goes[pick(x)]); };
  const compare = (name, key = 'id') => {
    const mine = new Map(now[name].map((x) => [x[key], x]));
    return (x) => {
      const old = mine.get(x[key]);
      if (!old) return gone.has(x[key]) ? 'gone' : 'add';
      const d = when(x) - when(old);
      if (d) return d > 0 ? 'update' : 'keep';
      return flat(x) === flat(old) ? 'keep' : 'unsure';
    };
  };
  sort('items', compare('items'));
  sort('coords', compare('coords'));
  sort('notes', compare('notes', 'date'));
  sort('wishes', compare('wishes'));

  // 服が無い記録や写真だけを入れても、どこにも出てこない。前に消した服のものは、服といっしょに「消したもの」に数える。
  const mine = new Set(now.items.map((i) => i.id));
  const known = new Set([...mine, ...put.items.map((i) => i.id)]);
  const days = new Set(now.wearLogs.map((l) => `${l.itemId} ${l.date}`));
  const have = new Set([...now.wearLogs, ...now.photos].map((x) => x.id));
  const belongs = (x) => {
    const dead = gone.has(x.itemId) && !mine.has(x.itemId);
    if (!known.has(x.itemId)) return dead && !revive ? 'gone' : 'keep';
    return dead || gone.has(x.id) ? 'gone' : 'add';
  };
  sort('wearLogs', (l) => {
    const day = `${l.itemId} ${l.date}`;
    if (have.has(l.id) || days.has(day)) return 'keep';
    const kind = belongs(l);
    if (kind === 'add' || (kind === 'gone' && revive)) days.add(day);
    return kind;
  });
  sort('photos', (p) => (have.has(p.id) ? 'keep' : belongs(p)));
  put.coords = put.coords.map((c) => ({ ...c, itemIds: c.itemIds.filter((id) => known.has(id)) })).filter((c) => c.itemIds.length >= 2);
  put.notes = put.notes.filter((n) => !isEmptyNote(n) || now.notes.some((x) => x.date === n.date));
  return { put };
};

/** 1 着 1 行の表。表計算ソフトで開ける。写真は入らない。 */
export const makeCsv = (items, wears) => {
  const cell = (v) => {
    const s = String(v ?? '');
    // 「=」などで始まる文字は、表計算ソフトが計算式として動かしてしまうので、文字のまま入るようにする。
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const day = (t) => (t ? new Date(t).toLocaleDateString('ja-JP') : '');
  const head = ['名前', 'カテゴリ', '色', 'ブランド', 'サイズ', '値段', '購入年', '季節', '素材', '着た回数', '最後に着た日', 'お気に入り', '置き場所', 'メモ', '登録日', '手放した日'];
  const rows = items.map((i) => [i.name, i.category, i.color, i.brand, i.size, i.price, i.purchaseYear, i.seasons.join('・'), i.material,
    wears.get(i.id)?.count || 0, wears.get(i.id)?.last || '', i.favorite ? '○' : '', i.place, i.memo, day(i.createdAt), day(i.disposedAt)]);
  // 先頭の印（BOM）が無いと、Excel で日本語が文字化けする。
  return `\ufeff${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
};
