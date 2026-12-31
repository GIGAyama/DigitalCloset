import React, { useEffect, useMemo, useState } from 'react';
import { Shirt } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { readPhotos } from '../db.js';
import { orderOf, placeIn } from '../lib/detail.js';
import { useKept, useNav } from '../nav.jsx';
import { Button, Empty, Page } from '../ui/index.jsx';
import { useShortcuts } from '../ui/shortcuts.js';
import { useAnnounce } from '../ui/toast.jsx';
import { useHere } from '../ui/useHere.js';
import { Notes, Numbers, Place } from './detail/Facts.jsx';
import { Goodbye } from './detail/Goodbye.jsx';
import { InCoords } from './detail/InCoords.jsx';
import { PhotoPane } from './detail/PhotoPane.jsx';
import { Top } from './detail/Top.jsx';
import { WearLog } from './detail/WearLog.jsx';

/** 2 枚目からの写真。重いので、見る服のぶんだけ読む。読めなくても、1 枚目と記録は見られるようにする。 */
const useMorePhotos = (id) => {
  const [more, setMore] = useState([]);
  useEffect(() => {
    let live = true;
    readPhotos(id).then((list) => { if (live) setMore(list); }, (err) => console.error(err));
    return () => { live = false; };
  }, [id]);
  return more;
};

/**
 * 1 着の服の、すべて。手放した服では、見返すためのものと、戻す・消すだけを出す。
 *   order … 前の服・次の服へ進むときの、服の ID の並び。進んだときだけ付いてくる
 *   by    … どうやって進んできたか（'prev'・'next' は押したボタン、'key' は矢印キー）
 */
export default function DetailView({ id, order: given, by }) {
  const closet = useCloset();
  const { byId } = closet;
  const { go, back, setTab } = useNav();
  const say = useAnnounce();
  const more = useMorePhotos(id);
  // 手放す・消すが終わって、前の画面へ戻るまでの間も、同じ服を見せておく。「見つかりません」が一瞬出ないように。
  const [leaving, setLeaving] = useState(null);
  const item = leaving || byId.get(id);
  const here = useHere();

  const [order] = useKept('order', () => given || orderOf(closet));
  const place = useMemo(() => placeIn(order.filter((x) => byId.has(x) && !byId.get(x).disposedAt), id), [order, byId, id]);
  const several = place?.total > 1 ? place : null;
  // 入れかえて進むので、「戻る」を押すと、何着見たあとでも一覧へ帰れる。
  const step = (dir, how) => several?.[dir] && go({ view: 'detail', id: several[dir], order, by: how }, { replace: true });
  useShortcuts({ ArrowLeft: (e) => !e.repeat && step('prev', 'key'), ArrowRight: (e) => !e.repeat && step('next', 'key') });

  // 進んだ直後。どの服になったかを読み上げにも伝え、フォーカスは押したボタンに残す（続けて Enter で進める）。
  const [told, setTold] = useKept('told', !by);
  const where = several && item ? `${item.name}。${several.total}着のうち${several.at}番目` : '';
  useEffect(() => {
    if (told) return;
    setTold(true);
    say(where);
    if (by === 'key') return;
    const button = (dir) => document.querySelector(`[data-nav="${dir}"]`);
    (button(by) || button('prev') || button('next'))?.focus({ preventScroll: true });
  }, [told, setTold, say, where, by]);

  if (!item) {
    return (
      <Page>
        <Empty icon={Shirt} title="この服は、見つかりませんでした" text="ほかのタブで消した服かもしれません。">
          <Button kind="main" onClick={() => setTab('closet')}>クローゼットへ</Button>
        </Empty>
      </Page>
    );
  }

  /**
   * この服がここから無くなる操作をして、できたら前の画面へ戻る。返り値は、元に戻す関数（できなければ false）。
   * 終わるのを待つ間に自分で戻った人を、もう 1 つ前の画面まで戻さないように、まだここにいるかを見る。
   */
  const leave = async (work) => {
    if (leaving) return false;
    setLeaving(item);
    const undo = await work();
    if (!undo) setLeaving(null); else if (here.current) back({ force: true });
    return undo;
  };
  const photos = (item.imageUrl ? 1 : 0) + more.length;
  return (
    <Page width="max-w-6xl" className="short:!p-3">
      <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-6 lg:items-start short:grid short:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] short:gap-3 short:items-start">
        <PhotoPane item={item} more={more} place={several} onStep={step} className="mb-3 short:mb-0 short:sticky short:top-3 lg:mb-0 lg:sticky lg:top-6" />
        <div className="space-y-4">
          <Top item={item} photos={photos} leave={leave} />
          <Numbers item={item} />
          {!item.disposedAt && <Place item={item} />}
          <Notes item={item} />
          <WearLog item={item} />
          <InCoords item={item} />
          {!item.disposedAt && <Goodbye item={item} photos={photos} leave={leave} />}
        </div>
      </div>
    </Page>
  );
}
