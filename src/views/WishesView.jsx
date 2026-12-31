import React, { useCallback, useState } from 'react';
import { Hourglass, PiggyBank, Plus, Scale } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { yen } from '../lib/items.js';
import { isDue, saved } from '../lib/wishes.js';
import { useKept, useNav } from '../nav.jsx';
import { PhotoViewer } from '../ui/PhotoViewer.jsx';
import { leave, useInbox } from '../ui/inbox.js';
import { Button, Empty, Heading, Page } from '../ui/index.jsx';
import { Closed } from './wishes/Closed.jsx';
import { WishCard } from './wishes/WishCard.jsx';
import { WishForm } from './wishes/WishForm.jsx';
import { useDecide } from './wishes/useDecide.js';

const soonest = (a, b) => a.askAt - b.askAt;

/** 考え中の服。買うか迷ったものを 1 週間おいて、まだほしいかを聞く。 */
export default function WishesView() {
  const { wishes } = useCloset();
  const { go } = useNav();
  const decide = useDecide();
  const [open, setOpen] = useKept('open', '');       // 「いま決める」を開いているもの
  const [done, setDone] = useKept('done', false);    // 決めたものを開いているか
  const [form, setForm] = useState(null);            // 足す・直す窓。{ wish }。足すときの wish は null
  const [viewing, setViewing] = useState(null);
  const closeView = useCallback(() => setViewing(null), []);
  // この画面に貼りつけた写真・落とした写真は、考え中のものとして足す。
  useInbox((files) => { leave(files); setForm({ wish: null }); });

  const due = wishes.filter((w) => isDue(w)).sort(soonest);
  const thinking = wishes.filter((w) => w.state === 'thinking' && !isDue(w)).sort(soonest);
  const closed = wishes.filter((w) => w.state !== 'thinking').sort((a, b) => b.closedAt - a.closedAt);
  const sum = saved(wishes);

  // 決めたカードは無くなる。フォーカスが迷子にならないよう、となり（near）か、残っている並びの見出しへ移す。ぜんぶ無くなったら、はじめのボタンへ。
  const settle = (near) => setTimeout(() => (near?.isConnected ? near : document.querySelector('[data-top], [data-nav="stopper"]'))?.focus({ preventScroll: true }));
  const act = async (job, near) => { if (await job) { setOpen(''); settle(near); } };
  const card = (w, more) => (
    <WishCard key={w.id} wish={w} onDecide={(how) => (how === 'buy' ? decide.buy(w) : act(decide[how](w)))} onEdit={() => setForm({ wish: w })} onView={setViewing} {...more} />
  );
  const ask = <Button kind="main" icon={Scale} data-nav="stopper" onClick={() => go({ view: 'chat', mode: 'stopper' })}>AI相談室で調べる</Button>;
  const add = <Button kind="line" icon={Plus} onClick={() => setForm({ wish: null })}>自分で入れる</Button>;

  return (
    <Page>
      {!wishes.length ? (
        <Empty icon={Hourglass} title="考え中の服はありません" text="買うか迷ったら、AI相談室の「買うか迷う」から入れられます。1週間たったら、まだほしいかを聞きます。">{ask}{add}</Empty>
      ) : (
        <div className="space-y-6">
          {sum.count > 0 && (
            <p className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-blue-50 text-blue-900 text-sm leading-relaxed fc-outline">
              <PiggyBank size={22} className="shrink-0" aria-hidden="true" />
              <span className="sm:flex sm:items-baseline sm:gap-3">
                <span className="block">見送った服 <strong className="whitespace-nowrap">{sum.count}着</strong></span>
                {sum.total > 0 && <span className="block"><strong className="text-base">{yen(sum.total)}</strong> 使わずにすみました</span>}
              </span>
            </p>
          )}
          {due.length > 0 && (
            <section>
              <div data-top tabIndex={-1} className="rounded-lg"><Heading icon={Hourglass}>まだほしいですか？（{due.length}着）</Heading></div>
              <div className="space-y-4">{due.map((w) => card(w, { due: true }))}</div>
            </section>
          )}
          <section>
            <div data-top tabIndex={-1} className="rounded-lg"><Heading action={thinking.length > 0 && <Button size="sm" kind="line" icon={Plus} onClick={() => setForm({ wish: null })}>自分で入れる</Button>}>考え中（{thinking.length}着）</Heading></div>
            {thinking.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 items-start">{thinking.map((w) => card(w, { open: open === w.id, onToggle: () => setOpen(open === w.id ? '' : w.id) }))}</div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-gray-700 leading-relaxed">{due.length ? 'ほかに、考え中の服はありません。' : 'いま、考え中の服はありません。'}買うか迷ったら、AI相談室の「買うか迷う」から入れられます。</p>
                <div className="flex flex-wrap gap-2">{ask}{add}</div>
              </div>
            )}
          </section>
          {closed.length > 0 && <Closed list={closed} open={done} onToggle={() => setDone(!done)} onBack={(w, near) => act(decide.wait(w), near)} onRemove={(w, near) => act(decide.remove(w), near)} />}
        </div>
      )}
      {form && <WishForm wish={form.wish} onClose={() => setForm(null)} onRemove={() => { const { wish } = form; setForm(null); act(decide.remove(wish)); }} />}
      <PhotoViewer src={viewing?.src} alt={viewing?.alt || ''} onClose={closeView} />
    </Page>
  );
}
