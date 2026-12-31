/**
 * 服・着た記録・コーデ・日ごとのメモ・考え中のものと、それを変える操作。どの画面からも useCloset() で使う。
 *
 * ⚠️ 変えるときは、必ずここの操作を通す。端末への書きこみが終わってから画面を変えるので、
 *    「画面では保存できたのに、開き直すと消えている」が起きない。
 *    失敗したときは、ここが知らせを出して false か null を返す。
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { COORDS, GONE, ITEMS, LOGS, NOTES, PHOTOS, WISHES, explainError, readAll, readPhotos, whenBlocked, write } from './db.js';
import { ymd } from './lib/date.js';
import { isEmptyNote, tidyNote } from './lib/days.js';
import { EMPTY_QUERY, isDay, tidyCoord, tidyItem, tidyLog, wearStats } from './lib/items.js';
import { askLater, tidyWish } from './lib/wishes.js';
import { useToast } from './ui/toast.jsx';

const Closet = createContext(null);
export const useCloset = () => useContext(Closet);

const newest = (a, b) => b.createdAt - a.createdAt;
const newId = () => crypto.randomUUID();

// --- カテゴリと色の候補 -------------------------------------------------------
const OPTIONS = {
  categories: { key: 'giga_closet_custom_categories', field: 'category', first: ['トップス', 'ボトムス', 'ワンピース', 'アウター', '靴', 'バッグ', 'アクセサリー', '帽子', 'その他'] },
  colors: { key: 'giga_closet_custom_colors', field: 'color', first: ['ホワイト', 'ブラック', 'グレー', 'ネイビー', 'ブルー', '水色', 'ブラウン', 'ベージュ', 'カーキ', 'グリーン', 'イエロー', 'オレンジ', 'レッド', 'ワインレッド', 'ピンク', 'パープル', 'その他'] },
};
/** はじめから入っている候補。kind は 'categories' か 'colors'。 */
export const firstOptions = (kind) => OPTIONS[kind].first;
const loadOption = ({ key, first }) => {
  // 中身がこわれていても、はじめの候補で開けるようにする（以前はここで画面が真っ白になった）。
  try {
    const list = JSON.parse(localStorage.getItem(key));
    // 前の版では、同じ名前をいくつも入れられた。残すと、消したはずの行が画面に残る。
    if (Array.isArray(list) && list.length && list.every((s) => typeof s === 'string')) return [...new Set(list)];
  } catch { /* はじめの候補を使う */ }
  return first;
};
/** この端末で、候補を 1 度も変えていないか。 */
const isFirst = (kind) => { try { return localStorage.getItem(OPTIONS[kind].key) === null; } catch { return true; } };
/** 候補をしまう。null を渡すと、はじめの候補に戻る。 */
const storeOption = (kind, list) => {
  const { key } = OPTIONS[kind];
  try { if (list) localStorage.setItem(key, JSON.stringify(list)); else localStorage.removeItem(key); return true; } catch { return false; }
};

const EMPTY = { items: [], wearLogs: [], coords: [], notes: [], wishes: [], gone: [] };

