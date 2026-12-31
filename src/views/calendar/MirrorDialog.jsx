import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, List, RefreshCw } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { AiStatus, useAi } from '../../ui/ai.jsx';
import { Button, Dialog, ItemTile } from '../../ui/index.jsx';
import { NeedItems } from '../../ui/NeedItems.jsx';
import { PhotoPick, usePhotoInput } from '../../ui/PhotoInput.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { RecordBar } from './parts.jsx';
import { wearTitle } from './PickDialog.jsx';

/**
 * 着ているところの写真 1 枚から、近い服を挙げて選んでもらう窓。
 * いちばん近い服が当たるとは限らないので、はじめから選んではおかない。
 */
export function MirrorDialog({ day, plan, chosen, onChoose, done, onRecord, onClose, onList }) {
  const closet = useCloset();
  const say = useAnnounce();
  const ai = useAi();
  const [photo, setPhoto] = useState('');
  const [groups, setGroups] = useState(null);   // [{ label, itemIds }]。まだ調べていなければ null
  const found = useRef(null);
  const { run, stop } = ai;

  const look = async (image) => {
    setPhoto(image);
    setGroups(null);
    const list = await run((m) => m.askWorn({ image, closet }), { photo: true });
    if (list) setGroups(list);
  };
  const photos = usePhotoInput({ onPhotos: ([p]) => look(p.image) });
  useEffect(() => {
    if (!groups) return;
    found.current.focus({ preventScroll: true });
    // 選んだ写真と見くらべられるように、はじめの候補が見えるところまでだけ送る。
    (found.current.querySelector('section button') || found.current).scrollIntoView({ block: 'nearest' });
  }, [groups]);
  // 調べている途中で窓を閉じたら、AI も止める。見えない所で動きつづけると、電池が減る。
  const busy = useRef(false);
  busy.current = ai.busy;
  useEffect(() => () => { if (busy.current) stop(); }, [stop]);

  const toggle = (id) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    onChoose(next);
    say(`${next.length}着を選んでいます`);
  };
  return (
    <Dialog open sheet onClose={onClose} title={wearTitle(day, closet.today)} footer={groups?.length > 0 && <RecordBar ids={chosen} plan={plan} onRecord={onRecord} />}>
      <NeedItems text="服を登録すると、着ている写真から、着た服を選べます。">
        {photos.inputs}
        {!photo
          ? (
            <PhotoPick photos={photos}>
              <p className="font-bold text-gray-900">着ている写真を選んでください</p>
              <p className="text-sm text-gray-700 leading-relaxed">全身が写った鏡の写真などから、近い服を探します。写真は、この端末の中で調べるだけで、残しません。</p>
            </PhotoPick>
          )
          : (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <img src={photo} alt="選んだ写真" width={96} height={128} className="shrink-0 w-24 h-32 object-contain rounded-2xl bg-gray-100 border border-gray-200" />
                <div className="min-w-0 space-y-2.5">
                  <p className="text-xs text-gray-700 leading-relaxed">写真は、残しません。</p>
                  <Button size="sm" icon={ImagePlus} busy={photos.busy} disabled={ai.busy} onClick={photos.choose}>別の写真にする</Button>
                </div>
              </div>
              <AiStatus ai={ai} label="写真を見ています…" />
              {!ai.busy && !groups && <Button kind="main" full icon={RefreshCw} onClick={() => look(photo)}>もう一度調べる</Button>}
              {groups && (
                <div ref={found} tabIndex={-1} className="focus:outline-none space-y-4">
                  <p className="text-sm text-gray-700 leading-relaxed">{groups.length ? '写真に近い順に並べました。着ている服を押してください。' : '近い服が見つかりませんでした。別の写真で試すか、一覧から選んでください。'}</p>
                  {groups.map((g) => (
                    <section key={g.label} aria-label={g.label}>
                      <h3 className="text-sm font-bold text-gray-900 mb-2">{g.label}</h3>
                      <div className="tile-grid-sm">
                        {g.itemIds.map((id) => closet.byId.get(id)).filter(Boolean).map((i) => <ItemTile key={i.id} item={i} selected={chosen.includes(i.id)} disabled={done.includes(i.id)} note={done.includes(i.id) ? '記録ずみ' : ''} onClick={() => toggle(i.id)} />)}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        <Button full icon={List} onClick={onList} className="mt-4">{groups?.length ? 'ほかの服も一覧から選ぶ' : '一覧から選ぶ'}</Button>
      </NeedItems>
    </Dialog>
  );
}
