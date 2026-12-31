/**
 * 服・着用記録・コーデなどを、この端末のブラウザの中（IndexedDB）に置く。
 *
 * ⚠️ GigaClosetDB の名前・形・版は、使っている人の端末にもう在るものなので、変えないこと。
 *    版を上げると、圏外で前の版の画面が開いたときに中身を読めず、「全 0 件」に見える。
 *    前の版の画面が別のタブで開いたままだと、新しい画面のほうも開けない。
 *    あとから足した置き場所は、別のデータベース（GigaClosetMore）に入れる。
 */
import { tidyNote } from './lib/days.js';
import { tidyCoord, tidyItem } from './lib/items.js';
import { tidyWish } from './lib/wishes.js';

const MAIN = {
  name: 'GigaClosetDB', version: 2,
  stores: { items: ['id'], wear_logs: ['id', 'date', 'itemId'], coordinates: ['id'] },   // [鍵, 索引…]
};
const MORE = {
  name: 'GigaClosetMore', version: 1,
  stores: { item_photos: ['id', 'itemId'], day_notes: ['date'], wishes: ['id'], deleted: ['id'] },
};
export const ITEMS = 'items';            // 服
export const LOGS = 'wear_logs';         // 着た記録 { id, itemId, date }。先の日付のものは「着る予定」
export const COORDS = 'coordinates';     // コーデ
export const PHOTOS = 'item_photos';     // 服の 2 枚目からの写真 { id, itemId, imageUrl, createdAt }
export const NOTES = 'day_notes';        // その日の行事とひとこと { date, events, feel, memo, updatedAt }
export const WISHES = 'wishes';          // 買うかどうか考え中のもの
export const GONE = 'deleted';           // 消したものの印 { id, at }。古い控えを読みこんでも、生き返らないように

// 前の版が書いた値には、項目が足りないものや、価格が文字のものがある。形をそろえてから直す。
const SHAPE = { [ITEMS]: tidyItem, [COORDS]: tidyCoord, [NOTES]: tidyNote, [WISHES]: tidyWish };

let onBlocked = () => {};
/** ほかのタブが古い版のまま開いていて、データベースを開けないときに呼ばれる。 */
export const whenBlocked = (fn) => { onBlocked = fn; };

const connect = (base, version) => new Promise((resolve, reject) => {
  const request = indexedDB.open(base.name, version);
  request.onupgradeneeded = () => {
    const db = request.result;
    for (const [name, [keyPath, ...indexes]] of Object.entries(base.stores)) {
      if (db.objectStoreNames.contains(name)) continue;
      const store = db.createObjectStore(name, { keyPath });
      indexes.forEach((key) => store.createIndex(key, key, { unique: false }));
    }
  };
  // ほかのタブが閉じられれば、そのまま続きが始まる。
  request.onblocked = () => onBlocked();
  request.onsuccess = () => {
    const db = request.result;
    // 別のタブが新しい版で開こうとしたら、ゆずる。閉じないと相手がいつまでも開けない。
    db.onversionchange = () => { db.close(); base.opening = null; };
    db.onclose = () => { base.opening = null; };
    resolve(db);
  };
  request.onerror = () => reject(request.error);
});

const open = (base) => {
  base.opening ||= connect(base, base.version)
    // もっと新しい版の画面が、先に版を上げていた。版を決めずに開けば、服は読める。
    .catch((err) => { if (err?.name === 'VersionError') return connect(base); throw err; })
    .catch((err) => { base.opening = null; throw err; });
  return base.opening;
};

/**
 * 1 つの取引（トランザクション）の中で work を行う。
 * ⚠️ 個々の書きこみの成功ではなく、取引の完了（oncomplete）まで待つ。
 *    空きが足りないときは完了のところで失敗するので、待たないと「保存しました」と出したのに
 *    残っていない、ということが起きる。
 */
const run = async (base, stores, mode, work, again = true) => {
  const db = await open(base);
  let tx;
  try {
    tx = db.transaction(stores, mode);
  } catch (err) {
    // iPhone はしばらく裏に回すと、つながりを勝手に切る。1 度だけつなぎ直す。
    if (!again) throw err;
    base.opening = null;
    return run(base, stores, mode, work, false);
  }
  return new Promise((resolve, reject) => {
    const result = work(tx);
    tx.oncomplete = () => resolve(result());
    // Safari は、1 件の失敗を先に知らせる。そのとき取引のほうの error は、まだ空のまま。
    tx.onerror = (e) => reject(e.target.error || tx.error);
    tx.onabort = () => reject(tx.error || new Error('保存が途中で止まりました'));
  });
};

