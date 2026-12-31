import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, RefreshCw, RotateCcw, Shirt, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago } from '../../lib/date.js';
import { Button, Card, Heading, cx } from '../../ui/index.jsx';
import { OutfitCard } from '../../ui/OutfitCard.jsx';
import { shield } from '../../ui/press.js';
import { Situation } from '../../ui/Situation.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { usePlaceDialog } from '../../weather/PlaceDialog.jsx';
import { WeatherBox } from '../../weather/Weather.jsx';
import { WhyNone } from './WhyNone.jsx';
import { WRAP } from './look.jsx';
import { usePicks } from './usePicks.js';

const NO_MORE = 'ほかの組み合わせは、もうありません';

/**
 * その日のおすすめ。天気予報に合わせて、3 組を並べる。場面か暑さ寒さを選ぶと、選び直す。
 *   spot … はじめに見せる案（0 から）。クローゼットの一覧で押して来たとき / onClose … きょうの記録（まだなら、きょうのおすすめ）に戻る
 */
export function DayPick({ date, spot = null, onClose }) {
  const { today, byId, noteOf, wearLogs } = useCloset();
  const picks = usePicks(date);
  const { weather, situation, waiting, page, shown, from, hasPrev } = picks;
  const [dialog, askPlace] = usePlaceDialog();
  const say = useAnnounce();
  const day = ago(date, today);
  const events = noteOf(date)?.events || [];
  const recorded = wearLogs.some((l) => l.date === today);
  const cards = useRef(null);
  const tail = useRef(null);
  const [land, setLand] = useState(spot === null ? null : { n: spot });   // { n } n 番めの案へ / { end } おしまいの文へ

  // 押したボタンごと中身が入れかわったら、その続きから見られるように、フォーカスと場所を移す。
  useEffect(() => {
    if (!land || (!land.end && !shown.length)) return;
    setLand(null);
    shield();
    const to = land.end ? tail.current : cards.current?.children[Math.min(land.n, shown.length - 1)];
    to?.focus({ preventScroll: true });
    to?.scrollIntoView({ block: land.end ? 'nearest' : 'start' });
  }, [land, shown.length]);

  const names = (o) => o.itemIds.map((id) => byId.get(id)?.name).join('、');
  const turn = async (go, done) => {
    const found = await go();
    say(found ? done : NO_MORE);
    setLand(found ? { n: 0 } : { end: true });
  };
  const dislike = async (o, n) => {
    say(await picks.replace(o) ? '代わりの案を入れました' : NO_MORE);
    setLand({ n });
  };
  const more = (rest) => <Button kind="line" icon={RefreshCw} onClick={() => turn(picks.next, 'ほかの案を出しました')} {...rest}>ほかの案</Button>;

  return (
    <div className="short:grid short:grid-cols-[11rem_minmax(0,1fr)] short:gap-4 short:items-start">
      <div>
        <Heading icon={Sparkles} className="min-h-9 flex-wrap" action={shown.length > 0 && !page.end && more({ size: 'sm', className: 'shrink-0' })}>{day}のおすすめ</Heading>
        {events.length > 0 && <p className="text-xs text-gray-700 mb-3">{day}の行事：{events.join('・')}</p>}
        <WeatherBox day={day} weather={weather} onPlace={askPlace} />
        <div className={cx('my-3 short:mb-0', WRAP)}><Situation value={situation} onChange={picks.change} forecast={Boolean(weather.day)} /></div>
      </div>
      <div className="flex flex-col gap-3 min-w-0">
        {waiting && (
          <Card role="status" className="min-h-[18rem] flex flex-col items-center justify-center gap-3 text-sm text-gray-700"><Shirt size={28} strokeWidth={1.5} className="animate-pulse text-gray-500" aria-hidden="true" />3組を選んでいます…</Card>
        )}
        {shown.length > 0 && (
          <div ref={cards} onClickCapture={shield} className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start">
            {shown.map((o, n) => (
              <div key={o.itemIds.join()} tabIndex={-1} aria-label={`案${from + n + 1}。${names(o)}`} role="group" className="min-w-0 rounded-3xl outline-none scroll-mt-4">
                <OutfitCard {...o} title={`案${from + n + 1}`} date={date} onDislike={() => dislike(o, n)} />
              </div>
            ))}
          </div>
        )}
        {!waiting && !shown.length && <WhyNone onRetry={picks.again} />}
        {page?.end && shown.length > 0 && <p ref={tail} tabIndex={-1} className="text-sm text-gray-700 leading-relaxed px-1 rounded">{NO_MORE}。場面を変えるか、「はじめから」を押すと、もう一度見られます。</p>}
        {shown.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {hasPrev && <Button kind="line" icon={ChevronLeft} className="flex-1 whitespace-nowrap" onClick={() => { picks.prev(); setLand({ n: 0 }); }}>前の案</Button>}
            {page.end ? <Button kind="line" icon={RotateCcw} className="flex-1 whitespace-nowrap" onClick={() => turn(picks.again, 'はじめの案に戻しました')}>はじめから</Button> : more({ className: 'flex-1 whitespace-nowrap' })}
          </div>
        )}
        {(recorded || date !== today) && <Button full kind="line" onClick={onClose}>{recorded ? 'きょうの記録に戻る' : 'きょうのおすすめに戻る'}</Button>}
      </div>
      {dialog}
    </div>
  );
}
