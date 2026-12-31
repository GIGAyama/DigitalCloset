import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Download, Hourglass, Loader2, Sparkles, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { lastBackup } from '../../lib/exportBackup.js';
import { shouldBackUp } from '../../lib/shelf.js';
import { isDue } from '../../lib/wishes.js';
import { useNav } from '../../nav.jsx';
import { useReading } from '../../reading.jsx';
import { Button, IconButton, cx } from '../../ui/index.jsx';
import { keep, recall } from './memory.js';

const LATER = 'backup_later';
// 折り返してよい切れ目。「、」と「。」の後ろと、かっこ書きの前。どれにも当たらない字も、落とさずに拾う。
const PIECE = /（[^）]*）|[^。、（]+[。、]?|./g;

/**
 * 一覧の上の案内。いくつも重ねると服が見えなくなるので、いちばん先にしてほしいことを 1 つだけ出す。
 * quiet … 読み上げに伝える文。のこりの数が変わるたびに鳴らないよう、数をのぞく。無ければ text と同じ。
 */
export function Notice() {
  const { active, items, wishes, today } = useCloset();
  const { go } = useNav();
  const { state, left, error, pause } = useReading();
  const [stopping, setStopping] = useState(false);
  useEffect(() => { if (state !== 'reading') setStopping(false); }, [state]);
  const [last] = useState(lastBackup);
  const [later, setLater] = useState(() => recall(LATER));
  const checks = active.filter((i) => i.todo === 'check');
  const due = wishes.filter((w) => isDue(w));

  const pick = () => {
    if (state === 'reading' && left) {
      return stopping
        ? { icon: Loader2, spin: true, text: 'いまの1着を読み終えたら、止まります' }
        : { icon: Loader2, spin: true, text: `AIが写真を読んでいます。のこり${left}着`, quiet: 'AIが写真を読んでいます', label: 'とめる', kind: 'line', run: () => { setStopping(true); pause(); } };
    }
    // うまくいかなかったわけは長いので、終わりのかっこ書きは画面では省く。
    // AI に頼みたくない人もいる。行き先の画面で、AI に読んでもらうか、自分で入れるかを選べる。
    const check = { nav: 'check', run: () => go({ view: 'check' }) };
    if (left) return { icon: Sparkles, text: error.replace(/（[^）]*）$/, '') || `AIがまだ読んでいない服が${left}着あります`, quiet: error, label: '続ける', ...check };
    if (checks.length) {
      return checks.some((i) => i.category)
        ? { icon: ClipboardCheck, text: `読みとりが終わりました。${checks.length}着を確かめてください`, label: '確かめる', ...check }
        : { icon: ClipboardCheck, text: `名前や色を入れていない服が${checks.length}着あります`, label: '入れる', ...check };
    }
    if (due.length) {
      const [{ name }] = due;
      const ask = (title) => `「${title}」は、まだほしいですか？${due.length > 1 ? `（ほか${due.length - 1}件）` : ''}`;
      return { icon: Hourglass, text: ask(name.length > 16 ? `${[...name].slice(0, 15).join('')}…` : name), quiet: ask(name), label: '考える', nav: 'wishes', run: () => go({ view: 'wishes' }) };
    }
    if (shouldBackUp({ items, last, later, today })) {
      return { icon: Download, text: 'この端末の服の記録を、書き出しておきませんか', label: '書き出す', nav: 'backup', run: () => go({ tab: 'settings', view: 'main', at: 'backup' }), close: () => { document.querySelector('[data-nav="today"]')?.focus({ preventScroll: true }); keep(LATER, today); setLater(today); } };
    }
    return null;
  };
  const note = pick();
  if (!note) return null;
  return (
    <div className="flex-1 basis-[21rem] short:basis-60 flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[48px] short:min-h-[44px] py-1 short:py-0.5 pl-4 pr-2.5 short:pl-3 short:pr-2 rounded-2xl bg-blue-50 text-blue-900 fc-outline">
      <note.icon size={18} className={cx('shrink-0 short:hidden', note.spin && 'animate-spin')} aria-hidden="true" />
      <p aria-hidden="true" className="flex-1 basis-32 min-w-0 text-sm max-[359px]:text-xs short:text-xs font-bold leading-snug break-words">{note.text.match(PIECE).map((s, n) => <span key={n} className="inline-block">{s}</span>)}</p>
      <p role="status" className="sr-only">{note.quiet || note.text}</p>
      {note.label && (
        <span className="ml-auto flex items-center">
          <Button size="sm" kind={note.kind || 'blue'} data-nav={note.nav} onClick={note.run}>{note.label}</Button>
          {note.close && <IconButton label="この案内を閉じる" icon={X} size={18} onClick={note.close} className="-my-1 -mr-2 text-blue-900 hover:bg-blue-100" />}
        </span>
      )}
    </div>
  );
}
