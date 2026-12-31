import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { askDay } from '../../lib/deciding.js';
import { toPrice, valuesOf } from '../../lib/items.js';
import { usePhotoInput } from '../../ui/PhotoInput.jsx';
import { Button, Dialog, Field, Photo, inputClass } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useDraft } from '../../ui/useDraft.js';
import { dayOf } from './useDecide.js';

// 窓を閉じても、画面を離れても、書きかけを残しておく。値段を見に、お店のページと行き来しながら書くことが多い。
const memory = new Map();

/** 考え中のものを、自分で足す・直す窓。wish … 直すもの。足すときは null / onRemove … 消す */
export function WishForm({ wish, onClose, onRemove }) {
  const { saveWish, items } = useCloset();
  const brands = useMemo(() => valuesOf(items, 'brand').slice(0, 50), [items]);
  const showToast = useToast();
  const key = wish ? `${wish.id}_${wish.updatedAt}` : 'new';   // 直されたあとは、前の書きかけを出さない
  const [value, setValue] = useState(() => memory.get(key) || { imageUrl: wish?.imageUrl || '', name: wish?.name || '', brand: wish?.brand || '', price: wish?.price ?? '', note: wish?.note || '' });
  // ほかのアプリへ行っている間にタブが捨てられても、続きから書けるように。
  const kept = useDraft(`wish_${key}`, value, memory.has(key));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const set = useCallback((patch) => { setErrors({}); setValue((v) => { const next = { ...v, ...patch }; memory.set(key, next); return next; }); }, [key]);
  useEffect(() => { if (kept) set(kept); }, [kept, set]);
  const photos = usePhotoInput({ onPhotos: ([{ image }]) => set({ imageUrl: image }) });
  const field = (name) => ({ name, value: value[name], onChange: (e) => set({ [name]: e.target.value }) });

  const save = async (e) => {
    e.preventDefault();
    const typed = String(value.price).trim();
    const price = toPrice(typed);
    const wrong = { ...(!value.imageUrl && !value.name.trim() && { name: '名前か写真の、どちらかを入れてください' }), ...(typed && price === null && { price: '数字で入れてください（例: 3990）' }) };
    setErrors(wrong);
    const [first] = Object.keys(wrong);
    if (first) { form.current.elements[first].focus(); return; }
    setBusy(true);
    const w = await saveWish({ ...(wish ? { id: wish.id } : { askAt: askDay() }), imageUrl: value.imageUrl, name: value.name.trim(), brand: value.brand.trim(), note: value.note.trim(), price });
    setBusy(false);
    if (!w) return;
    memory.delete(key);
    showToast(wish ? '直しました' : `考え中の服に入れました。${dayOf(w.askAt)}に、まだほしいかを聞きます`, 'success');
    onClose();
  };

  return (
    <Dialog open onClose={onClose} sheet title={wish ? '考え中の服を直す' : '考え中の服を足す'} first="[name=name]"
      footer={(
        <div className="flex flex-wrap gap-3">
          {wish && <Button kind="dangerTint" icon={Trash2} onClick={() => { memory.delete(key); onRemove(); }}>消す</Button>}
          <Button kind="main" type="submit" form="wish-form" data-save busy={busy || photos.busy} className="flex-1">{wish ? '保存する' : '考え中に入れる'}</Button>
        </div>
      )}>
      {photos.inputs}
      <form id="wish-form" ref={form} onSubmit={save} noValidate className="space-y-4">
        {!wish && <p className="text-sm text-gray-700 leading-relaxed">商品ページの画面写真があれば、AI相談室の「買うか迷う」で、名前と値段が自動で入ります。</p>}
        <Field label="名前" error={errors.name}><input type="text" {...field('name')} placeholder="例: ウールのジャケット" autoComplete="off" className={inputClass} /></Field>
        <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-3">
          <Field label="値段" error={errors.price}><input type="text" inputMode="numeric" {...field('price')} placeholder="例: 24800" autoComplete="off" className={inputClass} /></Field>
          <Field label="ブランド"><input type="text" {...field('brand')} list="wish-brands" placeholder="例: UNIQLO" className={inputClass} /></Field>
        </div>
        <datalist id="wish-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        <Field label="ひとこと" hint="どこで見たか、何に着たいかなど"><textarea rows={2} {...field('note')} className={inputClass} /></Field>
        <div>
          <p className="text-xs font-bold text-gray-700 ml-1 mb-1">写真</p>
          <div className="flex flex-wrap items-center gap-4">
            {value.imageUrl && <Photo src={value.imageUrl} alt="入れた写真" className="shrink-0 w-24 h-24 rounded-2xl border border-gray-200" />}
            <div className="flex-1 flex flex-wrap gap-2">
              <Button kind="line" icon={ImagePlus} busy={photos.busy} onClick={photos.choose}>{value.imageUrl ? '写真を変える' : '写真を選ぶ'}</Button>
              {photos.canShoot && <Button kind="line" icon={Camera} disabled={photos.busy} onClick={photos.shoot}>カメラで撮る</Button>}
              {value.imageUrl && <Button onClick={() => set({ imageUrl: '' })}>写真を外す</Button>}
            </div>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
