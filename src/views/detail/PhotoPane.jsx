import React, { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus } from 'lucide-react';
import { useNav } from '../../nav.jsx';
import { Button, Photo, cx } from '../../ui/index.jsx';
import { PhotoViewer } from '../../ui/PhotoViewer.jsx';

// スマホでは、名前と「きょう着た」が、送らなくても見える高さに収める。
//   --row  … 2 枚目からの写真の列の高さ。そのぶん低くするので、写真を読み終わったときに、下の中身が動かない
//   --band … 名前と「きょう着た」の間に、AI の読みとりの案内が入る服の、その高さ
const HEIGHT = 'h-[clamp(7.5rem,calc(100dvh-23rem-var(--row)-var(--band)),calc(45dvh-var(--row)))] short:h-[calc(100dvh-8.5rem-var(--row))] lg:h-[calc(min(100dvh-12rem,40rem)-var(--row))]';

/** 前の服・次の服へ。一覧のいまの並びの順に進む。 */
function Stepper({ place, onStep }) {
  const step = (dir, name, Icon) => (
    <button type="button" data-nav={dir} aria-keyshortcuts={dir === 'prev' ? 'ArrowLeft' : 'ArrowRight'} onClick={() => onStep(dir, dir)}
      className="min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center gap-1 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-200 transition active:scale-95">
      {dir === 'prev' && <Icon size={18} className="shrink-0" aria-hidden="true" />}
      <span className="max-[279px]:sr-only">{name}</span>
      {dir === 'next' && <Icon size={18} className="shrink-0" aria-hidden="true" />}
    </button>
  );
  return (
    <nav aria-label="前の服・次の服" className="flex items-center justify-between gap-1 -mt-3 mb-1 short:mt-0 lg:mt-0">
      <span className="flex-1 -ml-2">{place.prev && step('prev', '前の服', ChevronLeft)}</span>
      <span className="text-xs text-gray-600" aria-hidden="true">{place.at} / {place.total}</span>
      <span className="sr-only">{place.total}着のうち{place.at}番目</span>
      <span className="flex-1 -mr-2 text-right">{place.next && step('next', '次の服', ChevronRight)}</span>
    </nav>
  );
}

/**
 * 服の写真。押すと、画面いっぱいで見られる。2 枚目からは下に小さく並べ、押すと入れかわる。
 *   more  … 2 枚目からの写真 / place … 一覧の並びの中の場所（無ければ、前の服・次の服を出さない）
 */
export function PhotoPane({ item, more, place, onStep, className }) {
  const { go } = useNav();
  const [at, setAt] = useState(0);
  const [big, setBig] = useState(false);
  const close = useCallback(() => setBig(false), []);
  const list = [item.imageUrl, ...more.map((p) => p.imageUrl)].filter(Boolean);
  const shown = at < list.length ? at : 0;
  const src = list[shown];
  const room = { '--row': list.length > 1 ? '4rem' : '0rem', '--band': item.todo && !item.disposedAt ? '5rem' : '0rem' };
  return (
    <div className={className} style={room}>
      {place && <Stepper place={place} onStep={onStep} />}
      {src
        ? (
          <button type="button" data-nav="photo" onClick={() => setBig(true)} aria-label={`${item.name}の写真を大きく見る`} className="block w-full rounded-3xl cursor-zoom-in">
            <Photo src={src} fit="contain" width={600} height={800} className={cx('w-full rounded-3xl', HEIGHT)} />
          </button>
        )
        : (
          <div className={cx('w-full rounded-3xl bg-gray-100 flex flex-col items-center justify-center gap-3 text-gray-600', HEIGHT)}>
            <p className="text-sm">写真がありません</p>
            <Button kind="line" icon={ImagePlus} data-nav="photo" onClick={() => go({ view: 'edit', id: item.id })}>写真を入れる</Button>
          </div>
        )}
      {list.length > 1 && (
        <div role="group" aria-label="ほかの写真" className="flex gap-2 overflow-x-auto scrollbar-hide p-1 pt-2 -mx-1 -mb-1">
          {list.map((url, n) => (
            <button key={n} type="button" aria-pressed={n === shown} aria-label={`${n + 1}枚目の写真を見る`} onClick={() => setAt(n)}
              className={cx('shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 transition active:scale-95', n === shown ? 'border-blue-700 ring-2 ring-blue-200' : 'border-transparent')}>
              <Photo src={url} className="w-full h-full" />
            </button>
          ))}
        </div>
      )}
      <PhotoViewer src={big ? src : ''} alt={item.name} onClose={close} />
    </div>
  );
}
