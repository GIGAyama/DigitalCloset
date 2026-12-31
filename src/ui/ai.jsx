import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button, Confirm, cx } from './index.jsx';

// AI の部品は、使うときに読む。はじめの表示を重くしないため。
export const loadAi = () => import('../ai.js');

// 画面で AI に頼んでいる数。うしろの読みとり（reading.jsx）は、これが 0 になるのを待ってから進む。
let using = 0;
const waiting = new Set();
const free = () => { using -= 1; if (!using) { waiting.forEach((ok) => ok()); waiting.clear(); } };
export const whenAiFree = () => (using ? new Promise((ok) => { waiting.add(ok); }) : Promise.resolve());

const watchers = new Set();
/** 画面で写真の AI を使い終わるたびに呼ばれる。返り値は、やめる関数。 */
export const onPhotoAi = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };

const SLOW_MS = 15_000;
const IDLE = { busy: false, asking: false, slow: false, text: '', error: '' };
export const OFFLINE = 'AIの準備ができませんでした。インターネットにつないで、もう一度お試しください（準備ができたあとは、圏外でも使えます）';

/** 失敗のわけを、使う人の言葉にする。 */
export const explainAi = (err) => {
  if (err?.friendly) return err.message;
  // 部品のファイルが取れなかったときの文は英語なので、そのままは出さない。
  return navigator.onLine === false || /fetch|import/i.test(err?.message || '') ? OFFLINE : 'うまくいきませんでした。もう一度お試しください';
};

/**
 * AI に頼む。準備の確認・進みぐあい・失敗・やめる を、どの画面でも同じ形にする。
 *
 *   const ai = useAi();
 *   const r = await ai.run((m) => m.askStylist({ … }));                    // 計算だけのもの
 *   const r = await ai.run((m) => m.analyzeImages(…), { photo: true });    // 写真を見るもの
 *   （asked: true … 部品を読みこむことを、押したボタンにもう書いてあるとき。確認の窓を出さない）
 *   <AiStatus ai={ai} />        … 進みぐあい・確認の窓・失敗の文を出す所。画面に 1 つ置く
 *
 * m は src/ai.js の中身。返り値は答え。やめたとき・失敗したときは undefined（文は AiStatus が出す）。
 * ai.busy … 答えを待っているか / ai.stop() … やめる / ai.clear() … 失敗の文を消す
 */
export const useAi = () => {
  const [state, setState] = useState(IDLE);
  const turn = useRef(0);
  const reply = useRef(null);
  const module = useRef(null);
  const answer = useCallback((ok) => { reply.current?.(ok); reply.current = null; }, []);
  useEffect(() => () => { turn.current += 1; answer(false); }, [answer]);

  const run = useCallback(async (job, { photo = false, asked = false } = {}) => {
    turn.current += 1;
    const mine = turn.current;
    const show = (patch) => { if (turn.current === mine) setState((s) => ({ ...s, ...patch })); };
    let timer = 0;
    let off = () => {};
    setState({ ...IDLE, busy: true });
    using += 1;
    try {
      const m = await loadAi();
      module.current = m;
      const ready = !photo || asked || await m.isAiReady();
      // ここまでの間に、画面を離れたか、「やめる」を押した。窓を出しても答える人がいないので、いつまでも待つことになる。
      if (turn.current !== mine) return undefined;
      if (!ready) {
        if (navigator.onLine === false) throw Object.assign(new Error(OFFLINE), { friendly: true });
        show({ asking: true });
        const ok = await new Promise((resolve) => { reply.current = resolve; });
        show({ asking: false });
        if (!ok) return undefined;
      }
      const wait = () => { clearTimeout(timer); timer = setTimeout(() => show({ slow: true }), SLOW_MS); };
      off = m.onAiProgress((text) => { show({ text, slow: false }); wait(); });
      wait();
      const result = await job(m);
      if (photo) watchers.forEach((fn) => fn());
      return turn.current === mine ? result : undefined;
    } catch (err) {
      if (turn.current === mine) { console.error(err); show({ error: explainAi(err) }); }
      return undefined;
    } finally {
      clearTimeout(timer);
      off();
      free();
      if (turn.current === mine) setState((s) => ({ ...IDLE, error: s.error }));
    }
  }, []);
  const stop = useCallback(() => { turn.current += 1; answer(false); module.current?.cancelAi(); setState(IDLE); }, [answer]);
  const clear = useCallback(() => setState((s) => (s.error ? { ...s, error: '' } : s)), []);
  return { ...state, run, stop, clear, answer };
};

/** はじめの 1 回だけ、AI の部品を読みこんでよいかを聞く窓。\u2060 は見えない字で、「約／50MB」「Wi-／Fi」と、そこで折り返さないように入れる。 */
export const AskDownload = ({ open, onAnswer }) => (
  <Confirm open={open} title="AIの準備をします" confirmText="読みこむ" cancelText="いまはやめる" onConfirm={() => onAnswer(true)} onCancel={() => onAnswer(false)}
    message={'はじめの1回だけ、AIの部品（約\u206050MB）を読みこみます。Wi-\u2060Fiのある所がおすすめです。\n\n写真は、この端末の中だけで調べます。外へは送りません。'} />
);

/** AI の進みぐあいと、失敗の文。useAi() を使う画面に置く。label は、文がまだ無いときに出す。 */
export function AiStatus({ ai, label = '考えています…', className }) {
  const text = ai.text || label;
  return (
    <div className={cx('empty:hidden', className)}>
      <AskDownload open={Boolean(ai.asking)} onAnswer={ai.answer} />
      {ai.busy && !ai.asking && (
        <div className="flex items-center gap-3 pl-4 pr-3 py-3 rounded-2xl bg-blue-50 text-blue-900 fc-outline">
          <Loader2 size={20} className="animate-spin shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold" aria-hidden="true">{text}</p>
            {/* 文は写真 1 枚ごとに入れかわり、数も動く。そのまま読み上げると鳴りやまないので、読みこみか、考えているところかだけを伝える。 */}
            <p role="status" className="sr-only">{/^AIを読みこんで/.test(text) ? 'AIを読みこんでいます（はじめの1回だけ）' : label}</p>
            {ai.slow && <p className="text-xs mt-0.5 leading-relaxed">時間がかかっています。通信が止まっているときは、いったんやめて、もう一度お試しください。</p>}
          </div>
          <Button size="sm" kind="line" onClick={ai.stop}>やめる</Button>
        </div>
      )}
      {ai.error && (
        <p role="alert" className="flex items-start gap-2 p-4 rounded-2xl bg-red-50 text-red-800 text-sm leading-relaxed fc-outline">
          <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" /><span>{ai.error}</span>
        </p>
      )}
    </div>
  );
}
