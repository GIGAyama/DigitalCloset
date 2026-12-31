import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Crop, ImagePlus, LayoutGrid, Loader2, Trash2, ZoomIn } from 'lucide-react';
import { PhotoEditor } from '../../ui/PhotoEditor.jsx';
import { usePhotoInput } from '../../ui/PhotoInput.jsx';
import { PhotoViewer } from '../../ui/PhotoViewer.jsx';
import { useAnnounce, useToast } from '../../ui/toast.jsx';
import { Button, Photo, cx } from '../../ui/index.jsx';

const nameOf = (n) => (n ? `${n + 1}枚目の写真` : '一覧に使う写真');

/**
 * 服の写真を直す所。選んだ 1 枚を大きめに出し、その写真にできることを並べる。
 *   shots … [{ key, id?, imageUrl, full, source? }]。先頭が、一覧に使う写真
 *     id     … 端末に保存してある、2 枚目からの写真の ID
 *     full   … 切り抜く前の写真。切り抜きは、いつもここからやり直せる
 *     source … 縮める前のファイル（いま足した写真だけ）
 *   lost  … 2 枚目からの写真を読めなかったか / onOpening(足した写真を開いている途中か)
 */
export function Photos({ name, shots, setShots, lost, onOpening }) {
  const say = useAnnounce();
  const showToast = useToast();
  const box = useRef(null);
  const [picked, setPicked] = useState('');
  const [viewing, setViewing] = useState(false);
  const [cutting, setCutting] = useState(null);   // 切り抜いている写真
  // 毎回ちがう関数を渡すと、うしろで画面が描き直されたときに、大きくした写真が元へ戻る。
  const closeView = useCallback(() => setViewing(false), []);
  const photos = usePhotoInput({
    multiple: true,
    onPhotos: (list) => {
      const added = list.map(({ image, source }) => ({ key: crypto.randomUUID(), imageUrl: image, full: image, source }));
      setShots((now) => [...now, ...added]);
      setPicked(added[0].key);
      say(`写真を${added.length}枚足しました`);
    },
  });
  useEffect(() => { onOpening(photos.busy); }, [photos.busy, onOpening]);
  const at = Math.max(0, shots.findIndex((p) => p.key === picked));
  const shot = shots[at];

  // 押したボタンが画面から無くなると、キーボードの居場所も無くなる。この部品のはじめのボタンへ移す。
  const keepFocus = () => setTimeout(() => { if (document.activeElement === document.body) box.current?.querySelector('button')?.focus({ preventScroll: true }); });
  const useInList = () => {
    setShots((now) => [shot, ...now.filter((p) => p.key !== shot.key)]);
    setPicked(shot.key);
    say('一覧に使う写真にしました');
    keepFocus();
  };
  const remove = () => {
    setShots((now) => now.filter((p) => p.key !== shot.key));
    setPicked('');
    keepFocus();
    showToast('写真を消しました', 'info', { action: { label: '元に戻す', run: () => { setShots((now) => [...now.slice(0, at), shot, ...now.slice(at)]); setPicked(shot.key); } } });
  };
  const cut = (imageUrl) => { setShots((now) => now.map((p) => (p.key === cutting.key ? { ...p, imageUrl } : p))); setCutting(null); };

  // 足す 2 つは、行が分かれないように組にする。せまい画面で「消す」の隣に来ると、押しまちがえる。
  const more = (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" kind="line" icon={ImagePlus} busy={photos.busy} onClick={photos.choose}>{shot ? '写真を足す' : '写真を選ぶ'}</Button>
      {photos.canShoot && <Button size="sm" kind="line" icon={Camera} disabled={photos.busy} onClick={photos.shoot}>撮る</Button>}
    </div>
  );
  return (
    <div ref={box}>
      {photos.inputs}
      <div className="flex flex-wrap gap-3 md:flex-col short:flex-col">
        {shot
          ? (
            <button type="button" onClick={() => setViewing(true)} aria-label={`${nameOf(at)}を大きく見る`} className="relative shrink-0 self-start w-28 md:w-full md:max-w-[min(22rem,40dvh)] short:w-full short:max-w-none aspect-square rounded-2xl overflow-hidden border border-gray-200 active:scale-[0.98] transition">
              {/* 一覧に使う写真は、一覧と同じ切れ方で見せる。ほかの写真は、端まで見せる。 */}
              <Photo src={shot.imageUrl} fit={at ? 'contain' : 'cover'} className="w-full h-full" />
              <span className="absolute right-1.5 bottom-1.5 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"><ZoomIn size={16} aria-hidden="true" /></span>
            </button>
          )
          : <Photo src="" className="shrink-0 w-28 aspect-square rounded-2xl border border-gray-200" />}
        <div className="flex-1 min-w-[min(8rem,100%)]">
          <p className="text-xs font-bold text-gray-700 mb-2">{shot ? nameOf(at) : 'まだ写真がありません'}</p>
          <div className="flex flex-wrap gap-2">
            {at > 0 && <Button size="sm" kind="tint" icon={LayoutGrid} onClick={useInList}>一覧に使う写真にする</Button>}
            {shot && <Button size="sm" icon={Crop} onClick={() => setCutting(shot)}>切り抜く・回す</Button>}
            {shot && <Button size="sm" icon={Trash2} onClick={remove}>消す</Button>}
            {more}
          </div>
          {photos.busy && <p role="status" className="mt-2 text-xs text-gray-700 inline-flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{photos.text}</p>}
        </div>
      </div>
      {shots.length > 1 && (
        <div role="group" aria-label="直す写真を選ぶ" className="flex gap-2 overflow-x-auto scrollbar-hide mt-2 -mx-1 px-1 py-1">
          {shots.map((p, n) => (
            <button key={p.key} type="button" aria-pressed={n === at} aria-label={nameOf(n)} onClick={() => setPicked(p.key)}
              className={cx('relative shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 transition active:scale-95', n === at ? 'border-blue-700 ring-2 ring-blue-200' : 'border-gray-200')}>
              <Photo src={p.imageUrl} className="w-full h-full" />
              {n === 0 && <span className="absolute inset-x-0 bottom-0 bg-gray-900 text-white text-xs font-bold leading-tight text-center">一覧</span>}
            </button>
          ))}
        </div>
      )}
      {lost && <p role="alert" className="mt-2 text-xs font-bold text-red-700 leading-relaxed">2枚目からの写真を読みこめませんでした。画面を開き直すと、出ることがあります。</p>}
      <PhotoViewer src={viewing ? shot?.imageUrl : ''} alt={name} onClose={closeView} />
      <PhotoEditor src={cutting && (cutting.source || cutting.full)} onDone={cut} onClose={() => setCutting(null)} />
    </div>
  );
}
