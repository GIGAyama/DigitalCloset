import React from 'react';
import { PackageOpen, RotateCcw } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { ymd } from '../lib/date.js';
import { byGoneYear, goneTotals } from '../lib/detail.js';
import { yen } from '../lib/items.js';
import { useNav } from '../nav.jsx';
import { Button, Card, Empty, Heading, Page, Photo } from '../ui/index.jsx';
import { Stat, Stats } from './detail/Facts.jsx';
import { useAct } from './detail/useAct.js';
import { useRestore } from './detail/useRestore.js';

/** 11月21日。年は、上の見出しに書いてある。 */
const monthDay = (time) => { const [, m, d] = ymd(new Date(time)).split('-').map(Number); return `${m}月${d}日`; };

function Tile({ item, onRestore }) {
  const { go } = useNav();
  return (
    <li className="flex flex-col bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <button type="button" data-nav={`gone-${item.id}`} onClick={() => go({ view: 'detail', id: item.id })} className="focus-inset flex-1 flex flex-col text-left hover:bg-gray-50 transition">
        <Photo src={item.imageUrl} className="aspect-square w-full" />
        <span className="block w-full px-3 pt-2.5 pb-1">
          <span className="block text-sm font-bold text-gray-900 leading-snug [overflow-wrap:anywhere]">{item.name}</span>
          <span className="block mt-1 text-xs text-gray-600">{monthDay(item.disposedAt)}{item.disposedHow && `・${item.disposedHow}`}</span>
        </span>
      </button>
      <div className="p-2"><Button full icon={RotateCcw} data-back={item.id} aria-label={`${item.name}をクローゼットに戻す`} onClick={onRestore}>戻す</Button></div>
    </li>
  );
}

/** 手放した服の一覧。着た回数やメモは、押して開く詳細で見返せる。 */
export default function DisposedView() {
  const { disposed, wears } = useCloset();
  const { setTab } = useNav();
  const restore = useRestore();
  const act = useAct();
  if (!disposed.length) {
    return (
      <Page>
        <Empty icon={PackageOpen} title="手放した服は、ここに残ります" text="服の詳細で「この服を手放す」を押すと、ここに移ります。着た回数やメモを、あとから見返せます。">
          <Button kind="main" onClick={() => setTab('closet')}>クローゼットへ</Button>
        </Empty>
      </Page>
    );
  }
  const sum = goneTotals(disposed, wears);
  const back = (item) => {
    const n = disposed.indexOf(item);
    const near = disposed[n + 1] || disposed[n - 1];
    act(() => restore(item), near && `[data-back="${near.id}"]`, 'main button');
  };
  return (
    <Page width="max-w-6xl">
      <Card className="mb-5">
        <h2 className="sr-only">手放した服のまとめ</h2>
        <Stats>
          <Stat label="手放した服" value={`${sum.count}着`} />
          <Stat label="値段の合計" value={sum.priced ? yen(sum.total) : '－'} note={sum.priced < sum.count && `値段の無い${sum.count - sum.priced}着は入っていません`} />
          <Stat label="着た回数" value={`${sum.wears}回`} />
        </Stats>
      </Card>
      {byGoneYear(disposed).map(({ year, items }) => (
        <section key={year} className="mb-6">
          <Heading action={<span className="text-sm text-gray-600 whitespace-nowrap">{items.length}着</span>}>{year}年に手放した服</Heading>
          <ul className="tile-grid max-[279px]:!grid-cols-1">{items.map((i) => <Tile key={i.id} item={i} onRestore={() => back(i)} />)}</ul>
        </section>
      ))}
    </Page>
  );
}
