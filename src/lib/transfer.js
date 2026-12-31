/**
 * 書き出しと読みこみの画面に出す、数と言葉。ファイルの形と合わせ方は backup.js にある。
 */
import { mergeBackup } from './backup.js';
import { ymd } from './date.js';
import { isEmptyNote } from './days.js';

const KEY = { items: 'id', wearLogs: 'id', coords: 'id', photos: 'id', notes: 'date', wishes: 'id' };

/**
 * [入れ物, 名前, 単位, どれを数えるか]。大事なものから順に。
 * 画面で別の所に出るものは、分けて数える。いっしょにすると、読みこんだあとの一覧の数と合わず、減ったように見える。
 */
const KINDS = [
  ['items', '服', '着', (x) => !x.disposedAt],
  ['wearLogs', '着た記録', '件', (x, today) => x.date <= today],
  ['coords', 'コーデ', '組', (x) => !x.hidden],
  ['items', '手放した服', '着', (x) => x.disposedAt],
  ['wearLogs', '着る予定', '件', (x, today) => x.date > today],
  ['wishes', '考え中の服', '着', (x) => x.state === 'thinking'],
  ['wishes', '買うか決めた服', '着', (x) => x.state !== 'thinking'],
  ['photos', '2枚目からの写真', '枚', () => true],
  ['notes', '日ごとのメモ', '日分', () => true],
  ['coords', 'すすめない組み合わせ', '組', (x) => x.hidden],
];

/** ['服3着', '着た記録120件']。0 のものは入れない。data … { items: [...], wearLogs: [...], … }（足りないものがあってもよい） */
export const tally = (data, today = ymd()) => KINDS
  .map(([store, name, unit, test]) => [name, (data[store] || []).filter((x) => test(x, today)).length, unit])
  .filter(([, n]) => n).map(([name, n, unit]) => `${name}${n.toLocaleString()}${unit}`);
/** 知らせに入る長さにする。「服3着・着た記録120件など」 */
export const brief = (list) => `${list.slice(0, 2).join('・')}${list.length > 2 ? 'など' : ''}`;

/**
 * いくつものファイルを 1 つにまとめる。同じものが入っていたら、新しい内容のほうを残す。
 * どちらが新しいか分からないときは、あとから書き出したファイルのほうにする（選んだ順番で結果が変わらないように）。
 */
export const joinBackups = (files) => [...files].sort((a, b) => a.exportedAt - b.exportedAt).reduce((all, file) => {
  const { put } = mergeBackup(all, file, { preferFile: true });
  const next = { ...all };
  for (const [name, key] of Object.entries(KEY)) next[name] = [...new Map([...all[name], ...put[name]].map((x) => [x[key], x])).values()];
  const both = (k) => [...new Set([...all[k], ...file[k]])];
  return { ...next, categories: both('categories'), colors: both('colors'), skipped: all.skipped + file.skipped, exportedAt: Math.max(all.exportedAt, file.exportedAt) };
}, { items: [], wearLogs: [], coords: [], photos: [], notes: [], wishes: [], gone: [], categories: [], colors: [], skipped: 0, exportedAt: 0 });

const idsOf = (data) => Object.fromEntries(Object.entries(KEY).map(([k, key]) => [k, new Set(data[k].map((x) => x[key]))]));
/** 種類ごとに、test(種類, ID, そのもの) に合うものだけを残す。 */
const only = (data, test) => Object.fromEntries(Object.entries(KEY).map(([k, key]) => [k, data[k].filter((x) => test(k, x[key], x))]));
const EVERY = { preferFile: true, revive: true };

/**
 * ファイル（file）を読みこむと、いまの内容（now）の何が変わるか。
 * 返り値は、選び方（mergeBackup に渡すもの）を受けとって、次のものを返す関数。文は、どれも tally() の形。
 *   put … 書きこむもの / size … その数 / total … その文
 *   added 新しく入る・changed 新しい内容に直す・kept いまのまま
 *   unsure … どちらが新しいか分からないもの / gone … 前に消したもの
 */
export const planImport = (now, file) => {
  // 写真まで比べるので重い。いまと同じものをここで外しておき、選び直すたびに比べて待たせることのないようにする。
  const most = mergeBackup(now, file, EVERY).put;
  const left = { ...most, wearLogs: file.wearLogs, photos: file.photos };
  const pick = (choice) => mergeBackup(now, left, choice).put;
  const least = pick();
  const text = (data) => tally(data, now.today);
  const mine = idsOf(now);
  const sure = idsOf(least);
  const open = only(most, (k, id) => !sure[k].has(id));   // 選び方しだいで入るもの
  const dead = only(open, (k, id) => !mine[k].has(id));
  const deadIds = idsOf(dead);
  return ({ preferFile = false, revive = false } = {}) => {
    const put = preferFile || revive ? pick({ preferFile, revive }) : least;
    const writing = idsOf(put);
    return {
      put,
      size: Object.values(put).reduce((n, list) => n + list.length, 0),
      total: text(put),
      added: text(only(put, (k, id) => !mine[k].has(id))),
      changed: text(only(put, (k, id) => mine[k].has(id))),
      // もう消した服の記録が、前の版のファイルには残っている。ここに無いものと、空にしたメモは、「いまのまま」に数えない。
      kept: text(only(file, (k, id, x) => !writing[k].has(id) && !deadIds[k].has(id) && mine[x.itemId ? 'items' : k].has(x.itemId || id) && !(k === 'notes' && isEmptyNote(x)))),
      unsure: text(only(open, (k, id) => mine[k].has(id))),
      gone: text(dead),
    };
  };
};

/** 書き出した日（2026-12-31 の形）より後に増えたもの。['服6着', '着た記録31件'] */
export const addedSince = (date, { items, wearLogs }, today = ymd()) => {
  const later = (list) => list.filter((x) => x.createdAt && ymd(new Date(x.createdAt)) > date);
  return tally({ items: later(items), wearLogs: later(wearLogs) }, today);
};
