import React from 'react';
import { Plus } from 'lucide-react';
import { useNav } from '../../nav.jsx';
import { Button } from '../../ui/index.jsx';
import { Bubble, Suggested } from './AskReply.jsx';

/** 写真をまねした答え。手持ちに無いものは、持っているのに登録していないだけのこともあるので、登録へ進めるようにする。 */
export function ReverseReply({ turn }) {
  const { go } = useNav();
  const { itemIds, reason, missing } = turn.reply;
  return (
    <div className="space-y-3">
      {itemIds.length > 0 ? <Suggested itemIds={itemIds} reason={reason} title="写真に近い組み合わせ" /> : <Bubble>{reason}</Bubble>}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white border border-gray-200">
          <p className="text-sm text-gray-800"><span className="font-bold">手持ちに無いもの：</span>{missing.join('・')}</p>
          <Button size="sm" kind="line" icon={Plus} data-nav={`add-${turn.id}`} onClick={() => go({ view: 'add' })}>持っていれば登録する</Button>
        </div>
      )}
    </div>
  );
}
