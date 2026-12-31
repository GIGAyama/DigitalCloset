import React, { useMemo, useRef } from 'react';
import { Undo2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { sameSet } from '../../lib/items.js';
import { splitReply } from '../../lib/talk.js';
import { useKept, useNav } from '../../nav.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { OutfitCard } from '../../ui/OutfitCard.jsx';
import { Button, Card, Name, Photo, cx } from '../../ui/index.jsx';
import { Source } from '../../weather/Weather.jsx';

/** AI の文。 */
export const Bubble = ({ children, className = 'text-base' }) => <p className={cx('w-fit max-w-full px-4 py-3 rounded-2xl rounded-tl-md bg-white border border-gray-200 text-gray-900 leading-relaxed whitespace-pre-wrap break-words fc-outline', className)}>{children}</p>;

const LIMIT = 12;
/** 服の並び。写真を押すと詳細を開く。notes は、写真に添える回数や金額。 */
function Items({ group, nav }) {
  const { byId } = useCloset();
  const { go } = useNav();
  const [all, setAll] = useKept(`all-${nav}`, false);
  const list = useRef(null);
  const items = group.itemIds.map((id) => byId.get(id)).filter(Boolean);
  const rest = all ? 0 : Math.max(0, items.length - LIMIT);
  // 押したボタンは消えるので、出てきた服のはじめへフォーカスを移す。
  const open = () => { setAll(true); setTimeout(() => list.current?.children[LIMIT]?.firstChild.focus({ preventScroll: true })); };
  return (
    <div className="space-y-3">
      <ul ref={list} className="grid gap-x-2.5 gap-y-3 grid-cols-[repeat(auto-fill,minmax(min(5.5rem,100%),1fr))] sm:grid-cols-[repeat(auto-fill,6.5rem)]">
        {items.slice(0, rest ? LIMIT : undefined).map((i) => (
          <li key={i.id}>
            <button type="button" data-nav={`${nav}-${i.id}`} onClick={() => go({ view: 'detail', id: i.id })} className="block w-full text-left rounded-2xl transition active:scale-95">
              <Photo src={i.imageUrl} className={cx('aspect-square w-full rounded-2xl border border-gray-200', i.disposedAt && 'opacity-50 grayscale')} />
              <Name text={`${i.disposedAt ? '手放した服：' : ''}${i.name}`} className="mt-1 text-xs text-gray-700 leading-snug line-clamp-3" />
              {group.notes?.[i.id] && <span className="block text-xs font-bold text-gray-900">{group.notes[i.id]}</span>}
            </button>
          </li>
        ))}
      </ul>
      {rest > 0 && <Button size="sm" kind="line" onClick={open}>ほか{rest}着も見る</Button>}
    </div>
  );
}

/** コーデ 1 組。「合わない」にしたものは、その場で引っこめる。印はほかの画面では見えないので、知らせが消えたあとも、ここから元に戻せるようにする。 */
export function Suggested({ itemIds, reason, title }) {
  const { byId, coords, removeCoord } = useCloset();
  const box = useRef(null);
  // 押したボタンは消えるので、囲みにフォーカスを残す。
  const stay = () => box.current?.focus({ preventScroll: true });
  const off = coords.find((c) => c.hidden && sameSet(c.itemIds, itemIds));
  // 答えのあとで手放した服があると、「きょう着る」は選べない。
  if (!itemIds.every((id) => byId.get(id) && !byId.get(id).disposedAt)) {
    return (
      <Card as="article">
        {title && <h3 className="text-xs font-bold text-blue-700 mb-2">{title}</h3>}
        <Outfit wrap ids={itemIds} />
        <p className="text-sm text-gray-700 leading-relaxed mt-3">もう手元に無い服が入っているので、この組み合わせでは着られません。</p>
      </Card>
    );
  }
  return (
    <div ref={box} tabIndex={-1} className="rounded-3xl">
      {off ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
          <p className="text-sm text-gray-700">{title ? `${title}は、` : ''}合わない組み合わせとして覚えました。もうすすめません。</p>
          <Button size="sm" kind="line" icon={Undo2} aria-label={title ? `元に戻す（${title}）` : undefined} onClick={async () => { if (await removeCoord(off.id)) stay(); }}>元に戻す</Button>
        </div>
      ) : <OutfitCard itemIds={itemIds} reason={reason} title={title} onDislike={stay} />}
    </div>
  );
}

/** 相談の答え。文と、写真で見せる服やコーデ。 */
export function AskReply({ turn }) {
  const { byId } = useCloset();
  const { text, groups } = useMemo(() => splitReply(turn.reply, byId), [turn.reply, byId]);
  const outfits = groups.filter((g) => g.kind === 'outfit');
  return (
    <div className="space-y-3">
      {text && <Bubble>{text}</Bubble>}
      {turn.reply.forecast && <p className="pl-1 text-xs text-gray-600"><span aria-hidden="true">天気予報：</span><Source /></p>}
      {groups.map((g, n) => {
        if (g.kind === 'outfit') return <Suggested key={n} itemIds={g.itemIds} reason={g.reason} title={outfits.length > 1 ? `${outfits.indexOf(g) + 1}つ目` : ''} />;
        // 日ごとの並びなど、いくつもあるときは、1 組ずつ横に並べる。
        return groups.length > 1
          ? <div key={n}>{g.label && <h4 className="mb-1.5 text-xs font-bold text-gray-700">{g.label}</h4>}<Outfit wrap ids={g.itemIds} /></div>
          : <div key={n}>{g.label && <h4 className="mb-1.5 text-xs font-bold text-gray-700">{g.label}</h4>}<Items group={g} nav={turn.id} /></div>;
      })}
    </div>
  );
}
