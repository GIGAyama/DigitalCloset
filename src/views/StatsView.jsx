/**
 * ダッシュボード。数字を並べるだけにせず、「どれを着ると得か」「何が多すぎるか」から、
 * 次にすること（着る・手放す・買わない）へ進めるようにする。計算は src/lib/insight.js。
 */
import React, { useMemo } from 'react';
import { Lightbulb, PencilLine } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { MIN_ITEMS, MIN_WORN, summary } from '../lib/insight.js';
import { yen } from '../lib/items.js';
import { useNav } from '../nav.jsx';
import { Button, Card, Page, cx } from '../ui/index.jsx';
import { NeedItems } from '../ui/NeedItems.jsx';
import { Breakdown, Gone, Money, NotYet } from './stats/Owning.jsx';
import { Lead, Unit, useOpenList } from './stats/parts.jsx';
import { LongRest, Monthly, Often, PerWear, Resting } from './stats/Wearing.jsx';

/** いちばん上の一言と、次にすること。 */
function Line({ line }) {
  const { go } = useNav();
  const openList = useOpenList();
  return (
    <Card className="!bg-blue-50 !border-blue-200 fc-outline flex flex-col sm:max-xl:flex-row sm:max-xl:items-center gap-4">
      <div className="flex-1">
        <h2 className="flex items-center gap-1.5 text-xs font-bold text-blue-800"><Lightbulb size={16} aria-hidden="true" />きょうの一言</h2>
        <p className="text-lg font-bold text-gray-900 leading-snug mt-1.5 break-words">{line.text}</p>
        {line.note && <Lead className="mt-1">{line.note}</Lead>}
      </div>
      <Button kind="main" data-nav="line" onClick={() => (line.query ? openList(line.query) : go(line.route))} className="shrink-0">{line.label}</Button>
    </Card>
  );
}

const Fact = ({ label, value, unit, note }) => (
  <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm min-w-0">
    <dt className="text-xs font-bold text-gray-600">{label}</dt>
    <dd>
      {value === null
        ? <span className="block mt-1.5 text-sm font-bold text-gray-900">まだ出せません</span>
        : <span className={cx('block mt-1 font-bold text-gray-900 leading-tight break-words', String(value).length > 10 ? 'text-base sm:text-xl' : 'text-[clamp(1.125rem,5.5vw,1.5rem)]')}>{value}{unit && <Unit>{unit}</Unit>}</span>}
      {note && <span className="block text-xs text-gray-600 mt-1 leading-relaxed">{note}</span>}
    </dd>
  </div>
);

function Facts({ s }) {
  const { active, disposed } = useCloset();
  return (
    // 2 列。文字を大きくしていて数が入らないときは、1 列になる。
    <dl className="flex-1 grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,max(8rem,calc(50%-0.375rem))),1fr))] xl:grid-cols-4">
      <Fact label="いま持っている服" value={active.length} unit="着" note={`いまの季節に着られる服は${s.wearable}着`} />
      <Fact label="これまでに使った金額" value={s.money.count ? yen(s.money.total) : null} note={s.money.count ? <>値段の分かる{s.money.count}着の合計{disposed.length > 0 && <span className="inline-block">（手放した服も）</span>}</> : '服に値段を入れると出ます'} />
      <Fact label="今月着た日数" value={s.thisMonth} unit="日" note={s.lastMonth > 0 && `先月は${s.lastMonth}日`} />
      <Fact label="1回あたりの金額" value={s.middle === null ? null : yen(s.middle)} note={s.middle === null ? `値段を入れた服を、${MIN_WORN}着以上着ると出ます` : `${s.costs.length}着の真ん中の値`} />
    </dl>
  );
}

function Unpriced({ count }) {
  const { go } = useNav();
  return (
    <Card className="!py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <PencilLine size={18} className="shrink-0 text-blue-700" aria-hidden="true" />
      <Lead className="flex-1 min-w-[min(100%,10rem)]">値段の入っていない服が{count}着あります</Lead>
      <Button kind="tint" data-nav="fill" onClick={() => go({ view: 'fill' })}>まとめて入れる</Button>
    </Card>
  );
}

export default function StatsView() {
  const { today, items, active, disposed, wearLogs, wears, wishes } = useCloset();
  const s = useMemo(() => summary({ today, items, active, wearLogs, wears, wishes }), [today, items, active, wearLogs, wears, wishes]);
  const can = { months: s.months.length > 1, costs: s.costs.length > 1, kinds: active.length >= MIN_ITEMS, money: s.money.count >= MIN_ITEMS || s.skipped.total > 0 };
  const notYet = [
    !s.idle && ['しばらく着ていない服', '週に1回くらい、着た服を記録すると、3か月で分かります。'],
    s.idle && !s.long && ['手放すか考える服', '着た服の記録を1年つづけると、1年以上着ていない服が分かります。'],
    !can.months && ['月ごとの着た回数', '2か月ぶんの記録から、図になります。'],
    !s.often && ['よく着る服', '着た服の記録が何日かたまると、多い順に並びます。'],
    !can.costs && ['1回あたりが安い服・高い服', '値段を入れた服を、2着以上着ると分かります。'],
    !can.kinds && ['持っている服の内わけ', `服が${MIN_ITEMS}着になると、図になります。`],
    s.money.count < MIN_ITEMS && ['使った金額の内わけ', `値段の分かる服が${MIN_ITEMS}着になると、図になります。`],
  ].filter(Boolean);
  // 「使った金額」に出しているときは、同じ金額をくり返さない。
  const gone = disposed.length > 0 && <Gone total={active.length && can.money ? 0 : s.money.gone} />;

  return (
    <Page width="max-w-[1400px]">
      <NeedItems text="服を登録すると、持っている数や使った金額、よく着る服が分かります。">
        <div className="space-y-4">
          <div className="grid gap-4 grid-cols-[minmax(0,1fr)] xl:grid-cols-3">
            <Line line={s.line} />
            <div className="xl:col-span-2 flex flex-col gap-3">
              <Facts s={s} />
              {s.unpriced > 0 && <Unpriced count={s.unpriced} />}
            </div>
          </div>
          {s.idle && <Resting idle={s.idle} long={s.long} />}
          {s.long?.length > 0 && <LongRest long={s.long} />}
          {/* 広い画面では 2〜3 列。続きを開いても、ほかの列の囲みが動かないように、列ごとに分けて置く。2 列のときに 1 つ余ったら、横いっぱいにする。 */}
          <div className="grid gap-4 items-start md:grid-cols-2 xl:grid-cols-3 empty:hidden [&>div]:space-y-4 [&>div]:min-w-0 md:max-xl:[&>div:nth-child(odd):last-child]:col-span-2">
            {(can.months || s.often) && (
              <div>
                {can.months && <Monthly months={s.months} />}
                {s.often && <Often />}
              </div>
            )}
            {(can.costs || can.kinds) && (
              <div>
                {can.costs && <PerWear costs={s.costs} />}
                {can.kinds && <Breakdown idle={s.idle} />}
              </div>
            )}
            {(can.money || gone) && (
              <div>
                {can.money && <Money money={s.money} skipped={s.skipped} />}
                {gone}
              </div>
            )}
          </div>
          {notYet.length > 0 && <NotYet list={notYet} button={!s.line.route?.pick} />}
        </div>
      </NeedItems>
      {!active.length && gone && <div className="max-w-md mx-auto">{gone}</div>}
    </Page>
  );
}
