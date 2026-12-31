import React from 'react';
import { CheckCircle2, Layers, Shirt } from 'lucide-react';
import { PhotoPick } from '../../ui/PhotoInput.jsx';
import { Button, Page, Photo, cx } from '../../ui/index.jsx';
import { Words } from './Words.jsx';

/**
 * はじめの画面。写真を選ぶ。
 *   done … 続けて登録しているとき、いままでに登録した数
 *   onBack … 書きかけがあるとき（写真の選びなおしで来たとき）だけ渡す。入力の画面へ戻る
 */
export function PickStep({ input, done, onSkip, onBack, onFinish }) {
  return (
    <Page className="space-y-4">
      {done > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-white border border-gray-200 pl-4 pr-2 py-2">
          <p className="flex-1 min-w-[10rem] text-sm font-bold text-gray-800 flex items-center gap-2"><CheckCircle2 size={18} className="shrink-0 text-emerald-700" aria-hidden="true" /><span><Words>{`${done}着を登録しました。|次の服をどうぞ`}</Words></span></p>
          <Button size="sm" kind="line" onClick={onFinish}>登録を終える</Button>
        </div>
      )}
      <div data-step="button">
        <PhotoPick photos={input} className="md:py-12">
          <p className="font-bold text-gray-900 leading-relaxed"><Words>服の写真か、|通販の商品ページの|画面写真を|選んでください</Words></p>
          <p className="text-sm text-gray-700 leading-relaxed text-balance">何枚でも選べます。商品ページの画面写真なら、ブランド・値段・素材も読みとります。</p>
        </PhotoPick>
      </div>
      <div className="text-center">
        {onBack ? <Button onClick={onBack}>選びなおさずに、入力に戻る</Button> : <Button size="sm" kind="line" disabled={input.busy} onClick={onSkip}>写真なしで登録する</Button>}
      </div>
    </Page>
  );
}

// 小さなスマホでも横向きでも、下の 2 つのボタンまで見えるだけの大きさと枚数にする。
const SHOWN = 11;
const THUMB = 'w-16 h-16 short:w-12 short:h-12 max-[279px]:w-9 max-[279px]:h-9';

const Answer = ({ main, icon: Icon, title, text, onClick }) => (
  <button type="button" onClick={onClick}
    className={cx('w-full flex items-center gap-4 max-[279px]:gap-2.5 text-left rounded-2xl px-5 max-[279px]:px-3 transition active:scale-[0.98] shadow-sm border', main ? 'py-6 bg-gray-900 border-gray-900 text-white hover:bg-gray-800' : 'py-4 bg-white border-gray-300 text-gray-900 hover:bg-gray-50')}>
    <Icon size={main ? 32 : 26} className="shrink-0" aria-hidden="true" />
    <span className="min-w-0"><span className={cx('block font-bold', main && 'text-lg leading-snug')}>{title}</span><span className={cx('block text-sm mt-0.5 leading-relaxed', main ? 'text-gray-200' : 'text-gray-700')}>{text}</span></span>
  </button>
);

/** 何枚か選んだとき。同じ服の写真か、べつべつの服かは、写真からは決められないので聞く。 */
export function AskStep({ list, onOne, onMany, onRepick }) {
  const n = list.length;
  const answers = [
    <Answer key="one" main={n < 5} icon={Shirt} title="1着の服の写真" text="前・後ろ・品質表示などを、1着にまとめます" onClick={onOne} />,
    <Answer key="many" main={n >= 5} icon={Layers} title={<Words>{`べつべつの服|（${n}着）`}</Words>} text="写真1枚を、1着ずつ登録します" onClick={onMany} />,
  ];
  return (
    <Page width="max-w-xl" className="space-y-4">
      <h2 data-step tabIndex={-1} className="text-lg font-bold text-gray-900 outline-none">この{n}枚は？</h2>
      <ul className="flex flex-wrap gap-2" aria-label={`選んだ写真${n}枚`}>
        {list.slice(0, n > SHOWN + 1 ? SHOWN : n).map((p) => <li key={p.id}><Photo src={p.image} className={cx(THUMB, 'rounded-xl')} /></li>)}
        {n > SHOWN + 1 && <li className={cx(THUMB, 'rounded-xl bg-gray-200 text-gray-800 text-xs font-bold flex flex-col items-center justify-center text-center')}><span>ほか</span><span>{n - SHOWN}枚</span></li>}
      </ul>
      <div className="grid grid-cols-1 gap-3 short:grid-cols-2">{n >= 5 ? answers.reverse() : answers}</div>
      <div className="text-center"><Button size="sm" kind="line" onClick={onRepick}>写真を選びなおす</Button></div>
    </Page>
  );
}
