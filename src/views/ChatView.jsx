import React, { useCallback, useEffect, useRef, useState } from 'react';
import { History, Lock, Plus, RotateCcw } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { noteForAi } from '../lib/deciding.js';
import { seasonNow } from '../lib/items.js';
import { historyOf, lacksClothes, nextAsks } from '../lib/talk.js';
import { useKept, useNav } from '../nav.jsx';
import { usePhotoInput } from '../ui/PhotoInput.jsx';
import { PhotoViewer } from '../ui/PhotoViewer.jsx';
import { AiStatus, explainAi, loadAi, useAi } from '../ui/ai.jsx';
import { leave } from '../ui/inbox.js';
import { Button, cx } from '../ui/index.jsx';
import { shield } from '../ui/press.js';
import { useAnnounce, useToast } from '../ui/toast.jsx';
import { forecastOn } from '../weather/store.js';
import { Asks } from './chat/Asks.jsx';
import { Composer } from './chat/Composer.jsx';
import { Intro, Side } from './chat/Intro.jsx';
import { Tabs } from './chat/Tabs.jsx';
import { Turn } from './chat/Turn.jsx';
import { MODES } from './chat/modes.js';

const JOBS = {
  ask: (m, { text, photo }, turns, closet) => m.askChat({ question: text, image: photo?.image || null, history: historyOf(turns), closet, forecastOn }),
  stopper: (m, { text, photo }, turns, closet) => m.askStopper({ image: photo.image, source: photo.source, note: noteForAi(text), closet }),
  reverse: (m, { text, photo }, turns, closet) => m.askReverse({ image: photo.image, note: text, closet }),
};
const FAILED = 'うまくいきませんでした';
const NOTHING = { itemIds: [], missing: [], reason: 'まだ服が登録されていません。服を登録すると、写真のコーデを手持ちの服でまねできます。' };
// はじめの文と、聞き方の例。AI の部品といっしょに届く。
// 一度読んだら取っておく。戻ってきた画面であとから出ると、上がのびて、見ていた所がずれる。
let known = null;
// さっきの話（使い方ごと）。画面を閉じて開き直したときに、続きへ戻れるようにする。アプリを閉じると消える。
let past = {};
const onTouch = () => matchMedia('(pointer: coarse)').matches;
const moving = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** AI相談室。相談する・買うか迷う・写真をまねする の 3 つを、使い方ごとに別の話として続ける。 */
export default function ChatView({ mode: first }) {
  const closet = useCloset();
  const { go, scroller } = useNav();
  const showToast = useToast();
  const say = useAnnounce();
  const ai = useAi();
  const [mode, setMode] = useKept('mode', MODES[first] ? first : 'ask');
  const [talks, setTalks] = useKept('talks', { ask: [], stopper: [], reverse: [] });
  // 送る前の写真は、使い方を変えても残す（そのまま「買うか迷う」でも使える）。文は意味が変わるので、使い方ごとに分ける。
  const [photo, setPhoto] = useKept('photo', null);
  const [texts, setTexts] = useKept('texts', { ask: '', stopper: '', reverse: '' });
  const [asking, setAsking] = useState('');     // 答えを待っている質問の ID
  const [aim, setAim] = useState(null);         // 次に見せる答え { id, focus, now }。id が無ければ、画面のはじめ
  const [viewing, setViewing] = useState(null); // 大きく見ている写真 { src, alt }
  const closeView = useCallback(() => setViewing(null), []);
  const [words, setWords] = useState(known);
  const [earlier, setEarlier] = useState(past);
  const halted = useRef(false);
  const left = useRef(false);
  const notice = useRef(null);
  const shown = useRef(mode);
  shown.current = mode;
  const field = useRef(null);
  const pick = useRef(null);
  const turns = talks[mode];
  const last = turns[turns.length - 1];

  useEffect(() => {
    if (known) return undefined;
    let alive = true;
    // 読めなくても、質問はできる（そのときに、わけを知らせる）。
    loadAi().then(({ GREETING, EXAMPLES }) => { known = { GREETING, EXAMPLES }; if (alive) setWords(known); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // 知らせの「元に戻す」「見る」は、この画面があるうちだけ働く。離れるときに、いっしょに消す。
  useEffect(() => { left.current = false; return () => { left.current = true; notice.current?.(); }; }, []);
  const tell = (text, label, run) => { if (!left.current) notice.current = showToast(text, 'success', { action: { label, run } }); };

  useEffect(() => { past = { ...past, ...Object.fromEntries(Object.entries(talks).filter(([, list]) => list.length)) }; }, [talks]);

  // 送ったら、質問と、待っている印が見える所まで送る。
  const waiting = Boolean(asking) && ai.busy && !ai.asking;
  useEffect(() => {
    if (waiting) scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: moving() });
  }, [waiting, scroller]);
  // 進みぐあいの文が長くなって折り返しても、下の帯に隠れないようにする。読み返しに上へ戻っているときは、動かさない。
  useEffect(() => {
    const m = scroller.current;
    if (waiting && m && m.scrollHeight - m.scrollTop - m.clientHeight < 96) m.scrollTop = m.scrollHeight;
  }, [waiting, ai.text, scroller]);
  // 答えが来たら、そのはじめまで送る。
  useEffect(() => {
    if (!aim) return;
    const el = document.getElementById(`reply-${aim.id}`);
    if (el) el.scrollIntoView({ block: 'start', behavior: aim.now ? 'auto' : moving() }); else scroller.current?.scrollTo({ top: 0 });
    // 答えを待つ間に、次の質問を書きはじめていたら、そのまま書けるようにする。
    if (aim.focus && !document.activeElement?.matches('textarea, input')) el?.focus({ preventScroll: true });
  }, [aim, scroller]);

  const photos = usePhotoInput({
    onPhotos: ([added]) => {
      setPhoto(added);
      say('写真を付けました');
      // 指で使う端末では、書く欄に移すとキーボードが出て、付けた写真が隠れる。
      setTimeout(() => (onTouch() ? pick.current?.querySelector('[data-run]') : field.current)?.focus({ preventScroll: true }));
    },
  });

  const update = (k, change) => setTalks((all) => ({ ...all, [k]: change(all[k]) }));
  const write = (text) => setTexts((all) => ({ ...all, [mode]: text }));

  const answerTo = async (k, ask, before) => {
    // 手持ちが無いと組めない。大きな部品を読みこんでから断ることがないよう、先に伝える。
    if (k === 'reverse' && !closet.active.length) return { reply: NOTHING };
    halted.current = false;
    const got = await ai.run(async (m) => {
      try {
        return { reply: await JOBS[k](m, ask, before, closet) };
      } catch (err) {
        if (err?.code === 'stopped') throw err;
        // 「服の写真が見つかりませんでした」などは、写真を変えれば済むこと。不具合の記録には残さない。
        if (!err?.friendly) console.error(err);
        return { error: explainAi(err) };
      }
    }, { photo: Boolean(ask.photo) });
    return got || (halted.current ? { halted: true } : { error: FAILED });
  };

  /** 聞く。tapped … 書かずに押して聞いたか。押したボタンは消えることがあるので、答えにフォーカスを移す。 */
  const send = async (k, ask, { tapped = true, before = talks[k] } = {}) => {
    if (asking) { showToast('いまの答えを待っています。出てから、もう一度押してください'); return false; }
    const id = crypto.randomUUID();
    update(k, () => [...before, { id, ask }]);
    setAsking(id);
    const got = await answerTo(k, ask, before);
    update(k, (list) => list.map((t) => (t.id === id ? { ...t, ...got } : t)));
    setAsking('');
    if (shown.current === k) setAim({ id, focus: tapped });
    else tell(`「${MODES[k].name}」の答えが出ました`, '見る', () => { setMode(k); setAim({ id, focus: true, now: true }); });
    return true;
  };
  const submit = () => {
    const ask = { text: texts[mode].trim(), photo };
    if (!ask.text && !ask.photo) { field.current?.focus(); say('聞きたいことを書いてください'); return; }
    if (asking) { showToast('いまの答えを待っています。出てから、もう一度押してください'); return; }
    write('');
    setPhoto(null);
    // 欄は空になる。続けて 2 回押した 2 回目を「空のまま送った」とみなすと、しまったキーボードがまた出る。
    shield();
    // 指で使う端末では、キーボードをしまって、答えを広く見せる。
    const touch = onTouch();
    if (touch) document.activeElement?.blur?.();
    send(mode, ask, { tapped: touch || mode !== 'ask' });
  };
  const ask = (text) => send('ask', { text, photo: null });
  const without = (turn) => turns.filter((t) => t.id !== turn.id);
  const retry = (turn) => send(mode, turn.ask, { before: without(turn) });
  const rewrite = (turn, swap) => {
    update(mode, () => without(turn));
    write(turn.ask.text);
    setPhoto(turn.ask.photo);
    if (swap) photos.choose(); else setTimeout(() => field.current?.focus());
  };

  const change = (k) => {
    setMode(k);
    setAim({ id: talks[k][talks[k].length - 1]?.id, now: true });
  };
  // 右の「ほかの使い方」は、選んだものが消えて並びが変わる。フォーカスを、上の切りかえへ移しておく。
  const turnTo = (k) => { change(k); document.getElementById(`tab-${k}`)?.focus({ preventScroll: true }); };
  const restart = () => {
    update(mode, () => []);
    past = { ...past, [mode]: [] };
    setEarlier(past);
    tell('話をはじめからにしました', '元に戻す', () => update(mode, (list) => [...turns, ...list]));
    document.getElementById(`tab-${mode}`)?.focus();
  };
  const stop = () => { halted.current = true; ai.stop(); };
  /** 答えの写真を、別の使い方で使う。 */
  const carry = (k) => { setPhoto(last.ask.photo); change(k); setTimeout(() => pick.current?.querySelector('[data-run]')?.focus({ preventScroll: true })); };

  const next = !asking && last?.reply && mode === 'ask' && !last.ask.photo && words
    ? (last.reply.unsure ? words.EXAMPLES : nextAsks({ question: last.ask.text, reply: last.reply, asked: turns.map((t) => t.ask.text), items: closet.active, season: seasonNow() })) : [];
  const width = 'mx-auto w-full max-w-3xl xl:max-w-[67rem]';
  // 待っている間に使い方を変えたときは、どの答えを待っているのかを書く。
  const elsewhere = asking && !turns.some((t) => t.id === asking) && Object.keys(MODES).find((k) => talks[k].some((t) => t.id === asking));
  const status = { ...ai, error: '', stop, ...(elsewhere && { text: `「${MODES[elsewhere].name}」の答えを待っています…` }), answer: (ok) => { if (!ok) halted.current = true; ai.answer(ok); } };
  const resume = () => { update(mode, () => earlier[mode]); setAim({ id: earlier[mode][earlier[mode].length - 1].id, focus: true, now: true }); };

  return (
    <div className="min-h-full flex flex-col">
      {photos.inputs}
      <div className="sticky top-0 z-20 [@media(max-height:480px)]:static px-4 sm:px-6 py-2 bg-white border-b border-gray-200">
        <div className={cx(width, 'xl:pr-[19rem]')}><Tabs mode={mode} onChange={change} /></div>
      </div>
      <div role="tabpanel" id="talk" aria-labelledby={`tab-${mode}`} className="flex-1 flex flex-col">
        {/* Tab キーで進んだとき、下の帯や上の切りかえの裏に、選んだボタンが隠れないようにする。 */}
        <div className="page-body flex-1 p-4 sm:px-6 [&_button]:scroll-mt-24 [&_button]:scroll-mb-40">
          <div className={cx(width, 'xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-8')}>
            <div key={mode} className="min-w-0 space-y-5 animate-in fade-in">
              <p className="flex items-start gap-1.5 text-xs text-gray-600 leading-relaxed"><Lock size={14} className="shrink-0 mt-0.5" aria-hidden="true" /><span><span className="inline-block">この端末の中だけで考えます。</span><span className="inline-block">写真も文も、外へは送りません。</span></span></p>
              {!turns.length && earlier[mode]?.length > 0 && <Button size="sm" kind="line" icon={History} onClick={resume}>さっきの話の続きを見る</Button>}
              <Intro mode={mode} words={words} onAsk={ask} onPhoto={photos.choose} />
              <div role="log" aria-live="polite" aria-label="話の並び" className="space-y-6 empty:hidden">
                {turns.map((t) => (
                  <Turn key={t.id} mode={mode} turn={t} waiting={t.id === asking} error={t === last && t.error === FAILED ? ai.error : ''} onView={setViewing} onRetry={() => retry(t)} onRewrite={(swap) => rewrite(t, swap)} />
                ))}
              </div>
              <AiStatus ai={status} label={last?.ask.photo ? '写真を見ています…' : '考えています…'} className="animate-in fade-in" />
              {next.length > 0 && <Asks label={last.reply.unsure ? '聞き方の例' : '続けて聞く'} list={next} onAsk={ask} />}
              {!asking && last?.reply && mode === 'ask' && last.ask.photo && (
                <section aria-label="この写真で">
                  <p className="text-xs font-bold text-gray-700 mb-2" aria-hidden="true">この写真で</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" kind="line" icon={MODES.stopper.icon} onClick={() => carry('stopper')}>買うか迷う</Button>
                    <Button size="sm" kind="line" icon={MODES.reverse.icon} onClick={() => carry('reverse')}>まねする</Button>
                    <Button size="sm" kind="line" icon={Plus} data-nav="add-photo" onClick={() => { leave([last.ask.photo.source]); go({ view: 'add' }); }}>登録する</Button>
                  </div>
                </section>
              )}
              {turns.length > 0 && !asking && (
                <div className="flex flex-wrap items-center gap-3">
                  {last.reply && (!closet.active.length || (mode === 'ask' && lacksClothes(last.reply))) && <Button kind={closet.active.length ? 'line' : 'main'} icon={Plus} data-nav="add" onClick={() => go({ view: 'add' })}>服を登録する</Button>}
                  <Button size="sm" kind="line" icon={RotateCcw} onClick={restart}>話をはじめから</Button>
                </div>
              )}
            </div>
            <Side mode={mode} words={words} started={turns.length > 0} onAsk={ask} onMode={turnTo} />
          </div>
        </div>
        <div className="action-bar sticky bottom-0 z-20 px-4 sm:px-6 bg-white border-t border-gray-200">
          <div className={cx(width, 'xl:pr-[19rem]')}><Composer mode={mode} text={texts[mode]} photo={photo} onText={write} onDrop={() => setPhoto(null)} photos={photos} busy={Boolean(asking)} started={turns.length > 0} onSend={submit} pick={pick} field={field} /></div>
        </div>
      </div>
      <PhotoViewer src={viewing?.src} alt={viewing?.alt || ''} onClose={closeView} />
    </div>
  );
}
