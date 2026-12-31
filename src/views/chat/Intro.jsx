import React from 'react';
import { ChevronRight, Hourglass, ImagePlus } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { isDue } from '../../lib/wishes.js';
import { useNav } from '../../nav.jsx';
import { Button, Card, Heading } from '../../ui/index.jsx';
import { Bubble } from './AskReply.jsx';
import { Asks } from './Asks.jsx';
import { MODES } from './modes.js';
import { Phrases } from './Phrases.jsx';

/** 考え中の服への入口。決める日が来たものがあれば、数を出す。 */
function WishLink({ nav, ...rest }) {
  const { wishes } = useCloset();
  const { go } = useNav();
  if (!wishes.length) return null;
  const thinking = wishes.filter((w) => w.state === 'thinking');
  const due = thinking.filter((w) => isDue(w)).length;
  const count = due ? `（決める日 ${due}着）` : thinking.length ? `（${thinking.length}着）` : '';
  return <Button kind="line" icon={Hourglass} data-nav={nav} onClick={() => go({ view: 'wishes' })} className="text-left" {...rest}>考え中の服を見る<Phrases list={count ? [count] : []} /></Button>;
}

/** 話のはじめ。何ができるか・どんな写真を使うか・聞き方の例。 */
export function Intro({ mode, words, onAsk, onPhoto }) {
  const m = MODES[mode];
  const [hello, ...more] = (words?.GREETING || m.text).split('\n');
  if (mode === 'ask') {
    // words は AI の部品といっしょに届く。届くまでに読むものが無いと、止まって見える。
    return (
      <section className="space-y-3">
        <h2 className="sr-only">{m.title}</h2>
        {/* 横向きのスマホでは、書き方の案内より、押せる例が先に見えるようにする。 */}
        <Bubble className="text-sm sm:text-base">{hello}{more.length > 0 && <span className="short:hidden">{`\n${more.join('\n')}`}</span>}</Bubble>
        {words && <Asks label="聞き方の例" list={words.EXAMPLES} onAsk={onAsk} photo={{ text: '写真の服に合う手持ちは？', icon: ImagePlus, onClick: onPhoto }} />}
      </section>
    );
  }
  return (
    <Card>
      <Heading icon={m.icon}><Phrases list={m.title} /></Heading>
      <p className="text-sm text-gray-800 leading-relaxed">{m.text}</p>
      <p className="hidden mouse:block text-xs text-gray-600 mt-2 leading-relaxed">写真をこの画面に落としても、コピーした写真を Ctrl+V で貼りつけても入れられます。</p>
      {mode === 'stopper' && <div className="mt-4 empty:hidden"><WishLink nav="wishes" /></div>}
    </Card>
  );
}

/** 広い画面の右側。はじめは、ほかの使い方を見せる。相談が進んだら、上へ送られて見えなくなった例を見せる。 */
export function Side({ mode, words, started, onAsk, onMode }) {
  const examples = mode === 'ask' && started && words;
  return (
    <aside aria-label={examples ? '聞き方の例' : 'ほかの使い方'} className="hidden xl:block">
      <div className="sticky top-20 space-y-4">
        {examples ? (
          <Card className="!p-4"><h2 className="text-sm font-bold text-gray-900 mb-3">聞き方の例</h2><Asks label="聞き方の例" list={words.EXAMPLES} onAsk={onAsk} /></Card>
        ) : <Card className="!p-4">
          <h2 className="text-sm font-bold text-gray-900 mb-1">ほかの使い方</h2>
          <ul className="divide-y divide-gray-200">
            {Object.entries(MODES).filter(([k]) => k !== mode).map(([k, m]) => (
              <li key={k}>
                <button type="button" onClick={() => onMode(k)} className="w-full py-3 flex items-center gap-2 text-left rounded-lg hover:bg-gray-50">
                  <span className="flex-1 min-w-0"><span className="block text-sm font-bold text-blue-700">{m.name}</span><span className="block text-xs text-gray-700 leading-relaxed mt-0.5">{m.text}</span></span>
                  <ChevronRight size={18} className="shrink-0 text-gray-600" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Card>}
        {mode !== 'stopper' && <WishLink nav="wishes-side" full />}
      </div>
    </aside>
  );
}
