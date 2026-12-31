import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, RefreshCw, Sparkles } from 'lucide-react';
import { useKept, useNav } from '../nav.jsx';
import { AiStatus } from '../ui/ai.jsx';
import { Button, Page, cx } from '../ui/index.jsx';
import { NeedItems } from '../ui/NeedItems.jsx';
import { OutfitCard } from '../ui/OutfitCard.jsx';
import { shield } from '../ui/press.js';
import { requestText } from '../ui/Situation.jsx';
import { useAnnounce } from '../ui/toast.jsx';
import { CondSummary, Conditions } from './coord/Conditions.jsx';
import { Heard, Note } from './coord/Heard.jsx';
import { WhyNone } from './coord/WhyNone.jsx';
import { useStylist } from './coord/useStylist.js';

const NO_MORE = 'ほかの組み合わせは、もうありません';

/** AIスタイリスト。条件を伝えると、手持ちの服からコーデを 3 つずつ選ぶ。base … 主役にする服の ID */
export default function StylistView({ base }) {
  const { ai, cond, change, think, page, shown, from, next, prev, hasPrev, replace } = useStylist(base);
  const { scroller } = useNav();
  const say = useAnnounce();
  const [folded, setFolded] = useKept('folded', false);   // せまい画面で、条件を 1 行に畳んでいるか
  const [jump, setJump] = useState(0);
  const form = useRef(null);
  const head = useRef(null);

  // 答えが描かれてから、その見出しへ送る。
  useEffect(() => {
    if (!jump) return;
    shield();
    scroller.current?.scrollTo({ top: 0 });
    head.current?.focus({ preventScroll: true });
  }, [jump, scroller]);
  const reveal = () => setJump((n) => n + 1);
  // 「合わない」と「ほかの案を見る」は、押したあとにボタンごと消えることがある。消えた所の続きへ、フォーカスを移す。
  const cards = useRef(null);
  const tail = useRef(null);
  const [spot, setSpot] = useState(null);   // { n } n 番めの案があった所 / { end } おしまいの文
  useEffect(() => {
    if (!spot) return;
    shield();
    const place = spot.end ? tail.current : cards.current?.children[spot.n] || cards.current?.lastElementChild;
    (place || head.current)?.focus({ preventScroll: true });
  }, [spot]);
  // せまい画面では、失敗の文が条件の下に出る。押したのに何も起きないように見えないよう、見える所まで送る。
  const area = useRef(null);
  useEffect(() => { if (ai.error) area.current.firstElementChild.scrollIntoView({ block: 'nearest' }); }, [ai.error]);

  const asked = (c) => `${c.base} ${requestText(c.situation, c.text)}`;
  const stale = page && asked(page.cond) !== asked(cond);
  const askNow = async () => {
    // 同じ条件でもう一度押した人は、ちがう案を見たい。まだあるうちは、続きを出す。
    const again = shown.length > 0 && !stale && !page.end;
    if ((again && await next()) || await think()) { setFolded(true); reveal(); }
  };
  const more = async () => {
    const found = await next();
    if (found) reveal();
    if (found === false) { say(NO_MORE); setSpot({ end: true }); }
  };
  const dislike = async (o, n) => {
    const found = await replace(o);
    if (found !== undefined) say(found ? '代わりの案を入れました' : NO_MORE);
    setSpot({ n });
  };
  const unfold = () => {
    setFolded(false);
    scroller.current?.scrollTo({ top: 0 });
    requestAnimationFrame(() => form.current?.focus({ preventScroll: true }));
  };

  // 主役の服を決めて来たときは、もう頼まれている。押さなくても、はじめの案を出す。
  const first = useRef(null);
  first.current = async () => { if (base && !page && await think()) { setFolded(true); say('コーデの案が出ました'); } };
  useEffect(() => { first.current(); }, []);

  const text = page?.cond.text.trim();
  return (
    <NeedItems need={2} text="トップスとボトムスのように2着あると、AIがコーデを考えられます。">
      <Page width="max-w-[96rem]">
        <div className="space-y-4 lg:space-y-0 short:space-y-0 lg:grid lg:grid-cols-[min(25rem,44%)_minmax(0,1fr)] lg:gap-6 lg:items-start short:grid short:grid-cols-[15rem_minmax(0,1fr)] short:gap-4 short:items-start">
          <div className="lg:sticky lg:top-6 short:sticky short:top-4">
            {folded && <CondSummary cond={cond} onOpen={unfold} className="lg:hidden short:hidden" />}
            <section ref={form} tabIndex={-1} aria-label="条件" className={cx('outline-none', folded && 'hidden lg:block short:block')}>
              <Conditions cond={cond} onChange={change} onAsk={askNow} busy={ai.busy} />
            </section>
          </div>
          <section ref={area} aria-label="提案" className="min-w-0 flex flex-col gap-4">
            <AiStatus ai={{ ...ai, busy: false }} className="scroll-my-4" />
            {page ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 min-h-9">
                  <h2 ref={head} tabIndex={-1} className="font-bold text-gray-900 rounded">{shown.length ? `${shown.length}つの案` : 'コーデを作れませんでした'}</h2>
                  {hasPrev && <Button size="sm" kind="line" icon={ChevronLeft} className="shrink-0" onClick={() => { prev(); reveal(); }}>前の案へ戻る</Button>}
                </div>
                {stale && <Note><b>条件を変えました。</b>「コーデを考えてもらう」を押すと、新しい条件の案に変わります。</Note>}
                {shown.length > 0 && text && <Heard text={text} outfits={shown} />}
                {shown.length > 0 && page.note && <Note>{page.note}</Note>}
                {shown.length ? (
                  <div ref={cards} onClickCapture={shield} className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start">
                    {shown.map((o, n) => (
                      <div key={o.itemIds.join()} tabIndex={-1} className="min-w-0 rounded-3xl">
                        <OutfitCard {...o} title={`案${from + n + 1}`} onDislike={() => dislike(o, n)} />
                      </div>
                    ))}
                  </div>
                ) : <WhyNone base={page.cond.base} onChange={unfold} onRetry={askNow} />}
                {shown.length > 0 && (page.end
                  ? <p ref={tail} tabIndex={-1} className="text-sm text-gray-700 leading-relaxed px-1 rounded">{NO_MORE}。条件を変えると、ちがう案が出ます。</p>
                  : <Button full kind="tint" icon={RefreshCw} busy={ai.busy} onClick={more}>ほかの案を見る</Button>)}
              </>
            ) : !ai.error && (
              <div className="hidden lg:flex short:flex flex-col items-center justify-center gap-3 min-h-[20rem] short:min-h-[12rem] rounded-3xl border-2 border-dashed border-gray-300 text-sm text-gray-700"><Sparkles size={28} strokeWidth={1.5} className="text-gray-500" aria-hidden="true" />ここに提案が並びます</div>
            )}
          </section>
        </div>
      </Page>
    </NeedItems>
  );
}
