import React from 'react';
import { Check, ChevronRight, CloudOff, CloudSun, Loader2, MapPin, RefreshCw, X } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ago } from '../../lib/date.js';
import { useNav } from '../../nav.jsx';
import { Button, IconButton, Name, Photo, cx } from '../../ui/index.jsx';
import { shield } from '../../ui/press.js';
import { situationNames } from '../../ui/Situation.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useOutfit } from '../../ui/useOutfit.js';
import { usePlaceDialog } from '../../weather/PlaceDialog.jsx';
import { Sky, Source, Temps, WeatherIcon, timeOf } from '../../weather/Weather.jsx';
import { COUNT } from '../coord/useAnswers.js';
import { usePicks } from '../coord/usePicks.js';
import { PICKS_BOX, keep } from './memory.js';

// 天気と 3 組は、横に入れば並べ、入らなければ縦に積む。写真とボタン、ボタンどうしも同じ。
// 画面の幅では分けない。文字を大きくしている人の画面では、同じ幅でも入らないことがある。
const PAIR = 'min-w-0 flex flex-wrap items-center justify-center gap-2 xl:gap-3';
const PICTURE = 'flex-[0_1_6rem] short:flex-[0_1_5rem] lg:flex-[0_1_7rem] min-w-0 aspect-square rounded-xl';
const BUTTONS = 'flex-1 basis-[44px] min-w-0 flex flex-wrap gap-1.5';
const SMALL = 'flex-1 min-w-[44px] min-h-[40px] !px-1';

/** 1 組。写真を押すと、選んだわけと、服の名前を見に行く。 */
function Pick({ outfit, name, date, nav, onOpen }) {
  const { byId } = useCloset();
  const { when, worn, wear, saved, save, open, busy } = useOutfit({ ...outfit, date });
  const names = outfit.itemIds.map((id) => byId.get(id)?.name);
  // 着たボタンは押せなくなるので、フォーカスをとなりの「保存」に移す。
  const wearIt = async (e) => {
    const next = e.currentTarget.nextElementSibling;
    if (await wear()) next.focus({ preventScroll: true });
  };
  return (
    <li className={PAIR}>
      <button type="button" data-nav={nav} onClick={onOpen} aria-label={`${name}。${names.join('、')}。選んだわけを見る`}
        className={cx(PICTURE, 'flex flex-col justify-center gap-0.5 hover:opacity-80 transition active:scale-95')}>
        {outfit.rows.map((ids) => (
          <span key={ids.join()} className="flex justify-center gap-0.5">
            {ids.map((id) => <span key={id} title={byId.get(id)?.name} className="flex-1 max-w-[calc(50%-1px)]"><Photo src={byId.get(id)?.imageUrl} className="aspect-square rounded-lg" /></span>)}
          </span>
        ))}
      </button>
      <div className={BUTTONS} onClickCapture={shield}>
        <span aria-hidden="true" className="hidden xl:block basis-full"><Name text={names.join('、')} className="text-xs text-gray-700 leading-relaxed line-clamp-2" /></span>
        {worn ? <Button size="sm" disabled className={SMALL} aria-label={`${name}は、${when}の服に入れました`}>着た</Button>
          : <Button size="sm" kind="main" className={SMALL} aria-label={`${name}を${when}着る`} onClick={wearIt}>着る</Button>}
        {saved ? <Button size="sm" data-nav={`saved-${saved.id}`} className={SMALL} aria-label={`${name}は保存ずみ。コーデを開く`} onClick={open}><Check size={18} aria-hidden="true" /></Button>
          : <Button size="sm" kind="tint" className={SMALL} busy={busy} aria-label={`${name}をコーデに保存`} onClick={save}>保存</Button>}
      </div>
    </li>
  );
}
const Blank = () => <li aria-hidden="true" className={PAIR}><span className={cx(PICTURE, 'bg-gray-100 animate-pulse')} /><span className={BUTTONS}>{[0, 1].map((n) => <span key={n} className={cx(SMALL, 'rounded-lg bg-gray-100 animate-pulse')} />)}</span></li>;

