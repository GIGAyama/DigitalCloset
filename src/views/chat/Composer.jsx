import React from 'react';
import { Camera, ImagePlus, SendHorizontal, X } from 'lucide-react';
import { Button, IconButton, cx, inputClass } from '../../ui/index.jsx';
import { MODES } from './modes.js';

/** 変換を決めるだけの Enter か。終わりの知らせが先に届くブラウザでは、isComposing がもう false になっている。 */
const converting = (e) => e.nativeEvent.isComposing || e.keyCode === 229;

/** 書いた分だけ、4 行まで伸びる欄。うしろに同じ文を、欄と同じ折り返し方で置いて、その高さに合わせる。とても狭い画面では、1 段を全部使う。 */
function GrowingText({ value, onChange, onSend, label, placeholder, field }) {
  const box = 'col-start-1 row-start-1 max-h-[7.5rem]';
  return (
    <span className="grid flex-1 min-w-[5rem] max-[279px]:order-first max-[279px]:basis-full">
      <span aria-hidden="true" className={cx(inputClass, box, 'invisible whitespace-pre-wrap break-words [word-break:normal] overflow-hidden')}>{`${value} `}</span>
      <textarea ref={field} rows={1} value={value} aria-label={label} placeholder={placeholder} enterKeyHint="send" onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !converting(e)) { e.preventDefault(); onSend(); } }}
        className={cx(inputClass, box, 'block h-full resize-none placeholder:whitespace-nowrap')} />
    </span>
  );
}

/** 付けた写真。小さく見せて、× で外せる。 */
const Thumb = ({ photo, onRemove }) => (
  <span className="relative shrink-0">
    <img src={photo.image} alt="付けた写真" width={64} height={64} className="w-16 h-16 short:w-12 short:h-12 rounded-xl object-cover border border-gray-200" />
    <button type="button" aria-label="付けた写真を外す" title="付けた写真を外す" onClick={onRemove} className="tap-44 absolute top-1 right-1 w-6 h-6 rounded-full bg-gray-900 text-white flex items-center justify-center hover:bg-gray-700"><X size={14} aria-hidden="true" /></button>
  </span>
);

/**
 * 画面の下の帯。写真を付ける・書く・送る。
 * 写真が無いと始まらない使い方では、付けるまでは写真のボタンだけを出す。足りないまま送って、しかられることが無い。
 *   text・photo … 書きかけの文と、付けた写真 / started … もう話が始まっているか / pick・field … この帯と、書く欄（フォーカスを移すのに使う）
 */
export function Composer({ mode, text, photo, onText, onDrop, photos, busy, started, onSend, pick, field }) {
  const m = MODES[mode];
  const opening = photos.busy && <p role="status" className="w-full text-xs text-gray-700">{photos.text}</p>;
  const drop = () => { onDrop(); setTimeout(() => pick.current?.querySelector('button')?.focus()); };

  if (mode !== 'ask' && !photo) {
    return (
      <div ref={pick} className="flex flex-wrap justify-center gap-3">
        {opening}
        {/* 答えが出たあとは、答えの中のボタンが主役。こちらは控えめにする。 */}
        <Button kind={started ? 'line' : 'main'} icon={ImagePlus} busy={photos.busy} onClick={photos.choose} className="flex-auto sm:flex-none sm:w-64">{started ? '次の写真を選ぶ' : '写真を選ぶ'}</Button>
        {photos.canShoot && <Button kind="line" icon={Camera} disabled={photos.busy} onClick={photos.shoot} className="flex-auto sm:flex-none sm:w-48">カメラで撮る</Button>}
      </div>
    );
  }
  return (
    <div ref={pick} className="flex flex-wrap items-end gap-2">
      {opening}
      {photo ? <Thumb photo={photo} onRemove={drop} /> : <IconButton label="写真を付ける" icon={ImagePlus} size={22} disabled={photos.busy} onClick={photos.choose} className="mb-0.5 -ml-1 text-gray-700 hover:bg-gray-100" />}
      <GrowingText field={field} value={text} onChange={onText} onSend={onSend}
        label={mode === 'ask' ? '聞きたいこと' : 'ひとこと（なくてもよい）'} placeholder={mode === 'ask' && photo ? 'このまま聞けます' : m.hint} />
      {mode === 'ask'
        ? <IconButton label={m.run} icon={SendHorizontal} onClick={onSend} className="ml-auto mb-0.5 bg-blue-700 text-white hover:bg-blue-800 shadow-sm" />
        : <Button data-run kind="main" icon={m.icon} busy={busy} onClick={onSend} className="w-full sm:w-auto">{m.run}</Button>}
    </div>
  );
}
