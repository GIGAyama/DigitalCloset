/**
 * ダッシュボードのうち、持っている服と、使った金額から分かること。
 */
import React, { useMemo } from 'react';
import { ChevronRight, HelpCircle, MessageCircle, PackageCheck, PieChart, Wallet } from 'lucide-react';
import { swatch } from '../../ai/color.js';
import { useCloset } from '../../closet.jsx';
import { MIN_ITEMS, breakdown, mostIdle, percent } from '../../lib/insight.js';
import { NONE, yen } from '../../lib/items.js';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Card, Chips, Heading, cx } from '../../ui/index.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { Bar, Lead, More, Unit, useOpenList } from './parts.jsx';

/** はじめに見せる行の数。スマホで、1 つの囲みが画面より長くならないように。残りが 1 行だけなら、隠すより見せる。 */
const ROWS = 6;
const fold = (rows, open) => (open || rows.length <= ROWS + 1 ? rows : rows.slice(0, ROWS));

/** その服の色の丸。どの色か分からない名前には、点線の丸を出す。 */
const Swatch = ({ name }) => {
  const color = swatch(name);
  return <span aria-hidden="true" className={cx('inline-block align-[-0.2em] w-4 h-4 mr-1.5 rounded-full border border-gray-500 forced-color-adjust-none', !color && 'border-dashed')} style={{ backgroundColor: color || undefined }} />;
};

/** 名前・数・帯の 1 行。onClick があれば、押せる行になる。読み上げでは、名前・数・ほかの順（数どうしが続くと、どちらの数か分からない）。 */
function Row({ name, note, value, bar, onClick, nav }) {
  const inside = (
    <>
      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-baseline gap-x-2 mb-1">
          <span className="text-sm font-bold text-gray-900 break-words min-w-0">{name}</span>
          <span className="order-1 ml-auto text-sm font-bold text-gray-900">{value}</span>
          {note && <span className="text-xs text-gray-600">{note}</span>}
        </span>
        {bar}
      </span>
      {onClick && <ChevronRight size={16} className="shrink-0 text-gray-500" aria-hidden="true" />}
    </>
  );
  return (
    <li>
      {onClick
        ? <button type="button" data-nav={nav} onClick={onClick} className="w-[calc(100%+1rem)] -mx-2 px-2 py-2 min-h-[48px] flex items-center gap-2 text-left rounded-xl transition hover:bg-gray-50 active:bg-gray-100">{inside}</button>
        : <div className="py-2 flex items-center gap-2">{inside}</div>}
    </li>
  );
}

const KINDS = [['category', 'カテゴリ'], ['color', '色'], ['seasons', '季節']];
const FILTER = { category: 'category', color: 'color', seasons: 'season' };

export function Breakdown({ idle }) {
  const { active } = useCloset();
  const { go } = useNav();
  const openList = useOpenList();
  const announce = useAnnounce();
  const [kind, setKind] = useKept('kind', 'category');
  const [open, setOpen] = useKept('kindOpen', false);
  const bySeason = kind === 'seasons';
  // 季節で分けるときは、着ていない服を分けない。冬に「春の服のうち着ていないもの」と出しても、意味がない。
  const rows = useMemo(() => breakdown(active, kind, bySeason ? null : idle), [active, kind, bySeason, idle]);
  const max = Math.max(...rows.map((r) => r.count));
  const many = mostIdle(rows);
  const most = rows.filter((r) => r.name !== NONE).reduce((a, r) => (r.count > (a?.count || 0) ? r : a), null);
  const lead = many ? `${many.name}は${many.count}着のうち${many.idle}着を、しばらく着ていません。`
    : most ? `いちばん多いのは${most.name}${bySeason ? 'の服' : ''}で、${most.count}着です。`
      : `${KINDS.find(([k]) => k === kind)[1]}の入っている服が、まだありません。`;
  return (
    <Card>
      <Heading icon={PieChart}>持っている服の内わけ</Heading>
      <Chips wrap label="何で分けるか" options={KINDS} value={kind} onChange={(v) => { setKind(v); announce(`${KINDS.find(([k]) => k === v)[1]}で分けました`); }} className="mb-3" />
      <Lead>{lead}{bySeason && '2つ以上の季節に着る服は、それぞれに数えています。'}{rows.some((r) => r.idle) && '帯のうすい所が、しばらく着ていない服です。'}</Lead>
      <ul className="mt-1">
        {fold(rows, open).map((r) => (
          <Row key={r.name} nav={`kind-${r.name}`} onClick={() => openList({ [FILTER[kind]]: r.name })}
            name={<>{kind === 'color' && <Swatch name={r.name} />}{r.name}</>} note={r.idle > 0 && `着ていない${r.idle}着`}
            value={<>{r.count}<Unit>着</Unit> <span className="text-xs font-medium text-gray-600">{percent(r.count, active.length)}</span></>} bar={<Bar value={r.count} max={max} light={r.idle} />} />
        ))}
      </ul>
      {fold(rows).length < rows.length && <More open={open} onToggle={() => setOpen(!open)} more={`あと${rows.length - ROWS}つ見る`} less="多いものだけにする" />}
      <Button full kind="tint" icon={MessageCircle} data-nav="stopper" onClick={() => go({ view: 'chat', mode: 'stopper' })} className="mt-3">買うか迷ったら相談する</Button>
    </Card>
  );
}