/** 今日の日付。開いたまま日付が変わっても、古い「今日」のままにしない。 */
const useToday = () => {
  const [today, setToday] = useState(() => ymd());
  useEffect(() => {
    const look = () => setToday(ymd());
    const id = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, []);
  return today;
};

// 別のタブで変えたことを、こちらにも伝える。伝えないと、古い内容のまま上書きしてしまう。
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('digital-closet') : null;

export function ClosetProvider({ children }) {
  const showToast = useToast();
  const [data, setData] = useState(EMPTY);
  const [status, setStatus] = useState('loading'); // loading | blocked | ready | failed
  const [options, setOptionState] = useState(() => ({ categories: loadOption(OPTIONS.categories), colors: loadOption(OPTIONS.colors) }));
  // 一覧の絞り込み。詳細を見て戻ってきても消えないよう、画面の外に置く。
  const [query, setQuery] = useState(EMPTY_QUERY);
  // いま足した服の ID。一覧で「ここに入りました」と見せるために使う。見せ終わったら空にする。
  const [fresh, setFresh] = useState([]);
  // いちばん新しい中身。描きなおしを待たずに、次の操作が正しい続きから始められるようにする。
  const now = useRef(data);
  const opts = useRef(options);
  opts.current = options;

  const today = useToday();

  const reload = useCallback(async () => {
    try {
      const raw = await readAll();
      const ids = new Set(raw.items.map((i) => i.id));
      now.current = {
        items: raw.items.map(tidyItem).sort(newest),
        // 端末からは ID の順で返るので、記録した順に並べ直す。もう無い服の記録（前の版が残したもの）は、数に入れない。
        wearLogs: raw.wearLogs.filter((l) => ids.has(l.itemId) && isDay(l.date)).map(tidyLog).sort((a, b) => a.createdAt - b.createdAt),
        coords: raw.coords.map(tidyCoord).sort(newest),
        notes: raw.notes.map(tidyNote),
        wishes: raw.wishes.map(tidyWish).sort(newest),
        gone: raw.gone,
      };
      setData(now.current);
      setOptionState({ categories: loadOption(OPTIONS.categories), colors: loadOption(OPTIONS.colors) });
      setStatus('ready');
    } catch (err) {
      console.error(err);
      setStatus((s) => (s === 'ready' ? s : 'failed'));
      showToast('登録した内容を読みこめませんでした。画面を開き直してください', 'error');
    }
  }, [showToast]);

  useEffect(() => { whenBlocked(() => setStatus((s) => (s === 'ready' ? s : 'blocked'))); }, []);
  // 利用者が自分のキーを入れていた頃の控えを片づける。もう使わない秘密の文字列を、端末に残さない。
  useEffect(() => {
    try { localStorage.removeItem('giga_closet_api_key'); localStorage.removeItem('giga_closet_gemini_model'); } catch { /* 使えない設定の端末 */ }
  }, []);

  const actions = useMemo(() => {
    // 操作は 1 つずつ、受けつけた順に行う。すばやく 2 回押しても、同じ記録が 2 つできない。
    let last = Promise.resolve();
    const inOrder = (fn) => (...args) => { const p = last.then(() => fn(...args)); last = p.catch(() => {}); return p; };
    const save = async (ops) => {
      try {
        return await write(ops);
      } catch (err) {
        console.error(err);
        showToast(explainError(err), 'error');
        return null;
      }
    };
    /**
     * 端末に書いてから、画面を変える。change(いまの中身, 書いた値の並び) が、新しい中身を返す。
     * できなければ false。できたら、元に戻す関数を返す（使わなくてもよい）。
     */
    const commit = async (ops, change) => {
      const done = await save(ops);
      if (!done) return false;
      // 直す相手がもう無い（ほかのタブで消した）ときは、「保存しました」と言わない。
      const edited = done.saved.filter((_, n) => ops[n][1] === 'patch');
      if (edited.length && !edited.some(Boolean) && !ops.some(([, op]) => op === 'put')) {
        showToast('もう消されているため、直せませんでした', 'error');
        await reload();
        return false;
      }
      now.current = change(now.current, done.saved);
      setData(now.current);
      channel?.postMessage('changed');
      return inOrder(async () => {
        if (!(await save(done.undo))) return false;
        await reload();
        channel?.postMessage('changed');
        return true;
      });
    };
    const find = (id) => now.current.items.find((i) => i.id === id);
    const swap = (list, changed) => { const map = new Map(changed.filter(Boolean).map((x) => [x.id, x])); return list.map((x) => map.get(x.id) || x); };
    /** 直したものには、直した時刻を付ける。ほかの端末の控えと合わせるときに、新しいほうを残すため。 */
    const touch = (x) => ({ ...x, updatedAt: Date.now() });
    // 消したものには、消した印を残す。古い控えを読みこんだときに、生き返らないように。
    const mark = (ids) => { const at = Date.now(); return ids.map((id) => ({ id, at })); };
    const addMarks = (marks) => marks.map((g) => [GONE, 'put', g]);
    const dropMarks = (ids) => ids.map((id) => [GONE, 'delete', id]);
    const withMarks = (d, marks) => [...d.gone.filter((g) => !marks.some((m) => m.id === g.id)), ...marks];
    const withoutMarks = (d, ids) => d.gone.filter((g) => !ids.includes(g.id));

    /**
     * 新しい服を足す。id と createdAt は、無ければここで付ける。返り値は足した服。失敗なら null。
     * photos … 2 枚目からの写真（data URL の並び）
     */
    const addItems = async (list) => {
      const at = Date.now();
      const more = [];
      // 並びが入れかわらないよう、先に渡されたものほど新しいことにする。
      const items = list.map(({ photos = [], ...x }, n) => {
        const item = tidyItem({ id: newId(), createdAt: at - n, updatedAt: at, disposedAt: null, ...x });
        photos.forEach((imageUrl, k) => more.push({ id: newId(), itemId: item.id, imageUrl, createdAt: at + k }));
        return item;
      });
      const ok = await commit([...items.map((i) => [ITEMS, 'put', i]), ...more.map((p) => [PHOTOS, 'put', p])], (d) => ({ ...d, items: [...items, ...d.items].sort(newest) }));
      // 空きが減ったときに、ブラウザが勝手に消す対象から外してもらう。断られても困らない。
      if (ok) { navigator.storage?.persist?.().catch(() => {}); setFresh(items.map((i) => i.id)); }
      return ok ? items : null;
    };

    /**
     * 服の一部だけを変える。patches は [{ id, 変える項目… }]。
     * 端末にあるいまの値に重ねるので、書いた項目のほかは、ほかのタブで変えていても残る。
     */
    const patchItems = (patches) => commit(
      patches.map(({ id, ...patch }) => [ITEMS, 'patch', id, (old) => tidyItem(touch({ ...old, ...patch }))]),
      (d, saved) => ({ ...d, items: swap(d.items, saved) }),
    );
    /** patch には、変える項目か、いまの服を受けとって変える項目を返す関数を渡す。 */
    const patchItem = (id, patch) => (typeof patch === 'function'
      ? commit([[ITEMS, 'patch', id, (old) => tidyItem(touch({ ...old, ...patch(old) }))]], (d, saved) => ({ ...d, items: swap(d.items, saved) }))
      : patchItems([{ id, ...patch }]));

    /** 2 枚目からの写真を入れかえる。list は [{ id?, imageUrl }]。id のあるものは、そのまま残す。 */
    const setPhotos = async (itemId, list) => {
      const at = Date.now();
      let old;
      try { old = await readPhotos(itemId); } catch (err) { showToast(explainError(err), 'error'); return false; }
      const gone = old.filter((p) => !list.some((x) => x.id === p.id)).map((p) => p.id);
      const put = list.map((p, k) => ({ id: p.id || newId(), itemId, imageUrl: p.imageUrl, createdAt: at + k }));
      const marks = mark(gone);
      return commit([...gone.map((id) => [PHOTOS, 'delete', id]), ...put.map((p) => [PHOTOS, 'put', p]), ...addMarks(marks)], (d) => ({ ...d, gone: withMarks(d, marks) }));
    };

    /**
     * 記録ごと消す。写真と着た記録も消し、コーデからも外す（2 着に満たなくなったコーデは消す）。
     * できたら、元に戻す関数を返す。
     */
    const removeItem = async (id) => {
      let photos;
      try { photos = (await readPhotos(id)).map((p) => p.id); } catch (err) { showToast(explainError(err), 'error'); return false; }
      const logs = now.current.wearLogs.filter((l) => l.itemId === id).map((l) => l.id);
      const hit = now.current.coords.filter((c) => c.itemIds.includes(id));
      // 「合わない」と答えた組は、1 着でも欠けたら消す。残りの服だけの組は、合わないと答えたわけではない。
      const goes = (c) => c.hidden || c.itemIds.length <= 2;
      const kept = hit.filter((c) => !goes(c)).map((c) => c.id);
      const coords = hit.filter(goes).map((c) => c.id);
      const marks = mark([id, ...coords]);
      return commit(
        [...kept.map((c) => [COORDS, 'patch', c, (old) => tidyCoord(touch({ ...old, itemIds: old.itemIds.filter((x) => x !== id) }))]),
          [ITEMS, 'delete', id], ...photos.map((p) => [PHOTOS, 'delete', p]), ...logs.map((l) => [LOGS, 'delete', l]),
          ...coords.map((c) => [COORDS, 'delete', c]), ...addMarks(marks)],
        (d, saved) => ({ ...d, items: d.items.filter((i) => i.id !== id), wearLogs: d.wearLogs.filter((l) => l.itemId !== id), coords: swap(d.coords, saved.slice(0, kept.length)).filter((c) => !coords.includes(c.id)), gone: withMarks(d, marks) }),
      );
    };

    /**
     * 着たこと（先の日付なら、着る予定）を記録する。その日にもう記録してある服は足さない。
     * 返り値は、足した記録。失敗なら null。
     */
    const addWears = async (ids, date) => {
      const done = new Set(now.current.wearLogs.filter((l) => l.date === date).map((l) => l.itemId));
      const logs = [...new Set(ids)].filter((id) => !done.has(id)).map((itemId) => ({ id: newId(), itemId, date, createdAt: Date.now() }));
      if (!logs.length) return [];
      // きょう着たのなら、もう手元にある。「洗濯中」などの印を外す。
      const back = date === ymd() ? logs.map((l) => l.itemId).filter((id) => find(id)?.place) : [];
      const ok = await commit(
        [...back.map((id) => [ITEMS, 'patch', id, (old) => tidyItem(touch({ ...old, place: '' }))]), ...logs.map((l) => [LOGS, 'put', l])],
        (d, saved) => ({ ...d, wearLogs: [...d.wearLogs, ...logs], items: back.length ? swap(d.items, saved.slice(0, back.length)) : d.items }),
      );
      return ok ? logs : null;
    };
    const removeWears = (logIds) => {
      const marks = mark(logIds);
      return commit([...logIds.map((id) => [LOGS, 'delete', id]), ...addMarks(marks)], (d) => ({ ...d, wearLogs: d.wearLogs.filter((l) => !logIds.includes(l.id)), gone: withMarks(d, marks) }));
    };
    const restoreWears = (logs) => {
      const ids = logs.map((l) => l.id);
      return commit([...logs.map((l) => [LOGS, 'put', l]), ...dropMarks(ids)], (d) => ({ ...d, wearLogs: [...d.wearLogs.filter((l) => !ids.includes(l.id)), ...logs], gone: withoutMarks(d, ids) }));
    };

    /** コーデと、考え中のもの。id があって端末に残っていれば、渡した項目だけを直す。無ければ新しく作る。 */
    const saver = (store, name, tidy, fresh) => async (value) => {
      const had = value.id && now.current[name].some((x) => x.id === value.id);
      const made = tidy(touch({ id: newId(), ...fresh(), ...value }));
      const op = had ? [store, 'patch', value.id, (old) => tidy(touch({ ...old, ...value }))] : [store, 'put', made];
      let result = null;
      const ok = await commit([op, ...dropMarks([made.id])], (d, [x]) => {
        result = x;
        return !x ? d : { ...d, [name]: had ? swap(d[name], [x]) : [x, ...d[name]].sort(newest), gone: withoutMarks(d, [x.id]) };
      });
      return ok ? result : null;
    };
    const remover = (store, name) => (id) => {
      const marks = mark([id]);
      return commit([[store, 'delete', id], ...addMarks(marks)], (d) => ({ ...d, [name]: d[name].filter((x) => x.id !== id), gone: withMarks(d, marks) }));
    };
    /** コーデを足す・直す。消したものを渡すと、元に戻る。返り値は保存したコーデ。失敗なら null。 */
    const saveCoord = saver(COORDS, 'coords', tidyCoord, () => ({ rating: 0, createdAt: Date.now() }));
    const removeCoord = remover(COORDS, 'coords');
    /** 考え中のものを足す・直す。返り値は保存したもの。失敗なら null。 */
    const saveWish = saver(WISHES, 'wishes', tidyWish, () => ({ createdAt: Date.now(), askAt: askLater() }));
    const removeWish = remover(WISHES, 'wishes');

    /** その日の行事・ひとこと・暑さ寒さを書く。変えるところだけを渡す。 */
    const setNote = (date, patch) => {
      const had = now.current.notes.some((n) => n.date === date);
      const op = had ? [NOTES, 'patch', date, (old) => tidyNote(touch({ ...old, ...patch, date }))] : [NOTES, 'put', tidyNote(touch({ ...patch, date }))];
      return commit([op], (d, [note]) => (note ? { ...d, notes: [...d.notes.filter((n) => n.date !== date), note] } : d));
    };

    /** カテゴリ（categories）・色（colors）の候補を、まるごと入れかえる。 */
    const setOption = (kind, list) => {
      if (!storeOption(kind, list)) { showToast('候補を保存できませんでした', 'error'); return false; }
      setOptionState((o) => ({ ...o, [kind]: list }));
      channel?.postMessage('changed');
      return true;
    };
    /** 候補の名前を変える。その名前が付いた服も、いっしょに変える。 */
    const renameOption = async (kind, from, to) => {
      const { field } = OPTIONS[kind];
      const hit = now.current.items.filter((i) => i[field] === from);
      if (hit.length && !(await patchItems(hit.map((i) => ({ id: i.id, [field]: to }))))) return false;
      return setOption(kind, [...new Set(opts.current[kind].map((x) => (x === from ? to : x)))]);
    };

    /**
     * 書き出したファイルの中身を入れる。put は、mergeBackup() が選んだもの。
     * できたら、読みこむ前に戻す関数を返す。
     */
    const importAll = async (put, { categories = [], colors = [] } = {}) => {
      const stores = [[ITEMS, put.items], [LOGS, put.wearLogs], [COORDS, put.coords], [NOTES, put.notes], [WISHES, put.wishes], [PHOTOS, put.photos]];
      const ids = new Set(stores.flatMap(([, list]) => list.map((x) => x.id)));
      const marks = now.current.gone.filter((g) => ids.has(g.id)).map((g) => g.id);
      const undo = await commit([...stores.flatMap(([store, list]) => list.map((x) => [store, 'put', x])), ...dropMarks(marks)], (d) => d);
      if (!undo) return false;
      // この端末で候補を 1 度も変えていなければ、ファイルの並びをそのまま使う。はじめの候補の後ろに足すと、
      // 新しい端末へ移したときに、並べかえた順番が変わり、消した候補も戻ってしまう。
      const lists = [['categories', categories], ['colors', colors]].filter(([, list]) => list.length)
        .map(([kind, list]) => ({ kind, list, was: opts.current[kind], first: isFirst(kind) }));
      for (const { kind, list, was, first } of lists) {
        const used = (name) => now.current.items.some((i) => i[OPTIONS[kind].field] === name);
        storeOption(kind, [...new Set(first ? [...list, ...was.filter(used)] : [...was, ...list])]);
      }
      await reload();
      // 元に戻すのは、ファイルから入った候補だけ。読みこんだあとに自分で足したものは残す。
      return async () => {
        for (const { kind, list, was, first } of lists) {
          const mine = opts.current[kind].filter((x) => !was.includes(x) && !list.includes(x));
          storeOption(kind, !first ? opts.current[kind].filter((x) => was.includes(x) || !list.includes(x)) : mine.length ? [...was, ...mine] : null);
        }
        return undo();
      };
    };
    const all = { addItems, patchItem, patchItems, setPhotos, removeItem, addWears, removeWears, restoreWears, saveCoord, removeCoord, setNote, saveWish, removeWish, setOption, renameOption, importAll };
    // 読みなおすのも、同じ列に並べる。書いている途中に読みはじめると、書きおわった画面を、読んだ古い内容で上書きしてしまう。
    return Object.fromEntries(Object.entries({ ...all, reload }).map(([k, fn]) => [k, inOrder(fn)]));
  }, [showToast, reload]);
  useEffect(() => {
    actions.reload();
    if (!channel) return undefined;
    channel.onmessage = () => actions.reload();
    return () => { channel.onmessage = null; };
  }, [actions]);

  const derived = useMemo(() => ({
    active: data.items.filter((i) => !i.disposedAt),
    disposed: data.items.filter((i) => i.disposedAt).sort((a, b) => b.disposedAt - a.disposedAt),
    byId: new Map(data.items.map((i) => [i.id, i])),
  }), [data.items]);
  const wears = useMemo(() => wearStats(data.wearLogs, data.items, today), [data.wearLogs, data.items, today]);
  const noteOf = useMemo(() => { const map = new Map(data.notes.filter((n) => !isEmptyNote(n)).map((n) => [n.date, n])); return (date) => map.get(date) || null; }, [data.notes]);

  const value = useMemo(() => ({ status, today, ...data, ...derived, wears, noteOf, ...options, query, setQuery, fresh, setFresh, ...actions }), [status, today, data, derived, wears, noteOf, options, query, fresh, actions]);
  return <Closet.Provider value={value}>{children}</Closet.Provider>;
}
