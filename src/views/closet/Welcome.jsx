import React, { useRef, useState } from 'react';
import { AlertCircle, Camera, ClipboardCheck, FileUp, Plus, Shirt, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { jpDate } from '../../lib/date.js';
import { looksLost } from '../../lib/shelf.js';
import { useNav } from '../../nav.jsx';
import { inAppBrowser, isIos, isStandalone } from '../../pwa.js';
import { InstallGuide } from '../../ui/InstallGuide.jsx';
import { Button, Card, Empty, Page } from '../../ui/index.jsx';
import { recallCount } from './memory.js';

const STEPS = [[Camera, '写真を撮る'], [Sparkles, 'AIが読む'], [ClipboardCheck, '確かめて保存']];

/** いま持っている服が 1 着も無いときの画面。はじめての人・全部手放した人・記録が消えてしまった人で、次にすることがちがう。 */
export function Welcome() {
  const { items, disposed, gone, today } = useCloset();
  const { go } = useNav();
  const [kept] = useState(recallCount);
  const guide = useRef(null);
  const add = () => go({ view: 'add' });
  const settings = () => go({ tab: 'settings', view: 'main', at: 'backup' });

  if (disposed.length) {
    return (
      <Page>
        <Empty icon={Shirt} title="いま持っている服がありません" text={`手放した服が${disposed.length}着あります。`}>
          <Button kind="main" icon={Plus} data-nav="first" onClick={add}>服を登録する</Button>
          <Button data-nav="disposed" onClick={() => go({ view: 'disposed' })}>手放した服を見る</Button>
        </Empty>
      </Page>
    );
  }
  const lost = looksLost({ items, gone, kept });
  // LINE などの中や、iPhone の Safari では、登録した服が後で消えたり、見えなくなったりする。登録する前に伝える。
  const inside = Boolean(inAppBrowser());
  const apple = !inside && isIos() && !isStandalone();
  const show = () => { guide.current.focus({ preventScroll: true }); guide.current.scrollIntoView({ block: 'start' }); };
  return (
    <Page width="max-w-xl" className="space-y-4">
      {inside && <InstallGuide />}
      {lost && (
        <Card className="!border-amber-300 !bg-amber-50">
          <h2 className="font-bold text-gray-900 leading-snug flex items-start gap-2"><AlertCircle size={20} className="shrink-0 mt-px" aria-hidden="true" /><span className="[text-wrap:balance]">服の記録が、この端末に見つかりません</span></h2>
          <p className="text-sm text-gray-800 leading-relaxed mt-2 mb-4">{jpDate(kept.date, today)}には{kept.n}着ありました。端末の空きが少ないときなどに、ブラウザが消すことがあります。書き出したファイルがあれば、元に戻せます。</p>
          <Button kind="blue" icon={FileUp} data-nav="import" onClick={settings}>書き出したファイルを読みこむ</Button>
        </Card>
      )}
      <Card className="text-center [text-wrap:balance]">
        <h2 className="text-lg font-bold text-gray-900 leading-snug">はじめの1着を登録しましょう</h2>
        <p className="text-sm text-gray-700 leading-relaxed mt-1.5">服の写真を撮るだけで、名前や色はAIが入れます。</p>
        <ol className="grid grid-cols-3 gap-2 my-4 short:my-3">
          {STEPS.map(([Icon, text], n) => (
            <li key={text} className="flex flex-col short:flex-row items-center short:justify-center gap-1.5 text-xs font-bold text-gray-800 leading-snug">
              <span className="shrink-0 w-12 h-12 short:w-9 short:h-9 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center"><Icon size={22} aria-hidden="true" /></span>
              <span>{n + 1}. {text}</span>
            </li>
          ))}
        </ol>
        {apple && <p className="text-xs text-gray-700 leading-relaxed mb-2">iPhoneやiPadでは、先にホーム画面に追加しておくと安心です。<button type="button" onClick={show} className="tap-44 px-1 py-1.5 font-bold text-blue-700 underline underline-offset-2">やり方を見る</button></p>}
        <Button kind="main" size="lg" full icon={Plus} data-nav="first" onClick={add}>はじめの服を登録する</Button>
        <p className="text-xs text-gray-600 leading-relaxed mt-3">写真は、何枚でもまとめて選べます。登録した内容は、この端末の中だけに残ります。</p>
      </Card>
      {!lost && (
        <Card>
          <p className="text-sm text-gray-700 leading-relaxed mb-3">{isIos() && isStandalone() ? 'Safariで登録した服は、自動では移りません。Safariのほうで書き出したファイルを読みこむと、続きから使えます。' : '前の端末で書き出したファイルがあれば、そこから始められます。'}</p>
          <Button kind="line" full icon={FileUp} data-nav="import" onClick={settings}>書き出したファイルを読みこむ</Button>
        </Card>
      )}
      {!inside && <div ref={guide} tabIndex={-1} className="outline-none"><InstallGuide /></div>}
    </Page>
  );
}

/** 服がまだ少ないとき、一覧の下に出す。1 着登録しただけでは、次に何をするとよいか分からないので。 */
export function AddMore() {
  const { active } = useCloset();
  const { go } = useNav();
  return (
    <div className="mt-5 text-center">
      <p className="text-sm text-gray-700 leading-relaxed mb-3 [text-wrap:balance]">{active.length < 2 ? '服が2着あると、AIがコーデを選べます。' : '服がふえるほど、AIが選べるコーデもふえます。'}写真は、何枚でもまとめて選べます。</p>
      <Button kind="tint" icon={Plus} data-nav="more" onClick={() => go({ view: 'add' })}>続けて服を登録する</Button>
    </div>
  );
}
