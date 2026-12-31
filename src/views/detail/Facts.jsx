import React from 'react';
import { MapPin, NotebookText } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago, jpDate } from '../../lib/date.js';
import { PLACES, costPerWear, yen } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { Button, Card, Chips, Heading, cx } from '../../ui/index.jsx';
import { useAnnounce } from '../../ui/toast.jsx';

/**
 * 数字の並び。幅に合わせて 1〜3 列になる。
 * ⚠️ 列の幅は rem で決める。文字を大きくしている人の画面で、金額どうしが重ならないように。
 */
export const Stats = ({ children }) => <dl className="grid gap-x-3 gap-y-4 grid-cols-[repeat(auto-fit,minmax(min(100%,5.25rem),1fr))] md:grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))]">{children}</dl>;
/** value … 文字。¥1,234,567 のような長いものは、数の途中で折り返さないように、少し小さくする。 */
export const Stat = ({ label, value, note }) => (
  <div className="min-w-0">
    <dt className="text-xs text-gray-600">{label}</dt>
    <dd className="[overflow-wrap:anywhere]">
      <span className={cx('block md:text-xl font-bold text-gray-900 leading-snug', value.length > 9 ? 'text-base' : 'text-lg')}>{value}</span>
      {note && <span className="block text-xs text-gray-600 leading-snug mt-0.5">{note}</span>}
    </dd>
  </div>
);

/** 着た回数・最後に着た日・値段など。 */
export function Numbers({ item }) {
  const { wears, today } = useCloset();
  const { go } = useNav();
  const { count = 0, last = '', next = '' } = wears.get(item.id) || {};
  const each = costPerWear(item, wears);
  const old = Number(today.slice(0, 4)) - Number(item.purchaseYear);
  return (
    <Card>
      <h2 className="sr-only">着た回数と値段</h2>
      <Stats>
        <Stat label="着た回数" value={`${count}回`} note={item.wornBefore > 0 && <>うち登録前<span className="inline-block">（約{item.wornBefore}回）</span></>} />
        <Stat label="最後に着た日" value={last ? ago(last, today) : '－'} note={last ? jpDate(last, today) : count || item.disposedAt ? '記録がありません' : 'まだ着ていません'} />
        {item.price !== null && <Stat label="1回あたり" value={yen(each)} note={each !== null ? '値段÷着た回数' : !item.disposedAt && '着ると、ここに出ます'} />}
        {item.price !== null && <Stat label="値段" value={yen(item.price)} />}
        {item.purchaseYear && <Stat label="購入年" value={`${item.purchaseYear}年`} note={item.disposedAt ? '' : old > 0 ? `${old}年前` : old === 0 && 'ことし'} />}
        {next && !item.disposedAt && <Stat label="次に着る予定" value={ago(next, today)} note={jpDate(next, today)} />}
      </Stats>
      {item.price === null && <Button size="sm" kind="tint" data-nav="price" onClick={() => go({ view: 'edit', id: item.id, focus: 'price' })} className="mt-4 text-left">値段を入れると、1回着るのにいくらかが分かります</Button>}
    </Card>
  );
}

/** いま、どこにあるか。手元に無い服は、AI のおすすめに出さない。 */
export function Place({ item }) {
  const { patchItem } = useCloset();
  const say = useAnnounce();
  const put = async (place) => { if (place !== item.place && await patchItem(item.id, { place })) say(`置き場所を「${place || '手元にある'}」にしました`); };
  // 読みこんだ記録に、候補に無い場所が書いてあることもある。選べないまま消さないように足す。
  const options = [['', '手元にある'], ...new Set([...PLACES, item.place].filter(Boolean))];
  return (
    <Card>
      <Heading icon={MapPin}>置き場所</Heading>
      <Chips wrap label="置き場所" options={options} value={item.place} onChange={put} />
      <p className="mt-3 text-xs text-gray-600 leading-relaxed">{item.place ? '手元に無いので、いまはAIのおすすめに出ません。' : '手元に無い服は、AIのおすすめに出ません。'}</p>
    </Card>
  );
}

/** メモ・素材・合わせ方・お手入れ。書いてあるものだけを、畳まずに出す。 */
export function Notes({ item }) {
  const list = [['メモ', item.memo], ['素材', item.material], ['合わせ方', item.coordinate], ['お手入れ', item.advice]].filter(([, text]) => text);
  if (!list.length) return null;
  return (
    <Card>
      <Heading icon={NotebookText}>メモ・お手入れ</Heading>
      <dl className="space-y-3.5">
        {list.map(([name, text]) => (
          <div key={name}>
            <dt className="text-xs font-bold text-gray-600">{name}</dt>
            <dd className="mt-0.5 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
