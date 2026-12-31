import React, { useId, useRef, useState } from 'react';
import { Shirt, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { heard } from '../../lib/coords.js';
import { Button, Card, Dialog, Field, IconButton, NameText, Photo, cx, inputClass } from '../../ui/index.jsx';
import { ItemPicker } from '../../ui/ItemPicker.jsx';
import { Situation, situationNames } from '../../ui/Situation.jsx';
import { WRAP } from './look.jsx';

/** 条件を 1 行にまとめる。何も選んでいなければ「おまかせ」。 */
const summary = ({ situation, text }, item) => [item && `主役は「${item.name}」`, ...situationNames(situation), text.trim() && `「${text.trim()}」`].filter(Boolean).join('・') || 'おまかせ';

/** 答えが出たあと、せまい画面で条件の代わりに出す 1 行。 */
export function CondSummary({ cond, onOpen, className }) {
  const { byId } = useCloset();
  const item = byId.get(cond.base);
  return (
    <Card className={cx('!p-3 flex flex-wrap items-center gap-3', className)}>
      {item && <Photo src={item.imageUrl} className="shrink-0 w-12 h-12 rounded-xl" />}
      <p className="flex-1 min-w-24 text-sm text-gray-800 leading-snug line-clamp-2">{summary(cond, item)}</p>
      <Button size="sm" kind="line" icon={SlidersHorizontal} onClick={onOpen} className="shrink-0 ml-auto">条件を変える</Button>
    </Card>
  );
}

/** 主役の服。選んであれば写真と名前を出す。 */
function MainItem({ id, onChange }) {
  const { active, byId } = useCloset();
  const [picking, setPicking] = useState(false);
  const box = useRef(null);
  const item = byId.get(id);
  const drop = () => { onChange(null); box.current.querySelector('button').focus(); };
  return (
    <div>
      <p className="text-xs font-bold text-gray-700 ml-1 mb-1.5">主役の服<span className="font-medium">（決めなくてもよい）</span></p>
      {/* 選ぶ前とあとで同じボタンを使う。入れかえると、窓を閉じたあとのフォーカスの戻り先が消える。 */}
      <div ref={box} className={item ? 'flex flex-wrap items-center gap-2 p-2 rounded-2xl bg-gray-50 border border-gray-200' : ''}>
        {item && <Photo src={item.imageUrl} className="shrink-0 w-16 h-16 rounded-xl" />}
        {item && <p className="flex-1 min-w-24 text-sm font-bold text-gray-900 leading-snug"><NameText text={item.name} />{item.place && <span className="block text-xs font-medium text-gray-700 mt-0.5">{item.place}</span>}</p>}
        <div className={item ? 'flex items-center ml-auto' : ''}>
          <Button kind="line" size={item ? 'sm' : 'md'} icon={item ? undefined : Shirt} full={!item} aria-label={item ? '主役の服を変える' : undefined} onClick={() => setPicking(true)}>{item ? '変える' : '主役の服を選ぶ'}</Button>
          {item && <IconButton label="主役の服を外す" icon={X} className="text-gray-600 hover:bg-gray-200" onClick={drop} />}
        </div>
      </div>
      <Dialog sheet open={picking} onClose={() => setPicking(false)} title="主役の服を選ぶ">
        <ItemPicker items={active} selected={[id]} onToggle={(x) => { onChange(x); setPicking(false); }} />
      </Dialog>
    </div>
  );
}

// 答えと横に並べる画面では、条件の板が画面より長くなることがある。中だけを送り、押すボタンはいつも見えるようにする。
const PANEL = '!p-0 flex flex-col overflow-hidden lg:max-h-[calc(100dvh-7rem)] short:max-h-[calc(100dvh-5rem)]';
const INSIDE = 'flex-1 min-h-0 p-5 space-y-5 lg:overflow-y-auto short:overflow-y-auto short:p-4 short:space-y-4';

/** コーデの条件。主役の服・場面・ことば。どれも決めなくてよい。 */
export function Conditions({ cond, onChange, onAsk, busy }) {
  const hint = useId();
  const got = heard(cond.text);
  return (
    <Card className={PANEL}>
      <div className={INSIDE}>
        <MainItem id={cond.base} onChange={(base) => onChange({ base })} />
        <div className={WRAP}><Situation value={cond.situation} onChange={(situation) => onChange({ situation })} /></div>
        <div>
          <Field label="ことばで伝える"><textarea rows={2} value={cond.text} onChange={(e) => onChange({ text: e.target.value })} aria-describedby={hint} placeholder="例: 赤い服を使いたい、スカートはなし、最高気温8度" className={inputClass} /></Field>
          <p id={hint} className="text-xs text-gray-700 mt-1.5 ml-1 leading-relaxed">{got.length ? <>伝わったこと：<b>{got.join('・')}</b></> : '色・服の種類・場面・気温が伝わります。使わない服は「〜はなし」と書きます。'}</p>
        </div>
      </div>
      <div className="shrink-0 px-5 pb-5 short:px-4 short:py-3 short:border-t border-gray-200">
        <Button kind="main" size="lg" full icon={Sparkles} busy={busy} data-save onClick={onAsk} className="short:min-h-[48px] short:!px-2 short:!text-sm">コーデを考えてもらう</Button>
      </div>
    </Card>
  );
}