/** 見出しと、その日の天気。都市をまだ選んでいなければ、選べることを伝える。 */
function Head({ day, weather, situation, onOpen, onPlace }) {
  const { place, status, day: sky, at, failed, busy, retry } = weather;
  const waiting = status === 'loading';
  const about = [place?.name, ...situationNames(situation)].filter(Boolean).join('・');
  return (
    <div className="flex-1 basis-[13rem] lg:basis-[17rem] short:!basis-[9.5rem] min-w-0 flex items-start gap-3 min-h-[3.75rem]">
      <span className="shrink-0 mt-1.5 max-[359px]:hidden short:hidden" aria-hidden="true">
        {sky ? <WeatherIcon kind={sky.kind} size={32} /> : waiting ? <Loader2 size={32} className="animate-spin text-gray-500" /> : place ? <CloudOff size={32} className="text-gray-600" /> : <CloudSun size={32} className="text-amber-600" />}
      </span>
      <div className="flex-1 min-w-0 text-xs text-gray-700 leading-snug">
        <h2 className="pr-9 md:pr-0 short:pr-0">
          <button type="button" data-nav="picks" onClick={onOpen} className="tap-44 inline-flex items-center font-bold text-blue-700 hover:underline underline-offset-2">{day}のおすすめ<ChevronRight size={16} className="shrink-0" aria-hidden="true" /><span className="sr-only">わけと、ほかの案を見る</span></button>
        </h2>
        {sky ? (
          <>
            <p className="flex flex-wrap items-baseline gap-x-2 pr-9 md:pr-0 short:pr-0"><b className="text-sm short:text-xs text-gray-900 leading-snug"><Sky text={sky.text} /></b><span>{about}</span></p>
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <Temps day={sky} />
              <Source />
            </div>
            {failed && <p role="status">{timeOf(at)}の予報です</p>}
          </>
        ) : waiting ? <p role="status">{place.name}の天気予報を見ています…</p> : place ? (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1">{place.name}の天気予報を取れませんでした<Button size="sm" kind="line" icon={RefreshCw} busy={busy} onClick={retry}>もう一度</Button></div>
        ) : <Button size="sm" kind="tint" icon={MapPin} data-nav="place" onClick={onPlace} className="mt-1">都市を選んで、天気に合わせる</Button>}
      </div>
    </div>
  );
}

/**
 * 一覧の上に出す、その日のおすすめ 3 組。アプリを開いたら、すぐに見えて、1 回押すだけで着た記録と保存ができるように。
 * 選んだわけは、ここには書かない（コーデのタブにある）。1 組も作れないときは、何も出さない。
 *   date … 着る日。夜は、あしたになる / onClose … 閉じる
 */
export default function Picks({ date, onClose }) {
  const { today } = useCloset();
  const { go } = useNav();
  const showToast = useToast();
  const { weather, situation, shown, from, waiting } = usePicks(date);
  const [dialog, askPlace] = usePlaceDialog();
  const day = ago(date, today);
  if (!waiting && !shown.length) return null;

  const open = (pick) => go({ tab: 'coord', view: 'main', pick, ahead: date !== today });
  const close = () => {
    keep('picks_closed', today);
    document.querySelector('[data-nav="today"]')?.focus({ preventScroll: true });
    onClose();
    const never = () => { keep('picks', 'off'); showToast('一覧には、もう出しません。「設定」で、また出せます', 'success'); };
    showToast('おすすめを閉じました。あした、また出します', 'info', { action: { label: 'もう出さない', run: never } });
  };
  return (
    <section aria-label={`${day}のおすすめ`} aria-busy={waiting} className={cx(PICKS_BOX, 'relative flex flex-wrap content-center items-center gap-x-4 gap-y-2 p-3 short:!gap-x-3 short:!py-2')}>
      <Head day={day} weather={weather} situation={situation} onOpen={() => open(null)} onPlace={askPlace} />
      <ul className="flex-[99] basis-[22.5rem] short:!basis-[19.5rem] min-w-0 grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] max-[279px]:grid-cols-1 gap-2 md:gap-4 min-[740px]:pr-9 short:!gap-2 short:!pr-8">
        {waiting ? Array.from({ length: COUNT }, (_, n) => <Blank key={n} />)
          : shown.map((o, n) => <Pick key={o.itemIds.join()} outfit={o} name={`案${from + n + 1}`} date={date} nav={`pick-${n}`} onOpen={() => open(n)} />)}
      </ul>
      <IconButton label={`${day}のおすすめを閉じる`} icon={X} size={18} onClick={close} className="absolute top-0 right-0 text-gray-600 hover:bg-gray-100 hover:text-gray-900" />
      {dialog}
    </section>
  );
}