const all = (base, names) => run(base, names, 'readonly', (tx) => { const list = names.map((s) => tx.objectStore(s).getAll()); return () => list.map((r) => r.result); });

/** 2 枚目からの写真をのぞいて、ぜんぶ読む。写真は重いので、要るときに readPhotos で読む。 */
export const readAll = async () => {
  const [[items, wearLogs, coords], [notes, wishes, gone]] = await Promise.all([all(MAIN, [ITEMS, LOGS, COORDS]), all(MORE, [NOTES, WISHES, GONE])]);
  return { items, wearLogs, coords, notes, wishes, gone };
};
export const readPhotos = (itemId) => run(MORE, [PHOTOS], 'readonly', (tx) => { const r = tx.objectStore(PHOTOS).index('itemId').getAll(itemId); return () => r.result.sort((a, b) => a.createdAt - b.createdAt); });
export const readAllPhotos = async () => (await all(MORE, [PHOTOS]))[0];

/**
 * 直したところだけを、前の値に戻す関数を作る。old … 直す前 / next … 直したあと
 * 前の値を丸ごと書きもどすと、そのあとに変えた別の項目（お気に入りなど）まで、だまって消える。
 */
export const backTo = (old, next) => {
  const changed = [...new Set([...Object.keys(old), ...Object.keys(next)])]
    .filter((k) => k !== 'updatedAt' && JSON.stringify(old[k]) !== JSON.stringify(next[k]));
  return (now) => {
    const back = { ...now };
    // そのあとに直していなければ、直した日時も戻す。残すと、同じファイルを読みこみなおしたとき、どちらが新しいか分からなくなる。
    const keys = now.updatedAt === next.updatedAt ? [...changed, 'updatedAt'] : changed;
    for (const k of keys) if (k in old) back[k] = old[k]; else delete back[k];
    return back;
  };
};

/** 1 つのデータベースに書く。前の値も読んでおき、元に戻すための操作（undo）を作る。 */
const put = (base, ops) => run(base, [...new Set(ops.map(([store]) => store))], 'readwrite', (tx) => {
  const undo = [];
  const saved = [];
  ops.forEach(([name, op, value, change], n) => {
    const store = tx.objectStore(name);
    const key = op === 'put' ? value[store.keyPath] : value;
    const before = store.get(key);
    before.onsuccess = () => {
      const old = before.result && (SHAPE[name]?.(before.result) ?? before.result);
      const next = op === 'patch' ? old && change(old) : op === 'put' ? value : undefined;
      if (op === 'delete') store.delete(key); else if (next) store.put(next);
      saved[n] = next || null;
      if (!old && !next) return;
      undo.unshift(!next ? [name, 'put', old] : old ? [name, 'patch', key, backTo(old, next)] : [name, 'delete', key]);
    };
  });
  return () => ({ undo, saved });
});

/**
 * まとめて書く。ops は、次のものの並び。
 *   [置き場所, 'put', 値] / [置き場所, 'delete', ID]
 *   [置き場所, 'patch', ID, (いまの値) => 新しい値]  … もう無ければ何もしない。いまの値は、形をそろえて渡す
 * ぜんぶ書けたときだけ残る。途中で失敗したら、1 つも書かれなかったことになる。
 *
 * ⚠️ 直すときは patch を使う。画面が持っている古い内容を丸ごと書くと、
 *    ほかのタブで変えたところを消してしまう。
 *
 * 返り値は { undo: 元に戻すための ops, saved: ops と同じ並びの、書いた値（消したもの・無かったものは null） }。
 */
export const write = async (ops) => {
  const inMain = ([store]) => store in MAIN.stores;
  const [main, more] = [ops.filter(inMain), ops.filter((op) => !inMain(op))];
  const second = more.length ? await put(MORE, more) : { undo: [], saved: [] };
  let first = { undo: [], saved: [] };
  try {
    if (main.length) first = await put(MAIN, main);
  } catch (err) {
    // 2 つのデータベースは 1 つの取引にできない。片方だけ残らないよう、先に書いたほうを戻す。
    if (second.undo.length) await put(MORE, second.undo).catch(() => {});
    throw err;
  }
  const [a, b] = [first.saved[Symbol.iterator](), second.saved[Symbol.iterator]()];
  return { undo: [...first.undo, ...second.undo], saved: ops.map((op) => (inMain(op) ? a : b).next().value) };
};

/** 保存に失敗したわけを、使う人の言葉にする。 */
export const explainError = (err) => (err?.name === 'QuotaExceededError'
  ? '端末の空きが足りないため、保存できませんでした。使っていないアプリや写真を消してから、もう一度お試しください'
  : '保存できませんでした。画面を開き直して、もう一度お試しください');
