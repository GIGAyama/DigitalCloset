import React, { useCallback, useState } from 'react';
import { Camera, Crop, ImagePlus, Images, Layers, Loader2, RotateCcw, Shirt, Trash2, ZoomIn } from 'lucide-react';
import { wayOf, urlOf } from '../../lib/newItem.js';
import { PhotoEditor } from '../../ui/PhotoEditor.jsx';
import { PhotoViewer } from '../../ui/PhotoViewer.jsx';
import { Button, Chips, Photo, cx } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';
import { Words } from './Words.jsx';

const WAYS = [['crop', '服だけ'], ['image', '画面のまま'], ['own', '自分で切り抜く']];

/** 大きく見る写真。縮めた写真では商品ページの字が読めないので、元のファイルを見せる。返り値は [写真の宛名, 見る, 閉じる]。 */
const useOriginal = () => {
  const [url, setUrl] = useState('');
  const close = useCallback(() => setUrl((u) => { if (u.startsWith('blob:')) URL.revokeObjectURL(u); return ''; }), []);
  return [url, ({ source }) => setUrl(source instanceof Blob ? URL.createObjectURL(source) : source), close];
};

/** 写真が無いとき。入力のじゃまにならない大きさで、写真の入れ口を残しておく。 */
const NoPhoto = ({ input }) => (
  <section aria-label="写真" className="rounded-3xl border-2 border-dashed border-gray-300 bg-white p-4 text-center">
    <p className="text-sm text-gray-700 mb-3"><Words>写真がまだありません。|なくても登録できます。</Words></p>
    <div className="flex flex-wrap justify-center gap-2">
      <Button kind="line" icon={ImagePlus} busy={input.busy} onClick={input.choose}>写真を選ぶ</Button>
      {input.canShoot && <Button kind="line" icon={Camera} disabled={input.busy} onClick={input.shoot}>カメラで撮る</Button>}
    </div>
  </section>
);

/** 小さく並べた写真の 1 枚。押すと、大きいほうに出る。 */
const Thumb = ({ photo, n, on, isCover, onClick }) => (
  <button type="button" aria-pressed={on} onClick={onClick} aria-label={`${n}枚目の写真${isCover ? '（一覧に使う写真）' : photo.keep ? '' : '（残さない）'}`}
    className={cx('relative w-14 h-14 rounded-xl overflow-hidden border-2 transition active:scale-95', on ? 'border-blue-700 ring-2 ring-blue-200' : 'border-gray-200')}>
    <Photo src={urlOf(photo, isCover)} className={cx('w-full h-full', !photo.keep && !isCover && 'opacity-40')} />
    {(isCover || !photo.keep) && <span className={cx('absolute inset-x-0 bottom-0 text-xs font-bold text-white', isCover ? 'bg-gray-900' : 'bg-gray-600')}>{isCover ? '一覧' : '残さない'}</span>}
  </button>
);

/**
 * 登録する服の写真。1 枚を大きく、何枚もあるときは下に小さく並べる。
 *   item … useNewItem() の返り値 / input … usePhotoInput() の返り値
 *   onRepick 写真を選びなおす / onSplit べつべつの服に分ける（何枚もあって、まだ何も書いていないとき）
 */
