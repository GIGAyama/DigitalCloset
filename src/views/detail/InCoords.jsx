import React from 'react';
import { ChevronRight, Layers, Plus, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { useKept, useNav } from '../../nav.jsx';
import { Button, Card, Heading, Name, Stars } from '../../ui/index.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { useAct } from './useAct.js';

const FIRST = 3;

/** この服の入ったコーデ。押すと、直す画面へ。 */
export function InCoords({ item }) {
  const { coords, byId } = useCloset();
  const { go } = useNav();
  const act = useAct();
  const [all, setAll] = useKept('coords', false);
  const list = coords.filter((c) => !c.hidden && c.itemIds.includes(item.id));
  const showAll = () => { setAll(true); return true; };
  // 名前の無いコーデは、何と合わせたものかで見分ける。
  const mates = (c) => c.itemIds.filter((id) => id !== item.id).map((id) => byId.get(id)?.name).filter(Boolean).join('・');
  const lacks = (c) => !item.disposedAt && c.itemIds.some((id) => byId.get(id)?.disposedAt);
  if (item.disposedAt && !list.length) return null;
  return (
    <Card>
      <Heading icon={Layers} action={list.length > 0 && <span className="text-sm text-gray-600 whitespace-nowrap">{list.length}組</span>}>この服の入ったコーデ</Heading>
      {list.length > 0 && (
        <ul className="space-y-2.5 mb-4">
          {(all ? list : list.slice(0, FIRST)).map((c) => (
            <li key={c.id}>
              <button type="button" data-nav={`coord-${c.id}`} onClick={() => go({ view: 'coordEdit', id: c.id })} aria-label={`コーデ「${c.name || mates(c)}」を直す${c.rating ? `。評価は5のうち${c.rating}` : ''}${lacks(c) ? '。手放した服が入っています' : ''}`}
                className="w-full p-3 text-left rounded-2xl border border-gray-200 hover:bg-gray-50 transition active:scale-[0.99]">
                <span className="flex items-start gap-2 mb-2">
                  <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="flex-auto min-w-0">
                      <Name text={c.name || mates(c)} className="text-sm font-bold text-gray-900 leading-snug line-clamp-2" />
                      {lacks(c) && <span className="block mt-0.5 text-xs text-gray-600">手放した服が入っています</span>}
                    </span>
                    {c.rating > 0 && <Stars value={c.rating} />}
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-gray-500" aria-hidden="true" />
                </span>
                <Outfit ids={c.itemIds} link={false} names={false} size="w-12 min-[360px]:w-14" className="flex-wrap !gap-2" />
              </button>
            </li>
          ))}
          {!all && list.length > FIRST && <li><Button full onClick={() => act(showAll, `[data-nav="coord-${list[FIRST].id}"]`)}>もっと見る（のこり{list.length - FIRST}組）</Button></li>}
        </ul>
      )}
      {!list.length && <p className="mb-3 text-sm text-gray-600">まだありません。</p>}
      {!item.disposedAt && (
        <div className="flex flex-wrap gap-2">
          <Button kind="tint" icon={Plus} data-nav="make" onClick={() => go({ view: 'coordEdit', items: [item.id] })} className="flex-[1_1_12rem]">この服でコーデを作る</Button>
          <Button kind="tint" icon={Sparkles} data-nav="ask" onClick={() => go({ view: 'stylist', base: item.id })} className="flex-[1_1_12rem]">AIにコーデを聞く</Button>
        </div>
      )}
    </Card>
  );
}
