import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate, ymd } from '../../lib/date.js';
import { planImport } from '../../lib/transfer.js';
import { Button, Chips, Dialog, cx } from '../../ui/index.jsx';
import { Failed, Joined } from './parts.jsx';

const Line = ({ label, strong, children }) => (
  <div className="px-4 py-3">
    <dt className="text-xs font-bold text-gray-600">{label}</dt>
    <dd className={cx('mt-0.5 leading-relaxed', strong ? 'text-base font-bold text-gray-900' : 'text-sm text-gray-700')}>{children}</dd>
  </div>
);

/** いつのファイルか。 */
const about = ({ exportedAt }, count, today) => {
  const day = exportedAt ? jpDate(ymd(new Date(exportedAt)), today) : '';
  if (count > 1) return `${count}つのファイルを、合わせて読みこみます。${day && `いちばん新しいものは、${day}に書き出したものです。`}`;
  return day ? `${day}に書き出したファイルです。` : '前の版で書き出したファイルです。';
};

/**
 * 読みこむ前に、何が入って、何が変わるのかを見せる窓。
 *   file … readBackup() の結果 / count … 選んだファイルの数 / photos … いま端末にある 2 枚目からの写真
 *   onDone(読みこんだもの（tally の形）, 元に戻す関数)
 */
export function ImportDialog({ file, count, photos, onDone, onClose }) {
  const { today, items, wearLogs, coords, notes, wishes, gone, categories, colors, importAll } = useCloset();
  const [preferFile, setPreferFile] = useState(false);
  const [revive, setRevive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const planner = useMemo(() => planImport({ today, items, wearLogs, coords, notes, wishes, gone, photos }, file), [today, items, wearLogs, coords, notes, wishes, gone, photos, file]);
  const plan = useMemo(() => planner({ preferFile, revive }), [planner, preferFile, revive]);
  const names = file.categories.filter((x) => !categories.includes(x)).length + file.colors.filter((x) => !colors.includes(x)).length;
  const useful = plan.size > 0 || names > 0;

  const run = async () => {
    setBusy(true);
    setFailed(false);
    const undo = await importAll(plan.put, file);
    if (!undo) { setBusy(false); setFailed(true); return; }
    // 空きが減ったときに、読みこんだ服をブラウザが勝手に消さないように。断られても困らない。
    navigator.storage?.persist?.().catch(() => {});
    onDone(plan.total, undo);
  };

  return (
    <Dialog open sheet onClose={() => { if (!busy) onClose(); }} title="ファイルを読みこむ"
      footer={useful
        ? (
          <>
            {failed && <Failed className="mb-3">読みこめませんでした。いまの内容は、前のままです。</Failed>}
            <div className="flex flex-wrap gap-3"><Button onClick={onClose} disabled={busy} className="flex-[1_1_5rem]">やめる</Button><Button kind="main" busy={busy} onClick={run} className="flex-[2_1_9rem]">{busy ? '読みこんでいます…' : '読みこむ'}</Button></div>
          </>
        )
        : <Button full onClick={onClose}>閉じる</Button>}>
      <p className="text-sm text-gray-700 leading-relaxed">{about(file, count, today)}</p>
      {!useful && <p className="mt-4 p-4 rounded-2xl bg-gray-50 text-gray-900 font-bold leading-relaxed">新しく入るものは、ありませんでした</p>}
      <dl className="mt-4 rounded-2xl border border-gray-200 divide-y divide-gray-200 empty:hidden" aria-live="polite">
        {plan.added.length > 0 && <Line strong label="新しく入るもの"><Joined list={plan.added} /></Line>}
        {plan.changed.length > 0 && <Line strong label="ファイルの内容に変わるもの"><Joined list={plan.changed} /></Line>}
        {names > 0 && <Line strong label="増えるカテゴリと色の候補">{names}個</Line>}
        {plan.kept.length > 0 && <Line label="いまのままのもの"><Joined list={plan.kept} /></Line>}
      </dl>
      {plan.unsure.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-bold text-gray-900">どちらが新しいか分からないもの</h3>
          <p className="text-sm text-gray-700 mt-1 mb-2.5 leading-relaxed"><Joined list={plan.unsure} />は、いまの内容とファイルの内容がちがいます。迷ったら、いまの内容を残してください。</p>
          <Chips wrap label="どちらを残すか" value={preferFile} onChange={setPreferFile} options={[[false, 'いまの内容を残す'], [true, 'ファイルの内容にする']]} />
        </div>
      )}
      {plan.gone.length > 0 && (
        <button type="button" role="checkbox" aria-checked={revive} onClick={() => setRevive(!revive)}
          className={cx('mt-5 w-full flex items-center gap-3 p-4 rounded-2xl border text-left transition', revive ? 'border-blue-700 bg-blue-50' : 'border-gray-300 bg-white hover:bg-gray-50')}>
          <span className={cx('shrink-0 w-6 h-6 rounded-md border-2 flex items-center justify-center', revive ? 'bg-blue-700 border-blue-700 text-white' : 'border-gray-500')}>{revive && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-gray-900">前に消したものも、もう一度入れる</span>
            <span className="block text-xs text-gray-600 mt-0.5 leading-relaxed"><Joined list={plan.gone} /></span>
          </span>
        </button>
      )}
      {file.skipped > 0 && <p className="mt-5 text-sm text-gray-700 leading-relaxed">形がちがっていて、読めなかったものが{file.skipped}件ありました。</p>}
    </Dialog>
  );
}
