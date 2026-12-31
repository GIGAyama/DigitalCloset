import React, { useState } from 'react';
import { PackageOpen, Trash2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { HOWS, lostWith } from '../../lib/detail.js';
import { Button, Card, Chips, Confirm, Dialog, Heading, NameText, Photo } from '../../ui/index.jsx';
import { useTwice } from '../../ui/press.js';
import { useToast } from '../../ui/toast.jsx';
import { useActions } from '../../ui/useActions.js';

/** どの服のことかを、窓の中でも確かめられるようにする。 */
const Which = ({ item }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
    <Photo src={item.imageUrl} className="shrink-0 w-16 h-16 short:w-12 short:h-12 rounded-xl" />
    <p className="flex-[1_1_7rem] min-w-0 font-bold text-gray-900 leading-snug"><NameText text={item.name} /></p>
  </div>
);

/** ［記録ごと消す］と、消す前に聞く窓。いっしょに無くなるものを、数で書く。 */
export function Erase({ item, photos, leave }) {
  const { wearLogs, coords, today, removeItem } = useCloset();
  const showToast = useToast();
  const [lost, setLost] = useState(null);   // 窓を開いたときの数。消したあと、閉じるまでの間に 0 と出さないように
  const erase = async () => {
    const undo = await leave(() => removeItem(item.id));
    if (undo) showToast(`「${item.name}」を、記録ごと消しました`, 'success', { action: { label: '元に戻す', run: undo } });
  };
  const list = lost && [
    lost.worn > 0 && `着た記録 ${lost.worn}日ぶん`,
    lost.planned > 0 && `着る予定 ${lost.planned}日ぶん`,
    lost.photos > 0 && `写真 ${lost.photos}枚`,
    lost.coordsCut > 0 && `コーデ${lost.coordsCut}組から、この服が外れます`,
    lost.coordsLost > 0 && `2着だけのコーデ${lost.coordsLost}組は、なくなります`,
  ].filter(Boolean);
  return (
    <>
      <Button kind="dangerTint" icon={Trash2} onClick={() => setLost({ ...lostWith(item.id, { wearLogs, coords, today }), photos })}>記録ごと消す</Button>
      <Confirm open={Boolean(lost)} danger title="記録ごと消しますか？" confirmText="消す" onConfirm={erase} onCancel={() => setLost(null)}>
        <Which item={item} />
        {list?.length > 0 && (
          <div className="text-sm text-gray-700 leading-relaxed">
            <p>次のものも、いっしょに消えます。</p>
            <ul className="list-disc pl-5 mt-1">{list.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
      </Confirm>
    </>
  );
}

/** 手放す窓。どうしたかは、選ばなくてもよい。 */
function LetGo({ item, leave, onClose }) {
  const { coords, wearLogs, today } = useCloset();
  const { dispose } = useActions();
  const [how, setHow] = useState('');
  const [busy, setBusy] = useState(false);
  const twice = useTwice();
  const choose = (v) => { const again = twice(); if (v !== how) setHow(v); else if (!again) setHow(''); };
  const n = coords.filter((c) => !c.hidden && c.itemIds.includes(item.id)).length;
  const planned = wearLogs.some((l) => l.itemId === item.id && l.date > today);
  const go = async () => {
    setBusy(true);
    if (!(await leave(() => dispose([item.id], how)))) setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title="この服を手放しますか？">
      <Which item={item} />
      <p className="mt-3 mb-2 text-sm font-bold text-gray-700">どうしましたか<span className="inline-block font-normal">（選ばなくてもよい）</span></p>
      <Chips wrap label="どうしましたか" options={HOWS} value={how} onChange={choose} />
      <p className="mt-3 text-sm text-gray-700 leading-relaxed">着た記録と{n > 0 ? `、この服の入ったコーデ${n}組` : 'コーデ'}は残ります。{planned && '着る予定は取り消します。'}あとからクローゼットに戻せます。</p>
      <div className="flex flex-wrap gap-3 mt-4">
        <Button onClick={onClose} className="flex-[1_1_7rem]">キャンセル</Button>
        <Button kind="main" busy={busy} onClick={go} className="flex-[1_1_7rem]">手放す</Button>
      </div>
    </Dialog>
  );
}

/** 手放す・記録ごと消す。押しまちがえないよう、画面のいちばん下に置く。 */
export function Goodbye({ item, photos, leave }) {
  const [asking, setAsking] = useState(false);
  return (
    <Card>
      <Heading icon={PackageOpen}>手放す</Heading>
      <p className="text-sm text-gray-700 leading-relaxed">売った・譲った・捨てた服は、着た記録を残したまま、クローゼットから外せます。</p>
      <Button kind="line" full className="mt-3" onClick={() => setAsking(true)}>この服を手放す</Button>
      <div className="mt-5 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-700">まちがえて登録したとき</p>
        <Erase item={item} photos={photos} leave={leave} />
      </div>
      {asking && <LetGo item={item} leave={leave} onClose={() => setAsking(false)} />}
    </Card>
  );
}
