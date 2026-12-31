/**
 * 設定。いちばん大事なのは、記録の書き出し。記録はこの端末にしか無いので、いつも上に置く。
 */
import React, { useEffect, useRef, useState } from 'react';
import { Archive, BookOpen, CheckCircle2, ClipboardCheck, Download, ExternalLink, Hourglass, Keyboard, PencilLine, Shirt, Sparkles } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { isDue } from '../lib/wishes.js';
import { useKept, useNav } from '../nav.jsx';
import { AiStatus, loadAi, useAi } from '../ui/ai.jsx';
import { Button, Card, Heading, Page } from '../ui/index.jsx';
import { InstallGuide } from '../ui/InstallGuide.jsx';
import { SHORTCUTS } from '../ui/shortcuts.js';
import { useToast } from '../ui/toast.jsx';
import { Backup } from './settings/Backup.jsx';
import { Forecast } from './settings/Forecast.jsx';
import { Options } from './settings/Options.jsx';
import { Refused } from './settings/Refused.jsx';
import { GoRow, Joined, Lead } from './settings/parts.jsx';

function Places() {
  const { active, disposed, wishes } = useCloset();
  const { go } = useNav();
  const to = (view) => ({ 'data-nav': view, onClick: () => go({ view }) });
  const thinking = wishes.filter((w) => w.state === 'thinking').length;
  const due = wishes.filter((w) => isDue(w)).length;
  const todo = active.filter((i) => i.todo).length;
  const unpriced = active.filter((i) => i.price === null).length;
  return (
    <Card>
      <Heading icon={Shirt}>服の整理</Heading>
      <div className="grid grid-cols-1 gap-2.5">
        {todo > 0 && <GoRow {...to('check')} icon={ClipboardCheck} title="登録した服を確かめる" note="まとめて登録した服の、名前や色を確かめます" count={`${todo}着`} />}
        {active.length > 0 && <GoRow {...to('fill')} icon={PencilLine} title="値段などをまとめて入れる" note={unpriced ? `値段の入っていない服が${unpriced}着あります` : '値段・購入年・サイズを、1着ずつ開かずに入れられます'} />}
        <GoRow {...to('wishes')} icon={Hourglass} title="考え中の服" note={due ? `${due}着は、買うかを決める日が来ています` : '買うかどうか、考えているもの'} count={`${thinking}着`} />
        <GoRow {...to('disposed')} icon={Archive} title="手放した服" note={<Joined list={['記録を見る', 'クローゼットに戻す']} />} count={`${disposed.length}着`} />
        <Refused />
      </div>
    </Card>
  );
}

function Ai() {
  const ai = useAi();
  const showToast = useToast();
  const [ready, setReady] = useState(null);   // null … まだ調べている
  const box = useRef(null);
  const pressed = useRef(false);
  useEffect(() => {
    let on = true;
    loadAi().then((m) => m.isAiReady()).catch(() => false).then((ok) => { if (on) setReady(ok); });
    return () => { on = false; };
  }, []);
  // 押したボタンは、待っている間は「やめる」に、済んだら文に代わる。フォーカスも、いっしょに移す。
  useEffect(() => {
    if (pressed.current && document.activeElement === document.body) box.current.querySelector('[tabindex], button')?.focus({ preventScroll: true });
  }, [ai.busy, ready]);
  const prepare = async () => {
    pressed.current = true;
    const kept = await ai.run(async (m) => {
      await m.prepareAi();
      // 部品を端末に残すところは、うしろで少し遅れて終わる。
      for (let n = 0; n < 10 && !(await m.isAiReady()); n += 1) await new Promise((r) => { setTimeout(r, 500); });
      return m.isAiReady();
    }, { photo: true, asked: true });
    if (kept === undefined) return;
    setReady(kept);
    if (!kept) showToast('AIは使えますが、端末に残せませんでした。空きが少ないのかもしれません', 'error');
  };
  return (
    <Card>
      <Heading icon={Sparkles}>AI</Heading>
      <Lead>AIは、この端末の中だけで動きます。写真も文も、外へは送りません。登録も料金もいらず、何回でも使えます。まちがえることもあるので、答えは確かめてから使ってください。</Lead>
      <div ref={box}>
        {ready && <p role="status" tabIndex={-1} className="mt-3 flex items-start gap-2 rounded-lg text-sm font-bold text-emerald-800"><CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />準備ができています。圏外でも使えます</p>}
        {ready === false && !ai.busy && (
          <>
            <Button kind="tint" icon={Download} full onClick={prepare} className="mt-4">AIの準備をしておく<span className="inline-block">（約50MB）</span></Button>
            <p className="text-xs text-gray-600 mt-2 leading-relaxed">写真を見るAIは、はじめの1回だけ読みこみがあります。Wi-{'\u2060'}Fiのある所で済ませておくと、外ですぐに使えます。</p>
          </>
        )}
        <AiStatus ai={ai} label="AIの準備をしています…" className="mt-4" />
      </div>
    </Card>
  );
}

const Keys = () => (
  <Card className="hidden mouse:block">
    <Heading icon={Keyboard}>キーボードの近道</Heading>
    <dl className="text-sm divide-y divide-gray-100">
      {SHORTCUTS.map(([key, what]) => (
        <div key={key} className="flex items-baseline gap-4 py-2">
          <dt className="shrink-0 w-28"><kbd className="font-sans text-xs font-bold text-gray-800 bg-gray-100 border border-gray-300 rounded-md px-2 py-1 whitespace-nowrap">{key}</kbd></dt>
          <dd className="text-gray-700 leading-relaxed">{what}</dd>
        </div>
      ))}
    </dl>
  </Card>
);

const About = () => (
  <Card>
    <Heading icon={BookOpen}>このアプリについて</Heading>
    <Lead>登録した服と記録は、この端末の、このブラウザの中にだけあります。ほかの人には見えません。ほかの端末やブラウザで開いても、出てきません。</Lead>
    <p className="text-sm text-gray-700 leading-relaxed mt-2">使い方は、giga-school.com に書いています。</p>
    <a href="https://giga-school.com/apps/digitalcloset/" target="_blank" rel="noopener noreferrer"
      className="mt-4 w-full min-h-[48px] px-4 py-2.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-gray-200 shadow-sm text-sm font-bold text-gray-700 hover:bg-gray-50 transition active:scale-[0.97]">
      <span>使い方を読む</span><ExternalLink size={16} className="shrink-0" aria-hidden="true" /><span className="sr-only">（新しいタブで開きます）</span>
    </a>
  </Card>
);

/** at … 'backup' なら、書き出しと読みこみの所から見せる。上に「ホーム画面に追加する」があると、来たわけの所が画面の外になる。 */
export default function SettingsView({ at }) {
  const backup = useRef(null);
  const [landed, setLanded] = useKept('landed', false);
  useEffect(() => {
    if (landed) return;   // 戻ってきたときは、元の場所のまま
    setLanded(true);
    if (at === 'backup') backup.current.scrollIntoView({ block: 'start' });
  }, [at, landed, setLanded]);
  return (
    <Page width="max-w-xl lg:max-w-5xl">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5 lg:items-start max-[279px]:[&_section]:p-3">
        <div className="grid grid-cols-1 gap-4 lg:gap-5"><InstallGuide /><div ref={backup} className="scroll-mt-3"><Backup /></div><Places /><Forecast /></div>
        <div className="grid grid-cols-1 gap-4 lg:gap-5"><Options /><Ai /><Keys /><About /></div>
      </div>
    </Page>
  );
}
