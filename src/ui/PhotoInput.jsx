import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2 } from 'lucide-react';
import { compressImage } from '../lib/image.js';
import { isIos } from '../pwa.js';
import { useInbox } from './inbox.js';
import { useToast } from './toast.jsx';
import { Button, cx } from './index.jsx';

// パソコンでは「カメラで撮る」を出さない。押しても、ファイルを選ぶ窓が開くだけになる。
const CAN_SHOOT = isIos() || /android/i.test(navigator.userAgent);

const isHeic = (f) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name || '');
const isPhoto = (f) => /^image\//.test(f.type) || isHeic(f) || !f.type;

/**
 * 写真を受けとる。選ぶ・撮る・貼りつける・落とす・ほかのアプリの「共有」の、どれから来ても同じ形にする。
 *
 *   const photos = usePhotoInput({ multiple: true, onPhotos: (list) => … });
 *   {photos.inputs}                       … 画面のどこかに 1 度だけ置く
 *   photos.choose() / photos.shoot()      … ボタンから呼ぶ（撮るのは photos.canShoot のときだけ見せる）
 *   photos.busy                           … 開いている途中か / photos.text … 「写真を開いています 2/5」
 *
 * list は [{ image, source }]。image は一覧用に縮めた写真（data URL）、source は元のファイル
 * （AI に渡すと、画面写真の小さな字も読める）。開けない写真は、わけを知らせてのぞく。
 *
 * ⚠️ 1 枚ずつ開く。いちどに開くと、10 枚で 1GB を超え、スマホではタブごと落ちる。
 */
export const usePhotoInput = ({ multiple = false, max = multiple ? 40 : 1, onPhotos }) => {
  const showToast = useToast();
  const [step, setStep] = useState(null);   // { done, all }
  const album = useRef(null);
  const camera = useRef(null);
  const alive = useRef(true);
  const send = useRef(onPhotos);
  send.current = onPhotos;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const take = useCallback(async (files) => {
    const all = [...files];
    const some = all.filter(isPhoto).slice(0, max);
    if (!some.length) { if (all.length) showToast('写真ではないファイルは使えません', 'error'); return; }
    const list = [];
    const bad = [];
    for (const [n, source] of some.entries()) {
      if (!alive.current) return;
      setStep({ done: n, all: some.length });
      try { list.push({ image: await compressImage(source), source }); } catch { bad.push(source); }
    }
    if (!alive.current) return;
    setStep(null);
    if (bad.some(isHeic)) showToast('この写真の形（HEIC）は、このブラウザでは開けません。JPEG か PNG にしてから、もう一度お試しください', 'error');
    else if (bad.length) showToast(`${bad.length > 1 || list.length ? `${bad.length}枚の写真` : 'この写真'}は開けませんでした。JPEG か PNG の写真でお試しください`, 'error');
    else if (all.length > max) showToast(max === 1 ? '写真は1枚だけ使います' : `1度に使えるのは${max}枚までです。残りは、あとから足してください`);
    if (list.length) send.current(list);
  }, [max, showToast]);
  useInbox(take);

  // 同じ写真をもう一度選んでも届くよう、選び終わったら空にする。
  const onChange = (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); };
  return {
    inputs: (
      <>
        <input ref={album} type="file" accept="image/*" multiple={multiple} onChange={onChange} className="hidden" aria-hidden="true" tabIndex={-1} />
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={onChange} className="hidden" aria-hidden="true" tabIndex={-1} />
      </>
    ),
    choose: () => album.current?.click(), shoot: () => camera.current?.click(), canShoot: CAN_SHOOT,
    busy: Boolean(step), text: step ? `写真を開いています${step.all > 1 ? ` ${step.done + 1}/${step.all}` : '…'}` : '',
  };
};

/** 写真を入れる枠。何も選んでいないときに、大きく出す。children は、枠の中に書く説明。 */
export function PhotoPick({ photos, chooseText = '写真を選ぶ', disabled, className, children }) {
  return (
    <div className={cx('rounded-3xl border-2 border-dashed border-gray-300 bg-white p-6 text-center space-y-4', className)}>
      {children}
      <div className="flex flex-col min-[400px]:flex-row justify-center gap-3">
        <Button kind="main" size="lg" icon={ImagePlus} busy={photos.busy} disabled={disabled} onClick={photos.choose}>{chooseText}</Button>
        {photos.canShoot && <Button kind="line" size="lg" icon={Camera} disabled={disabled || photos.busy} onClick={photos.shoot}>カメラで撮る</Button>}
      </div>
      {photos.busy
        ? <p role="status" className="text-sm text-gray-700 inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden="true" />{photos.text}</p>
        : <p className="hidden mouse:block text-xs text-gray-600">写真をこの画面に落としても、コピーした写真を Ctrl+V で貼りつけても入れられます</p>}
    </div>
  );
}
