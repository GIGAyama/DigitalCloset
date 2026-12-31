import React from 'react';
import { CircleAlert, CirclePause, ImagePlus, Pencil, RotateCcw } from 'lucide-react';
import { Button } from '../../ui/index.jsx';
import { AskReply } from './AskReply.jsx';
import { ReverseReply } from './ReverseReply.jsx';
import { StopperReply } from './StopperReply.jsx';

const REPLIES = { ask: AskReply, stopper: StopperReply, reverse: ReverseReply };

/** 答えが無いまま終わったとき。書いた文と写真は話の中に残っているので、入れ直さなくても続けられる。 */
function NoReply({ turn, error, onRetry, onRewrite }) {
  const failed = Boolean(turn.error);
  const Icon = failed ? CircleAlert : CirclePause;
  const swap = failed && turn.ask.photo;
  return (
    <div className={`px-4 py-3 rounded-2xl rounded-tl-md fc-outline ${failed ? 'bg-red-50 text-red-900' : 'bg-white border border-gray-200 text-gray-800'}`}>
      <div className="flex items-start gap-2.5">
        <Icon size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 text-sm leading-relaxed">
          <p className="font-bold">{failed ? 'うまくいきませんでした' : turn.halted ? 'とちゅうでやめました' : '答えが出る前に、この画面を離れました'}</p>
          {error && !error.startsWith('うまくいきませんでした') && <p>{error}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button kind="line" icon={RotateCcw} onClick={onRetry}>もう一度試す</Button>
        <Button kind="line" icon={swap ? ImagePlus : Pencil} onClick={() => onRewrite(swap)}>{swap ? '写真を選び直す' : '書き直す'}</Button>
      </div>
    </div>
  );
}

/**
 * 話の 1 回分。自分の質問は右、答えは左。
 *   waiting … いま答えを待っているか / error … 答えられなかったわけ（turn.error より詳しく分かったとき）
 */
export function Turn({ mode, turn, waiting, error, onView, onRetry, onRewrite }) {
  const { text, photo } = turn.ask;
  const Reply = REPLIES[mode];
  return (
    <div className="space-y-3">
      <div className="flex flex-col items-end gap-2 pl-10">
        <h3 className="sr-only">あなた</h3>
        {photo && (
          <button type="button" aria-label="付けた写真を大きく見る" onClick={() => onView({ src: photo.image, alt: '付けた写真' })} className="rounded-2xl">
            <img src={photo.image} alt="" width={176} height={176} className="h-44 short:h-28 w-auto max-w-full object-cover rounded-2xl border border-gray-200" />
          </button>
        )}
        {text && <p className="max-w-full px-4 py-2.5 rounded-2xl rounded-tr-md bg-blue-700 text-white text-base leading-relaxed whitespace-pre-wrap break-words fc-outline">{text}</p>}
      </div>
      {!waiting && (
        <div id={`reply-${turn.id}`} tabIndex={-1} className="scroll-mt-36 [@media(max-height:480px)]:scroll-mt-4 rounded-3xl">
          <h3 className="sr-only">AI</h3>
          {turn.reply ? <Reply turn={turn} onView={onView} /> : <NoReply turn={turn} error={error || turn.error} onRetry={onRetry} onRewrite={onRewrite} />}
        </div>
      )}
    </div>
  );
}
