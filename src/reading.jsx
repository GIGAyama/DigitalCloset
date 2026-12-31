/**
 * まとめて登録した服の写真を、うしろで 1 着ずつ読む。
 *
 * 写真を選んだら、すぐに登録を終える（todo: 'read'）。読みとりはその後ろで進むので、待たなくてよい。
 * 途中でアプリを閉じても、次に開いたときに続きから読む。読み終わった服は、確かめ待ち（todo: 'check'）になる。
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useCloset } from './closet.jsx';
import { fillBlank } from './lib/items.js';
import { AskDownload, OFFLINE, explainAi, loadAi, onPhotoAi, whenAiFree } from './ui/ai.jsx';

const REST = 5_000;   // 画面で AI を使い終わってから、下調べを始めるまで。続けて使う人のじゃまをしない

const Reading = createContext(null);
/**
 * { state, left, now, error, start(), pause(), give(id, photos) }
 *   state … 'idle' 何もしていない / 'reading' 読んでいる / 'wait' 読む服が残っているが、止まっている
 *   left  … まだ読んでいない服の数 / now … いま読んでいる服の ID / error … 止まったわけ
 *   start() … 読みはじめる。AI の部品がまだ無ければ、読みこんでよいかを先に聞く（窓は、ここが出す）
 *   give(id, photos) … 選んだ写真を渡しておく。[{ image 縮めた写真, source 縮める前のファイル }]。小さな字も読め、
 *                      いっしょに選んだ商品ページや品質表示も合わせて読める（アプリを閉じるまで）
 */
export const useReading = () => useContext(Reading);

export function ReadingProvider({ children }) {
  const closet = useCloset();
  const latest = useRef(closet);
  latest.current = closet;
  const [now, setNow] = useState('');
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const running = useRef(false);
  const wanted = useRef(false);
  const given = useRef(new Map());
  const left = useMemo(() => closet.active.filter((i) => i.todo === 'read').length, [closet.active]);

  /**
   * 下調べ。まだ見ていない服の写真を、続けて見ておく。「買うか迷う」と「写真をまねする」は手持ちをぜんぶ見くらべるので、
   * これが無いと、お店ではじめて使ったときに何十秒も待たせる（56 着で 17 秒）。
   * 写真の AI を使ったあとにだけ行う。部品（約 50MB）がまだ端末に無いときは、何もしない。
   */
  const round = useRef(0);
  const lookAhead = useCallback(async () => {
    round.current += 1;
    const mine = round.current;
    const go = async () => { await whenAiFree(); return mine === round.current && !running.current && !document.hidden; };
    await new Promise((r) => { setTimeout(r, REST); });
    try {
      const m = await loadAi();
      if ((await m.isAiReady()) && (await go())) await m.lookAhead(latest.current.active, go);
    } catch { /* 途中で止められた。次に使ったときに続ける */ }
  }, []);
  useEffect(() => { const off = onPhotoAi(lookAhead); return () => { off(); round.current += 1; }; }, [lookAhead]);

  const read = useCallback(async () => {
    wanted.current = true;
    if (running.current) return;
    running.current = true;
    setError('');
    setNow('…');
    try {
      const m = await loadAi();
      while (wanted.current) {
        const { active, categories, colors, patchItem } = latest.current;
        const item = active.filter((i) => i.todo === 'read').pop();   // 登録した順に
        if (!item) break;
        // 画面で AI を使っている人を待たせない。
        await whenAiFree();
        if (!wanted.current) break;
        setNow(item.id);
        let result = null;
        try {
          const list = given.current.get(item.id) || [{ image: item.imageUrl, source: item.imageUrl }];
          result = await m.analyzeImages(list.map((p) => p.image), list.map((p) => p.source), categories, colors);
          // 切り抜きと見た結果は、一覧の写真のものだけを使う。ほかの写真のものを、一覧の写真に付けない。
          if (list[result.main]?.image !== item.imageUrl) Object.assign(result, { image: null, look: null });
        } catch (err) {
          if (err?.code === 'stopped') continue;          // 画面の「やめる」で AI が止まった。もう 1 度読む
          if (err?.code !== 'bad_image') throw err;
        }
        // 読んでいる間に消された服は、とばす。書こうとして止まると、残りの服が読まれないままになる。
        const erased = () => !latest.current.byId.has(item.id);
        if (erased()) continue;
        // 確かめる画面は、服が「確かめ待ち」になるとすぐ、見た結果から候補を出す。先に書き終えておく。
        if (result?.look) await m.saveLook({ ...item, imageUrl: result.image || item.imageUrl }, result.look);
        // 読んでいる間に自分で直した服には、手を出さない。
        const ok = await patchItem(item.id, (cur) => (cur.todo !== 'read' ? {} : { ...(result && fillBlank(cur, result.data).next), ...(result?.image && cur.imageUrl === item.imageUrl && { imageUrl: result.image }), todo: 'check' }));
        if (!ok && erased()) continue;
        if (!ok) throw Object.assign(new Error('読みとった内容を保存できませんでした'), { friendly: true });
        given.current.delete(item.id);
        // 画面の描きなおしを待ってから、次へ進む。
        await new Promise((r) => { setTimeout(r, 30); });
      }
    } catch (err) {
      console.error(err);
      setError(explainAi(err));
    } finally {
      running.current = false;
      wanted.current = false;
      setNow('');
      lookAhead();
    }
  }, [lookAhead]);
  const start = useCallback(async () => {
    try {
      const m = await loadAi();
      if (await m.isAiReady()) { read(); return; }
      if (navigator.onLine === false) setError(OFFLINE); else setAsking(true);
    } catch (err) { setError(explainAi(err)); }
  }, [read]);
  const reply = (ok) => { setAsking(false); if (ok) read(); };
  const pause = useCallback(() => { wanted.current = false; }, []);
  const give = useCallback((id, photos) => { given.current.set(id, photos); }, []);

  // 前に読み残した服があれば、続きを読む。AI の部品がまだ無いときは、押してもらうまで始めない。
  const ready = closet.status === 'ready';
  useEffect(() => {
    if (!ready || !latest.current.active.some((i) => i.todo === 'read')) return;
    loadAi().then(async (m) => { if (await m.isAiReady()) read(); }).catch(() => {});
  }, [ready, read]);

  const value = useMemo(() => ({ state: now ? 'reading' : left ? 'wait' : 'idle', left, now, error, start, pause, give }), [now, left, error, start, pause, give]);
  return <Reading.Provider value={value}>{children}<AskDownload open={asking} onAnswer={reply} /></Reading.Provider>;
}
