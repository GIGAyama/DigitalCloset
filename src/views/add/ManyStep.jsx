import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { yearOf } from '../../lib/date.js';
import { presetYear } from '../../lib/items.js';
import { PhotoViewer } from '../../ui/PhotoViewer.jsx';
import { Button, Card, Field, Page, Photo, Select } from '../../ui/index.jsx';
import { Words } from './Words.jsx';

const YEARS = 30;

/**
 * べつべつの服を、まとめて登録する。写真 1 枚が 1 着になる。
 * 名前や色は、登録したあとに AI が後ろで入れるので、ここでは待たせない。
 *   onSave({ year, read }) … read は、AI に名前や色を入れてもらうか
 */
export function ManyStep({ list, input, busy, onRemove, onAgain, onSave }) {
  const [year, setYear] = useState(() => presetYear(''));
  const [read, setRead] = useState(true);
  const [big, setBig] = useState('');
  const close = useCallback(() => setBig(''), []);
  // 押した × は写真ごと消える。キーボードの居場所を、次の写真の × へ移す。
  const grid = useRef(null);
  const gone = useRef(-1);
  useEffect(() => {
    if (gone.current < 0) return;
    const all = grid.current.querySelectorAll('[data-off]');
    all[Math.min(gone.current, all.length - 1)]?.focus({ preventScroll: true });
    gone.current = -1;
  }, [list]);
  const years = Array.from({ length: YEARS }, (_, n) => String(Number(yearOf()) - n));
  const n = list.length;
  return (
    <Page width="max-w-5xl" className="space-y-4"
      bar={<div className="flex sm:justify-end"><Button kind="main" data-save busy={busy} onClick={() => onSave({ year, read })} className="flex-1 sm:flex-none sm:min-w-[14rem]">{n}着を登録する</Button></div>}>
      <Card className="max-sm:p-4 grid gap-4 md:grid-cols-[3fr_2fr] short:grid-cols-[3fr_2fr] md:gap-8">
        <div>
          <h2 data-step tabIndex={-1} className="font-bold text-gray-900 outline-none">写真1枚を、1着ずつ登録します</h2>
          <label className="flex items-start gap-3 mt-3 min-h-[44px] cursor-pointer">
            <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="shrink-0 w-6 h-6 mt-0.5 accent-blue-700" />
            <span className="text-sm text-gray-800 leading-relaxed"><span className="block font-bold"><Words>名前・カテゴリ・色を、|AIに入れてもらう</Words></span>{read ? '登録したあとに、後ろで進みます。待たなくてだいじょうぶです。' : '写真と購入年だけを登録します。名前や色は、あとから入れられます。'}</span>
          </label>
        </div>
        <Field label="購入年" hint={year === presetYear('') ? `登録した年を入れてあります。ちがう服は、あとから直せます。` : year ? '全部の服に、この年を入れます。' : '購入年を空けておきます。あとから入れられます。'}>
          <Select value={year} onChange={(e) => setYear(e.target.value)}>
            {years.map((y) => <option key={y} value={y}>{y}年</option>)}
            <option value="">分からない</option>
          </Select>
        </Field>
      </Card>
      <ul ref={grid} className="tile-grid-sm" aria-label={`登録する写真${n}枚`}>
        {list.map((p, k) => (
          <li key={p.id} className="relative">
            <button type="button" onClick={() => setBig(p.image)} aria-label={`${k + 1}枚目の写真を大きく見る`} className="block w-full rounded-2xl overflow-hidden"><Photo src={p.image} className="aspect-square w-full" /></button>
            <button type="button" data-off onClick={() => { gone.current = k; onRemove(p); }} aria-label={`${k + 1}枚目の写真を外す`} className="tap-44 absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-gray-900 text-white border border-white flex items-center justify-center"><X size={18} aria-hidden="true" /></button>
          </li>
        ))}
        <li>
          <button type="button" onClick={input.choose} disabled={input.busy} className="w-full aspect-square rounded-2xl border-2 border-dashed border-gray-400 bg-white text-gray-700 text-sm font-bold flex flex-col items-center justify-center gap-1 hover:bg-gray-50">
            <ImagePlus size={26} aria-hidden="true" />{input.busy ? input.text : '写真を足す'}
          </button>
        </li>
      </ul>
      {n > 1 && <div className="text-center"><Button size="sm" onClick={onAgain}>ぜんぶ1着の服にまとめる</Button></div>}
      <PhotoViewer src={big} alt="選んだ服" onClose={close} />
    </Page>
  );
}