export function PhotoPanel({ item, input, onRepick, onSplit }) {
  const showToast = useToast();
  const [at, setAt] = useState('');
  const [editing, setEditing] = useState(null);
  const [original, seeOriginal, closeOriginal] = useOriginal();
  const { photos, cover } = item;
  if (!photos.length) return <NoPhoto input={input} />;

  const photo = photos.find((p) => p.id === at) || cover;
  const isCover = photo === cover;
  const several = photos.length > 1;
  const way = wayOf(photo, isCover);
  const setWay = (use) => { if (use === 'own') setEditing(photo); else item.change(photo.id, { use }); };
  const remove = () => {
    const place = photos.indexOf(photo);
    item.remove(photo.id);
    showToast('写真を1枚外しました', 'info', { action: { label: '元に戻す', run: () => item.putBack(photo, place) } });
  };
  return (
    <section aria-label="写真" className="space-y-3 md:max-w-[46dvh] md:mx-auto">
      <div className="flex flex-wrap short:flex-col md:flex-col items-start gap-3">
        <button type="button" onClick={() => seeOriginal(photo)} aria-label="元の写真を大きく見る"
          className="flex-[4_1_8.25rem] short:flex-none md:flex-none short:w-full md:w-full short:mx-auto max-w-[38dvh] md:max-w-none rounded-3xl text-center">
          <span className="relative block rounded-3xl overflow-hidden border border-gray-200 bg-white">
            <Photo src={urlOf(photo, isCover)} fit={isCover ? 'cover' : 'contain'} className="aspect-square w-full" />
            <span className="absolute right-2 top-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center"><ZoomIn size={16} aria-hidden="true" /></span>
          </span>
          {isCover && <span className="block text-xs text-gray-600 mt-1">一覧に出る形</span>}
        </button>
        <div className="flex-[1_1_8.75rem] short:flex-none md:flex-none short:w-full md:w-full flex flex-col lg:flex-row lg:flex-wrap lg:justify-center gap-2 [&>button]:px-2 lg:[&>button]:px-3">
          {!isCover && <Button size="sm" kind="tint" icon={Shirt} onClick={() => item.choose(photo.id)}>一覧に使う</Button>}
          {photo.kind !== 'page' && <Button size="sm" kind="line" icon={Crop} onClick={() => setEditing(photo)}>切り抜く・回す</Button>}
          {photo.kind !== 'page' && way === 'own' && <Button size="sm" kind="line" icon={RotateCcw} onClick={() => setWay('image')}>元の写真に戻す</Button>}
          {several
            ? <Button size="sm" kind="line" icon={Trash2} onClick={remove}>この写真を外す</Button>
            : <Button size="sm" kind="line" icon={ImagePlus} busy={input.busy} onClick={input.choose}>写真を足す</Button>}
          {isCover && <Button size="sm" kind="line" icon={Images} onClick={onRepick}>写真を選びなおす</Button>}
          {isCover && several && onSplit && <Button size="sm" kind="line" icon={Layers} onClick={onSplit}><Words>べつべつの|服に分ける</Words></Button>}
        </div>
      </div>

      {photo.kind === 'page' && (
        <div>
          <p className="text-xs font-bold text-gray-700 mb-2"><Words>{`商品ページの写真です。|${isCover ? '一覧に使うのは' : '残すのは'}`}</Words></p>
          <Chips wrap label="商品ページの写真の使い方" options={WAYS} value={way} onChange={setWay} />
        </div>
      )}
      {photo.kind === 'text' && (
        <div className="text-sm text-gray-700">
          <p className="leading-relaxed"><Words>品質表示など、文字の写真です。|読みとりに使いました。</Words></p>
          {!isCover && (
            <label className="tap-44-label gap-2 font-bold">
              <input type="checkbox" checked={photo.keep} onChange={(e) => item.change(photo.id, { keep: e.target.checked })} className="w-5 h-5 accent-blue-700" />この写真も残す
            </label>
          )}
        </div>
      )}

      {several && (
        <div role="group" aria-label={`写真${photos.length}枚`} className="flex flex-wrap gap-2">
          {photos.map((p, n) => <Thumb key={p.id} photo={p} n={n + 1} on={p === photo} isCover={p === cover} onClick={() => setAt(p.id)} />)}
          <button type="button" onClick={input.choose} disabled={input.busy} aria-label="写真を足す" className="w-14 h-14 rounded-xl border-2 border-dashed border-gray-400 bg-white text-gray-700 flex flex-col items-center justify-center text-xs font-bold hover:bg-gray-50">
            {input.busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />}足す
          </button>
        </div>
      )}

      <PhotoEditor src={editing?.source || null} onClose={() => setEditing(null)} onDone={(own) => { item.change(editing.id, { own, use: 'own' }); setEditing(null); }} />
      <PhotoViewer src={original} alt="元" onClose={closeOriginal} />
    </section>
  );
}
