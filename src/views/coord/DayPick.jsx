import React, { useRef } from 'react';
import { Loader2, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago } from '../../lib/date.js';
import { AiStatus } from '../../ui/ai.jsx';
import { Button, Card, Heading, cx } from '../../ui/index.jsx';
import { OutfitCard } from '../../ui/OutfitCard.jsx';
import { shield } from '../../ui/press.js';
import { Situation } from '../../ui/Situation.jsx';
import { WhyNone } from './WhyNone.jsx';
import { WRAP, useSettle } from './look.jsx';
import { usePick } from './usePick.js';

/** その日のおすすめ。場面と暑さ寒さを選ぶと、選び直す。onClose … あしたの分を考えるのをやめる */
export function DayPick({ date, onClose }) {
  const { today, noteOf, wearLogs } = useCloset();
  const { ai, situation, outfit, end, any, more, again, change, dislike } = usePick(date);
  const day = ago(date, today);
  const events = noteOf(date)?.events || [];
  // 「合わない」を押すと、その 1 組ごとボタンが消える。札を選び直すところからではなく、次の案から続けられるようにする。
  const card = useRef(null);
  useSettle(card, outfit?.itemIds.join());
  return (
    <div className="short:grid short:grid-cols-[11rem_minmax(0,1fr)] short:gap-4 short:items-start">
      <div>
        {/* 「ほかの案」は続けて押すものなので、理由の長さで上下に動かない所に置く。 */}
        <Heading icon={Sparkles} className="min-h-9 flex-wrap" action={any && (end
          ? <Button size="sm" kind="line" icon={RotateCcw} className="shrink-0" onClick={again}>はじめから</Button>
          : <Button size="sm" kind="line" icon={RefreshCw} className="shrink-0" onClick={more}>ほかの案</Button>)}>{day}のおすすめ</Heading>
        {events.length > 0 && <p className="text-xs text-gray-700 mb-3">{day}の行事：{events.join('・')}</p>}
        <div className={cx('mb-3 short:mb-0', WRAP)}><Situation value={situation} onChange={change} /></div>
      </div>
      <div ref={card} tabIndex={-1} onClickCapture={shield} className="flex flex-col gap-3 min-w-0 outline-none scroll-mt-4">
        <AiStatus ai={{ ...ai, busy: false }} />
        {ai.error && <Button full onClick={again}>もう一度選んでもらう</Button>}
        {outfit && <OutfitCard {...outfit} date={date} onDislike={dislike} />}
        {end && outfit && <p className="text-sm text-gray-700 leading-relaxed px-1">ほかの組み合わせは見つかりませんでした。場面を変えるか、「はじめから」を押すと、もう一度見られます。</p>}
        {end && !outfit && <WhyNone onRetry={again} />}
        {!outfit && !end && !ai.error && (
          <Card className="min-h-[18rem] flex items-center justify-center gap-3 text-sm text-gray-700"><Loader2 size={20} className="animate-spin" aria-hidden="true" />選んでいます…</Card>
        )}
        {date !== today && <Button full kind="line" onClick={onClose}>{wearLogs.some((l) => l.date === today) ? 'きょうの記録に戻る' : 'きょうのおすすめに戻る'}</Button>}
      </div>
    </div>
  );
}