const BY = [['years', '買った年'], ['categories', 'カテゴリ']];

export function Money({ money, skipped }) {
  const { items, disposed } = useCloset();
  const { go } = useNav();
  const announce = useAnnounce();
  const [by, setBy] = useKept('money', 'years');
  const [open, setOpen] = useKept('moneyOpen', false);
  const rows = money[by];
  const max = Math.max(...rows.map((r) => r.total));
  const unknown = items.length - money.count;
  return (
    <Card>
      <Heading icon={Wallet}>使った金額</Heading>
      <div className="grid gap-x-6 gap-y-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        <div className="space-y-3">
          {money.count > 0 && (
            <div>
              <dl className="text-sm text-gray-700">
                {disposed.length > 0 && [['いま持っている服', money.kept], ['手放した服', money.gone]].map(([name, n]) => (
                  <div key={name} className="flex flex-wrap justify-between gap-x-3 py-0.5"><dt>{name}</dt><dd className="ml-auto font-medium text-gray-900">{yen(n)}</dd></div>
                ))}
                <div className={cx('flex flex-wrap items-baseline justify-between gap-x-3 font-bold text-gray-900', disposed.length > 0 && 'mt-1 pt-1.5 border-t border-gray-200')}><dt>あわせて</dt><dd className="ml-auto text-lg">{yen(money.total)}</dd></div>
              </dl>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed"><span className="inline-block">値段の分かる{money.count}着の合計です。</span>{unknown > 0 && <span className="inline-block">値段の無い{unknown}着は、数えていません。</span>}</p>
            </div>
          )}
          {skipped.total > 0 && (
            <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2', money.count > 0 && 'pt-3 border-t border-gray-200')}>
              <p className="flex-1 min-w-[8rem] text-sm text-gray-700">見送ってうかせた金額<span className="block text-base font-bold text-gray-900">{yen(skipped.total)}<Unit>（{skipped.count}着）</Unit></span></p>
              <Button data-nav="wishes" onClick={() => go({ view: 'wishes' })}>考え中の服を見る</Button>
            </div>
          )}
        </div>
        {money.count >= MIN_ITEMS && money.total > 0 && (
          <div>
            <Chips wrap label="何で分けるか" options={BY} value={by} onChange={(v) => { setBy(v); announce(`${BY.find(([k]) => k === v)[1]}で分けました`); }} className="mb-1" />
            <ul>
              {fold(rows, open).map((r) => <Row key={r.name} name={r.name} note={`${r.count}着`} value={yen(r.total)} bar={<Bar value={r.total} max={max} />} />)}
            </ul>
            {fold(rows).length < rows.length && <More open={open} onToggle={() => setOpen(!open)} more={`あと${rows.length - ROWS}つ見る`} less={`${ROWS}つだけにする`} />}
            {disposed.length > 0 && <p className="text-xs text-gray-600 mt-2 leading-relaxed">手放した服も入っています。</p>}
          </div>
        )}
      </div>
    </Card>
  );
}

export function Gone({ total }) {
  const { disposed } = useCloset();
  const { go } = useNav();
  return (
    <Card>
      <Heading icon={PackageCheck}>手放した服</Heading>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex-1 min-w-[9rem] text-sm text-gray-700">{disposed.length}着{total > 0 && `（買ったときの値段は、あわせて${yen(total)}）`}</p>
        <Button data-nav="disposed" onClick={() => go({ view: 'disposed' })}>手放した服を見る</Button>
      </div>
    </Card>
  );
}

/** 記録が足りなくて、まだ出せないもの。何を記録すると出るかを書く。list は [名前, 出すのに要ること] の並び。 */
export function NotYet({ list, button }) {
  const { today, wearLogs } = useCloset();
  const { go } = useNav();
  const done = wearLogs.some((l) => l.date === today);
  return (
    <Card>
      <Heading icon={HelpCircle}>記録が増えると分かること</Heading>
      <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2 xl:grid-cols-3 text-sm">
        {list.map(([name, how]) => <div key={name}><dt className="font-bold text-gray-900">{name}</dt><dd className="text-gray-700 leading-relaxed">{how}</dd></div>)}
      </dl>
      {button && <Button kind="tint" data-nav="record" onClick={() => go({ tab: 'calendar', view: 'main', ...(!done && { date: today, pick: true }) })} className="mt-4 max-sm:w-full">{done ? 'ほかの日の分も記録する' : 'きょう着た服を記録する'}</Button>}
    </Card>
  );
}
