import React, { useMemo, useRef } from 'react';
import { Check, Hand, Hourglass, ShoppingBag, Undo2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { priceInNote, readAnswer } from '../../lib/deciding.js';
import { yen } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { Outfit } from '../../ui/Outfit.jsx';
import { Button, Card, NameTitle, Photo } from '../../ui/index.jsx';
import { shield } from '../../ui/press.js';
import { Points, Verdict, isUnsure } from '../wishes/Advice.jsx';
import { Similar } from '../wishes/Similar.jsx';
import { dayOf, useDecide } from '../wishes/useDecide.js';

/** 合わせられる服は写真で見せるので、名前を並べた所は、文から外す。 */
const shorten = (lines) => lines.filter((s) => !s.startsWith('たとえば')).map((s) => s.replace(/（「.+」(?:など\d+着)?）/, ''));

/** 買うか迷う服の答え。いちばん知りたい結論を先に、わけを後に出す。turn.id を、そのまま考え中のものの ID に使う。 */
export function StopperReply({ turn, onView }) {
  const { byId, wishes } = useCloset();
  const { reply, ask } = turn;
  const a = useMemo(() => readAnswer(reply.text), [reply.text]);
  const photo = reply.image || ask.photo.image;
  const price = priceInNote(ask.text) ?? reply.price;
  const alike = reply.alike.map((id) => byId.get(id)).filter((i) => i && !i.disposedAt).slice(0, 3);
  const wish = { id: turn.id, imageUrl: photo, name: reply.name, brand: reply.brand, price, note: ask.text, answer: reply.text };

  // くらべる手持ちが足りないときの「心配は見つかりませんでした」は、大丈夫という意味に読めてしまう。
  const bad = isUnsure(a.verdict) ? a.bad.filter((s) => !s.includes('心配は見つかりません')) : a.bad;
  const against = (
    <Points title="買わないほうがいい理由" lines={bad}>{alike.length > 0 && <Similar items={alike} nav={`alike-${turn.id}`} />}</Points>
  );
  const merits = (
    <Points title="買うメリット" lines={reply.outfit ? shorten(a.good) : a.good}>
      {reply.outfit && <><p className="text-xs text-gray-700 mb-1.5">たとえば、この服と合わせられます</p><Outfit wrap ids={reply.outfit.itemIds} /></>}
    </Points>
  );
  return (
    <Card as="article" className="space-y-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <button type="button" aria-label={`${reply.name}の写真を大きく見る`} onClick={() => onView({ src: photo, alt: reply.name })} className="shrink-0 rounded-2xl"><Photo src={photo} className="w-20 h-20 rounded-2xl border border-gray-200" /></button>
        <div className="flex-1 basis-32 min-w-0">
          {reply.brand && <p className="text-xs text-gray-600">{reply.brand}</p>}
          <NameTitle as="h4" text={reply.name} className="font-bold text-gray-900 leading-snug" />
          {!/のページですね/.test(a.lead[0]) && <p className="text-xs text-gray-600 mt-0.5">名前は、写真からの見立てです</p>}
          {price !== null && <p className="text-lg font-bold text-gray-900">{yen(price)}</p>}
          {price > 0 && <p className="text-sm text-gray-800">30回着ると、1回あたり<strong>{yen(Math.round(price / 30))}</strong></p>}
        </div>
      </div>
      <Verdict lines={a.verdict} stop={reply.stop} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-6">{reply.stop ? <>{against}{merits}</> : <>{merits}{against}</>}</div>
      <Points title="値段とサイズの目安" lines={a.facts} />
      <Decide wish={wish} saved={wishes.find((w) => w.id === turn.id)} />
    </Card>
  );
}

const DONE = {
  thinking: (w) => <><span className="inline-block">考え中の服に入れました。</span><strong className="whitespace-nowrap">{dayOf(w.askAt)}</strong>に、まだほしいかを聞きます。</>,
  skipped: (w) => <><span className="inline-block">見送りました。</span>{w.price > 0 && <span className="inline-block">{yen(w.price)}使わずにすみました。</span>}</>,
  bought: () => '買った服として登録しました。',
};
/** どうするかを決める所。決めたら、同じ所に結果と「元に戻す」を出す。saved … もう決めてあれば、その中身 */
function Decide({ wish, saved }) {
  const { removeWish } = useCloset();
  const { go } = useNav();
  const { wait, skip, buy } = useDecide({ quiet: true });
  const box = useRef(null);
  // 押したボタンは消えるので、囲みにフォーカスを残す。キーボードでも、続きから操作できる。
  // 同じ場所に別のボタンが来る。続けて 2 回押した 2 回目で、決めたことが戻ったり、画面が移ったりしないように休ませる。
  const act = async (job) => { if (await job) { shield(); box.current?.focus({ preventScroll: true }); } };
  const about = `（${wish.name}）`;
  return (
    <div ref={box} tabIndex={-1} className="pt-4 border-t border-gray-200">
      {saved
        ? <p className="flex items-start gap-2 text-sm text-gray-900 leading-relaxed mb-3"><Check size={18} className="shrink-0 mt-0.5 text-blue-700" aria-hidden="true" /><span>{DONE[saved.state](saved)}</span></p>
        : <p className="text-sm font-bold text-gray-900 mb-3">どうしますか？</p>}
      <div className="flex flex-wrap gap-2" onClickCapture={shield}>
        {saved ? (
          <>
            <Button kind="tint" icon={Hourglass} data-nav={`wishes-${wish.id}`} onClick={() => go({ view: 'wishes' })}>考え中の服を見る</Button>
            {saved.state !== 'bought' && <Button icon={Undo2} onClick={() => act(removeWish(wish.id))} aria-label={`元に戻す${about}`}>元に戻す</Button>}
          </>
        ) : (
          <>
            <Button kind="main" icon={Hourglass} onClick={() => act(wait(wish))} aria-label={`1週間考える${about}`}>1週間考える</Button>
            <Button icon={Hand} onClick={() => act(skip(wish))} aria-label={`見送る${about}`}>見送る</Button>
            <Button icon={ShoppingBag} data-nav={`buy-${wish.id}`} onClick={() => buy(wish)} aria-label={`買ったので登録する${about}`}>買ったので登録する</Button>
          </>
        )}
      </div>
    </div>
  );
}
