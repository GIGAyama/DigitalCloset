/**
 * ダッシュボードのうち、着た記録から分かること。
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { BarChart3, Check, Coins, Hourglass, PackageOpen, Repeat } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { YEAR_DAYS, bothEnds, ranking, rested } from '../../lib/insight.js';
import { ALL, IDLE_DAYS, filterItems, valuesOf, yen } from '../../lib/items.js';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Card, Chips, Heading, Select, cx } from '../../ui/index.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { Bar, FILL, ItemRow, Lead, More, Strip, StripItem, Unit, useOpenList } from './parts.jsx';

const NO_RECORD = '着た記録なし';
/** 横に送る列に出す数。これより多いときは、一覧で見てもらう。Chromebook では、送らずに 8 着とも見える。 */
const TILES = 8;

/**
 * しばらく着ていない服。1 年以上のもの（long）は下の「手放すか考える服」に出すので、ここには並べない。
 */
export function Resting({ idle, long }) {
  const { wears, today } = useCloset();
  const { go } = useNav();
  const openList = useOpenList();
  if (!idle.length) {
    return (
      <Card className="flex items-center gap-2.5 py-4">
        <Check size={20} className="shrink-0 text-blue-700" aria-hidden="true" />
        <Lead>いまの季節の服に、3か月以上着ていないものはありません。</Lead>
      </Card>
    );
  }
  const list = idle.filter((i) => !long?.includes(i));
  if (!list.length) return null;
  return (
    <Card>
      <Heading icon={Hourglass} className="flex-wrap" action={<Button size="sm" kind="tint" data-nav="idle-all" aria-label="しばらく着ていない服をぜんぶ見る" onClick={() => openList({ idle: true, sort: 'worn_long_ago' })}>ぜんぶ見る</Button>}>しばらく着ていない服</Heading>
      <Lead className="mb-2">いまの季節の服のうち{idle.length}着は、<span className="whitespace-nowrap">3か月以上</span>着ていません。{list.length < idle.length && '1年以上着ていないものは、「手放すか考える服」に出しています。'}</Lead>
      <Strip name="idleAt" label="しばらく着ていない服">
        {list.slice(0, TILES).map((i) => (
          <StripItem key={i.id} item={i} nav={`idle-${i.id}`} note={[rested(wears.get(i.id)?.last, today) || NO_RECORD, i.place].filter(Boolean).join('・')}>
            <Button size="sm" kind="tint" full className="px-1.5" data-nav={`style-${i.id}`} aria-label={`${i.name}でコーデを考える`} onClick={() => go({ view: 'stylist', base: i.id })}>コーデを考える</Button>
          </StripItem>
        ))}
      </Strip>
    </Card>
  );
}

/** 1 年以上着ていない服。手放すのは、詳細で見てから。 */
export function LongRest({ long }) {
  const { wears, today } = useCloset();
  const openList = useOpenList();
  return (
    <Card>
      <Heading icon={PackageOpen} className="flex-wrap" action={long.length > TILES && <Button size="sm" kind="tint" data-nav="long-all" onClick={() => openList({ sort: 'worn_long_ago' })}>長く着ていない順に見る</Button>}>手放すか考える服</Heading>
      <Lead className="mb-2">1年以上着ていない服が{long.length}着あります。残すか手放すか、1着ずつ見て決めてみませんか。</Lead>
      <Strip name="longAt" label="手放すか考える服">
        {long.slice(0, TILES).map((i) => <StripItem key={i.id} item={i} nav={`long-${i.id}`} note={rested(wears.get(i.id)?.last, today) || NO_RECORD} />)}
      </Strip>
    </Card>
  );
}

