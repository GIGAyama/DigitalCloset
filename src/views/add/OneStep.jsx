import React, { useCallback, useState } from 'react';
import { Copy, Info, Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { presetYear } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { ItemForm } from '../../ui/ItemForm.jsx';
import { PhotoViewer } from '../../ui/PhotoViewer.jsx';
import { AiStatus } from '../../ui/ai.jsx';
import { Button, Card, Name, Page, Photo } from '../../ui/index.jsx';
import { PhotoPanel } from './PhotoPanel.jsx';
import { Steady } from './Steady.jsx';
import { Words } from './Words.jsx';

const Note = ({ children, action }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white border border-gray-200 pl-4 pr-3 py-2.5">
    <p className="flex-1 min-w-[min(15rem,100%)] flex items-start gap-2 text-sm text-gray-800 leading-relaxed"><Info size={18} className="shrink-0 mt-0.5 text-blue-700" aria-hidden="true" /><span><Words>{children}</Words></span></p>
    {action}
  </div>
);

/** AI の読みとりが動いていないときの案内。することがあるときだけ出す。 */
function ReadNote({ item, input }) {
  const { ai, answer, photos } = item;
  if (ai.busy || !photos.length) return null;
  const read = (text) => <Button size="sm" kind="tint" icon={Sparkles} onClick={() => item.read()}>{text}</Button>;
  if (!answer.done) {
    return ai.error
      ? <Note action={read('もう一度読みとる')}>このまま手で入れても|登録できます。</Note>
      : <Note action={read('AIで読みとる')}>名前や色を写真から入れられます。|手で入れても登録できます。</Note>;
  }
  const rest = photos.filter((p) => !p.kind).length;
  return (
    <>
      {!answer.seen && <Note action={<Button size="sm" kind="tint" onClick={input.choose}>写真を足す</Button>}>服の写真も足してください。|いまは品質表示の写真だけです。</Note>}
      {/* 文字を読む部品だけが、通信の都合で取れなかったのかもしれない。そのときは、もう一度で読める。 */}
      {answer.textFailed && <Note action={read('もう一度読みとる')}>写真の文字は読めませんでした。|ブランドや値段は、|手で入れてください。</Note>}
      {rest > 0 && !answer.textFailed && <Note action={read('AIで読みとる')}>{`まだ読みとっていない|写真が${rest}枚あります。`}</Note>}
    </>
  );
}

/** よく似た、登録ずみの服。2 重に登録するのを防ぐための知らせで、登録は止めない。 */
function Twins({ ids }) {
  const { byId } = useCloset();
  const [big, setBig] = useState(null);
  const close = useCallback(() => setBig(null), []);
  const list = ids.map((id) => byId.get(id)).filter(Boolean).slice(0, 3);
  if (!list.length) return null;
  return (
    <section aria-label="よく似た服" className="rounded-2xl bg-white border border-gray-200 p-4">
      <p role="status" className="flex items-start gap-2 text-sm font-bold text-gray-900 mb-2"><Copy size={18} className="shrink-0 mt-0.5 text-blue-700" aria-hidden="true" />よく似た服がもう登録されています</p>
      <ul className="space-y-2">
        {list.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => setBig(i)} aria-label={`${i.name}の写真を大きく見る`} className="w-full flex items-center gap-3 text-left rounded-xl hover:bg-gray-50">
              <Photo src={i.imageUrl} className="shrink-0 w-14 h-14 rounded-xl" />
              <Name text={i.name} className="min-w-0 text-sm text-gray-800 line-clamp-2" />
            </button>
          </li>
        ))}
      </ul>
      <PhotoViewer src={big?.imageUrl} alt={big?.name} onClose={close} />
    </section>
  );
}

const yearHint = (year) => (year === presetYear('') ? '登録した年を入れてあります。ちがうときは直してください。' : String(year ?? '').trim() ? undefined : '空のままでも登録できます。');

/**
 * 1 着の登録。写真のすぐ下に入力欄を出し、AI を待たずに書きはじめられるようにする。
 * 広い画面と横向きのスマホでは、写真を左に置く（入力欄を送っても見えている）。
 */
export function OneStep({ item, input, busy, resumed, onReset, onRepick, onSplit, onSave }) {
  const { scroller } = useNav();
  const bar = (
    // 文字を大きくしているときは、2 段に分ける。横に並べたままだと、1 字ずつ折り返して、帯が画面の半分ほどになる。
    <div className="flex flex-wrap gap-3 sm:justify-end">
      <Button kind="line" disabled={busy} onClick={() => onSave(true)} className="flex-[1_1_8.5rem] sm:flex-none max-[279px]:basis-0 !px-2 sm:!px-5 max-[279px]:!px-1 max-[279px]:text-xs"><Words>保存して|続けて登録</Words></Button>
      <Button kind="main" data-save busy={busy} onClick={() => onSave(false)} className="flex-[1_1_8.5rem] sm:flex-none max-[279px]:basis-0 sm:min-w-[14rem] !px-2 max-[279px]:text-xs">保存する</Button>
    </div>
  );
  return (
    <Page width="max-w-5xl" bar={bar}>
      {resumed && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-blue-50 text-blue-900 pl-4 pr-3 py-2.5">
          <p className="flex-1 min-w-[9rem] text-sm font-bold">前の続きから始めます</p>
          <Button size="sm" kind="line" onClick={onReset}>はじめから</Button>
        </div>
      )}
      <Steady scroller={scroller}>
        <div className="grid gap-4 short:grid-cols-[2fr_3fr] md:grid-cols-[13rem_1fr] lg:grid-cols-[2fr_3fr] md:gap-6 items-start">
          {/* 写真が多いと画面より高くなる。はみ出したぶんは、この列だけを送って見られるようにする。
              18px は、上の余白 24px から、外へ広げた 6px を引いたもの。24px のままだと、右の欄より 6px 下がる。 */}
          <div className="min-w-0 short:sticky short:top-4 md:sticky md:top-[18px] short:max-h-[calc(100dvh-9rem)] md:max-h-[calc(100dvh-11rem)] short:overflow-y-auto md:overflow-y-auto short:p-1.5 short:-m-1.5 md:p-1.5 md:-m-1.5">
            <h2 data-step tabIndex={-1} className="sr-only">写真と服の情報</h2>
            <PhotoPanel item={item} input={input} onRepick={onRepick} onSplit={onSplit} />
          </div>
          <div className="min-w-0 flex flex-col gap-4">
            <AiStatus ai={item.ai} label="写真を読みとっています…" />
            <ReadNote item={item} input={input} />
            <Twins ids={item.answer.twins} />
            <Card className="max-sm:p-4" data-form>
              <ItemForm form={item.form} yearHint={yearHint(item.form.value.purchaseYear)} />
            </Card>
          </div>
        </div>
      </Steady>
    </Page>
  );
}
