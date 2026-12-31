import React, { useEffect, useRef } from 'react';
import { Plus, RotateCcw, Shirt, SlidersHorizontal } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { whyNone } from '../../lib/coords.js';
import { EMPTY_QUERY } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { Button, Card } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';

/**
 * コーデを 1 組も作れなかったときに、わけと、次にすることを出す。
 *   base … 主役の服の ID / onChange … 条件を変える所を開く。条件がすぐ上に見えている画面では渡さない / onRetry … もう一度考えてもらう
 */
export function WhyNone({ base = null, onChange, onRetry }) {
  const { active, coords, setQuery, removeCoord } = useCloset();
  const { go, setTab } = useNav();
  const showToast = useToast();
  const refused = coords.filter((c) => c.hidden);
  const { next, text, place } = whyNone(active, base, coords.some((c) => c.rating === 1 || c.rating === 2));

  // 「合わない」の印は、ほかの画面では見えない。すべて断ってしまった人が、ここから元に戻れるようにする。
  const forgive = async () => {
    const undo = [];
    for (const c of refused) undo.push(await removeCoord(c.id));
    showToast('「合わない」を取り消しました', 'success', { action: { label: '元に戻す', run: () => undo.forEach((run) => run && run()) } });
  };
  // 取り消したことが行きわたってから、考え直してもらう。
  const before = useRef(refused.length);
  useEffect(() => {
    if (before.current && !refused.length) onRetry();
    before.current = refused.length;
  }, [refused.length, onRetry]);

  return (
    <Card>
      <p className="text-sm text-gray-700 leading-relaxed">{text}</p>
      <div className="flex flex-wrap gap-2 mt-4 empty:hidden">
        {(next === 'add' || (next === 'change' && !onChange)) && <Button kind="main" icon={Plus} data-nav="add-more" onClick={() => go({ view: 'add' })}>服を登録する</Button>}
        {next === 'place' && <Button kind="main" icon={Shirt} onClick={() => { setQuery({ ...EMPTY_QUERY, place }); setTab('closet'); }}>「{place}」の服を見る</Button>}
        {next === 'change' && onChange && <Button kind="main" icon={SlidersHorizontal} onClick={onChange}>条件を変える</Button>}
        {next === 'change' && refused.length > 0 && <Button icon={RotateCcw} onClick={forgive}>「合わない」を取り消す（{refused.length}組）</Button>}
      </div>
    </Card>
  );
}
