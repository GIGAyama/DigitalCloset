import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Button, Dialog, Field, Select } from '../ui/index.jsx';
import { useToast } from '../ui/toast.jsx';
import { setPlace, weatherNow } from './store.js';

/**
 * 天気予報の都市を選ぶ窓。都市の一覧（33KB）は、ここを開いたときにだけ読む。
 * 決めると、すぐに予報を取りに行く。
 */
function PlaceDialog({ onClose }) {
  const showToast = useToast();
  const [before] = useState(() => weatherNow().place);
  const [list, setList] = useState(null);   // places.js の中身。null … まだ / false … 読めなかった
  const [pref, setPref] = useState(before?.pref || '');
  const [name, setName] = useState(before?.name || '');
  useEffect(() => { import('./places.js').then(setList, () => setList(false)); }, []);
  const kinds = list && pref ? list.citiesOf(pref) : [];
  const city = kinds.flatMap((k) => k.list).find((c) => c.name === name);

  const undo = { action: { label: '元に戻す', run: () => setPlace(before) } };
  const save = () => {
    setPlace({ pref, ...city });
    onClose();
    showToast(`${name}の天気予報に合わせて選びます`, 'success', before ? undo : undefined);
  };
  const stop = () => {
    setPlace(null);
    onClose();
    showToast('天気予報を使うのをやめました', 'success', undo);
  };
  return (
    <Dialog open onClose={onClose} title="天気予報の都市">
      <form onSubmit={(e) => { e.preventDefault(); if (city) save(); }}>
        <div className="space-y-3">
          <Field label="都道府県">
            <Select data-first value={pref} disabled={!list} onChange={(e) => { setPref(e.target.value); setName(''); }}>
              <option value="">{list === null ? '読みこんでいます…' : '選んでください'}</option>
              {list && list.PREFS.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label="市区町村" error={list === false && '都市の一覧を読みこめませんでした。インターネットにつないで、開き直してください'}>
            <Select value={name} disabled={!kinds.length} onChange={(e) => setName(e.target.value)}>
              <option value="">選んでください</option>
              {kinds.map(({ kind, list: cities }) => <optgroup key={kind} label={kind}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</optgroup>)}
            </Select>
          </Field>
        </div>
        <p className="flex items-start gap-1.5 text-xs text-gray-700 leading-relaxed mt-4"><Lock size={14} className="shrink-0 mt-0.5" aria-hidden="true" />天気予報のサービス「Open-Meteo」に送るのは、この都市の位置だけです。服や写真、記録は送りません。</p>
        <div className="flex flex-wrap gap-3 mt-5">
          <Button onClick={onClose} className="flex-[1_1_7rem]">やめる</Button>
          <Button type="submit" kind="blue" disabled={!city} className="flex-[1_1_9rem]">この都市にする</Button>
        </div>
        {before && <Button full kind="line" className="mt-3" onClick={stop}>天気予報を使わない</Button>}
      </form>
    </Dialog>
  );
}

/** 都市を選ぶ窓を、どの画面でも同じように出す。[窓, 開く関数] を返す。窓は、画面のどこかに置いておく。 */
export const usePlaceDialog = () => {
  const [open, setOpen] = useState(false);
  // 都市を決めると、押した「都市を選ぶ」が消える。フォーカスを、代わりに出た都市の名前のボタンか、おすすめの見出しへ移す。
  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => { if (document.activeElement === document.body) document.querySelector('[data-nav="place"], [data-nav="picks"]')?.focus({ preventScroll: true }); });
  }, []);
  return [open && <PlaceDialog onClose={close} />, useCallback(() => setOpen(true), [])];
};