/** 月ごとの棒。どの棒にも数を書くので、目もりの線は引かない。入りきらないときだけ、横に送れる。 */
function Columns({ list }) {
  const box = useRef(null);
  useLayoutEffect(() => { box.current.scrollLeft = box.current.scrollWidth; }, [list]);
  const max = Math.max(1, ...list.map((m) => m.wears));
  // 12 本のときは「10月」が隣とくっつくので、両はしのほかは数字だけにする。
  const name = (m, n) => `${Number(m.month.slice(5))}${list.length <= 6 || n === 0 || n === list.length - 1 ? '月' : ''}`;
  return (
    <ol ref={box} className="flex items-end overflow-x-auto scrollbar-hide">
      {list.map((m, n) => (
        <li key={m.month} className="relative flex-1 whitespace-nowrap text-center">
          <span className="sr-only">{`${m.month.slice(0, 4)}年${Number(m.month.slice(5))}月は${m.wears}回、${m.days}日`}</span>
          <span aria-hidden="true">
            <span className="block text-xs font-bold text-gray-900 px-0.5">{m.wears}</span>
            {m.wears > 0 && <span className={cx('block mx-auto mt-1 w-3/5 max-w-[1.5rem] rounded-t', FILL)} style={{ height: `${(m.wears / max) * 6.5}rem` }} />}
            <span className="block border-t border-gray-400 pt-1 px-0.5 text-xs text-gray-600">{name(m, n)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Monthly({ months }) {
  const announce = useAnnounce();
  const [size, setSize] = useKept('months', 6);
  const list = useMemo(() => months.slice(-size), [months, size]);
  const sum = (part, key) => part.reduce((n, m) => n + m[key], 0);
  const words = (part) => (sum(part, 'days') ? [`この${part.length}か月に着た日は${sum(part, 'days')}日、`, `着た回数は${sum(part, 'wears')}回です。`] : [`この${part.length}か月は、着た記録がありません。`]);
  return (
    <Card>
      <Heading icon={BarChart3}>着た回数</Heading>
      {months.length > 6 && <Chips wrap label="何か月ぶん見るか" options={[[6, '6か月'], [12, months.length < 12 ? `${months.length}か月` : '12か月']]} value={size} onChange={(v) => { setSize(v); announce(words(months.slice(-v)).join('')); }} className="mb-3" />}
      <Lead className="mb-3">{words(list).map((w) => <span key={w} className="inline-block">{w}</span>)}</Lead>
      <Columns list={list} />
    </Card>
  );
}

const SPANS = [[IDLE_DAYS, '3か月'], [YEAR_DAYS, '1年'], [0, 'ぜんぶ']];
const FEW = 5;
const MANY = 20;

export function Often() {
  const { active, wears, categories, today } = useCloset();
  const announce = useAnnounce();
  const [days, setDays] = useKept('span', YEAR_DAYS);
  const [picked, setCategory] = useKept('spanCategory', ALL);
  const [open, setOpen] = useKept('spanOpen', false);
  const names = useMemo(() => valuesOf(active, 'category', categories, { none: true }), [active, categories]);
  // しぼっていたカテゴリの服が無くなったときは、ぜんぶに戻す。
  const category = names.includes(picked) ? picked : ALL;
  const list = useMemo(() => ranking(filterItems(active, { category }, wears), wears, { days, today }), [active, category, wears, days, today]);
  const span = SPANS.find(([d]) => d === days)[1];
  // 登録する前に着た回数は、だいたいの数。記録した回数と同じ顔で並べない。
  const about = (item) => !days && item.wornBefore > 0;
  const shown = list.slice(0, open ? MANY : FEW);
  return (
    <Card>
      <Heading icon={Repeat} className="flex-wrap" action={names.length > 1 && (
        <div className="w-36 max-w-full">
          <Select aria-label="よく着る服を、カテゴリでしぼる" value={category} onChange={(e) => { setCategory(e.target.value); announce(e.target.value === ALL ? 'すべてのカテゴリで並べました' : `${e.target.value}だけで並べました`); }}>
            {[ALL, ...names].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </div>
      )}>よく着る服</Heading>
      <Chips wrap label="いつからの回数で並べるか" options={SPANS} value={days} onChange={(v) => { setDays(v); announce(`${v ? `この${SPANS.find(([d]) => d === v)[1]}` : 'これまで'}に着た回数で並べました`); }} className="mb-2" />
      {!list.length && <p className="text-sm text-gray-600 text-center py-6">{days ? `この${span}に着た記録が、まだありません` : '着た記録が、まだありません'}</p>}
      <ol>
        {shown.map(({ item, count }, n) => {
          const total = wears.get(item.id).count;
          return (
            <ItemRow key={item.id} item={item} nav={`often-${item.id}`} rank={n + 1} bar={<Bar value={count} max={list[0].count} />}
              note={item.price ? `1回あたり${yen(Math.round(item.price / total))}` : ''} value={<>{about(item) && '約'}{count}<Unit>回</Unit></>} />
          );
        })}
      </ol>
      {shown.some((x) => about(x.item)) && <p className="text-xs text-gray-600 mt-2 leading-relaxed">「約」の付いた数には、登録する前に着た回数も入っています。</p>}
      {list.length > FEW && <More open={open} onToggle={() => setOpen(!open)} more={`${Math.min(list.length, MANY)}位まで見る`} less={`${FEW}位までにする`} />}
    </Card>
  );
}

export function PerWear({ costs }) {
  const { low, high } = bothEnds(costs, 3);
  const paid = ({ item, count }, end = '') => <span className="inline-block">{yen(item.price)}で<span className="whitespace-nowrap">{item.wornBefore ? '約' : ''}{count}回{end}</span></span>;
  const rows = (list, key, note) => <ul>{list.map((c) => <ItemRow key={c.item.id} item={c.item} nav={`${key}-${c.item.id}`} value={yen(c.cost)} note={note(c)} />)}</ul>;
  return (
    <Card>
      <Heading icon={Coins}>1回あたりの金額</Heading>
      <Lead>値段を、着た回数で割った金額です。着るほど下がります。</Lead>
      <h3 className="text-sm font-bold text-gray-900 mt-4 mb-1">安い服</h3>
      {rows(low, 'low', (c) => paid(c))}
      <h3 className="text-sm font-bold text-gray-900 mt-4 mb-1">高い服（着ると下がります）</h3>
      {rows(high, 'high', (c) => <>{paid(c, '。')}<span className="inline-block">あと1回で{yen(c.next)}</span></>)}
    </Card>
  );
}
