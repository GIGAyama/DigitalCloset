import React, { useEffect, useRef, useState } from 'react';
import { Save, Shirt } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { explainError, readPhotos } from '../db.js';
import { LABELS, OPENING, changes, follow, toForm, typed } from '../lib/itemEdit.js';
import { formErrors, presetYear } from '../lib/items.js';
import { useNav } from '../nav.jsx';
import { loadAi } from '../ui/ai.jsx';
import { ItemForm, useItemForm } from '../ui/ItemForm.jsx';
import { useToast } from '../ui/toast.jsx';
import { useDraft } from '../ui/useDraft.js';
import { Button, Empty, LeaveGuard, Page, cx } from '../ui/index.jsx';
import { useHere } from '../ui/useHere.js';
import { Photos } from './edit/Photos.jsx';
import { ReadAgain } from './edit/ReadAgain.jsx';

/** 服の写真と情報を直す。手放した服も直せる。focus … はじめから打てるようにする欄（'price'・'purchaseYear'） */
export default function EditView({ id, focus }) {
  const { byId } = useCloset();
  const { setTab } = useNav();
  const [extra, setExtra] = useState();   // 2 枚目からの写真。読む前は undefined、読めなければ null
  useEffect(() => { readPhotos(id).then(setExtra, (err) => { console.error(err); setExtra(null); }); }, [id]);
  const item = byId.get(id);
  if (!item) {
    return (
      <Empty icon={Shirt} title="この服は、見つかりませんでした" text="ほかのタブで消した服かもしれません。">
        <Button kind="main" onClick={() => setTab('closet')}>クローゼットへ</Button>
      </Empty>
    );
  }
  return extra !== undefined && <Editor item={item} extra={extra || []} lost={!extra} focus={focus} />;
}

const PANEL = 'bg-white p-4 lg:p-5 short:p-3 rounded-3xl border border-gray-100 shadow-sm';
const stored = (p) => ({ key: p.id, id: p.id, imageUrl: p.imageUrl, full: p.imageUrl });
const showField = (box, name) => { const input = box.querySelector(`[data-field="${name}"]`); input?.focus({ preventScroll: true }); input?.scrollIntoView({ block: 'center' }); };
const sameList = (a, b) => a.length === b.length && a.every((p, n) => p.id === b[n].id && p.imageUrl === b[n].imageUrl);

/** extra … 2 枚目からの写真 / lost … それを読めなかったか */
function Editor({ item, extra, lost, focus }) {
  const { patchItem, setPhotos } = useCloset();
  const { back } = useNav();
  const showToast = useToast();
  const here = useHere();
  const box = useRef(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);   // 足した写真を開いている途中か
  const [was, setWas] = useState(item);   // 開いたときの服。ここからちがう所だけを保存する
  const form = useItemForm(toForm(item));
  const { change, reset } = form;
  const [first] = useState(() => [...(item.imageUrl ? [{ key: 'first', imageUrl: item.imageUrl, full: item.imageUrl }] : []), ...extra.map(stored)]);
  const [shots, setShots] = useState(first);
  const looks = useRef(new Map());        // 写真 → AI が見た結果

  const main = shots[0]?.imageUrl || '';
  const rest = shots.slice(1);
  const moreChanged = !sameList(rest, extra);
  const typing = typed(toForm(was), form.value);
  const dirty = Object.keys(typing).length > 0 || main !== was.imageUrl || moreChanged;

  useEffect(() => { if (focus) showField(box.current, focus); }, [focus]);

  // うしろの読みとりが終わったときや、ほかのタブで直したとき。まだ触っていない所だけを、新しい中身に合わせる。
  useEffect(() => {
    if (item === was) return;
    change((v) => follow(toForm(was), v, toForm(item)));
    if (item.imageUrl !== was.imageUrl) setShots((list) => list.map((p, n) => (!n && p.imageUrl === was.imageUrl ? { ...p, imageUrl: item.imageUrl, full: item.imageUrl } : p)));
    setWas(item);
  }, [item, was, change]);

  // 文字と写真は、別に控える。写真が大きすぎて控えられないときも、打った文字は残るように。
  const words = useDraft(`edit-${item.id}`, typing, dirty);
  const pictures = useDraft(`edit-${item.id}-photos`, shots.map(({ key, id, imageUrl }) => ({ key, id, ...(first.find((p) => p.key === key)?.imageUrl !== imageUrl && { imageUrl }) })), dirty);
  const [start] = useState(() => toForm(item));
  useEffect(() => {
    if (!words) return;
    change((v) => ({ ...v, ...words }));
    if (pictures) setShots(pictures.map((p) => ({ ...first.find((x) => x.key === p.key), ...(p.imageUrl && { full: p.imageUrl }), ...p })).filter((p) => p.imageUrl));
    showToast('前の続きから始めます', 'info', { action: { label: 'はじめから', run: () => { reset(start); setShots(first); } } });
  }, [words, pictures, first, start, change, reset, showToast]);

  const save = async () => {
    if (opening) { showToast(OPENING); return; }
    const bad = formErrors(form.value);
    const [field] = Object.keys(bad);
    if (field) {
      showToast(`${LABELS[field]}：${bad[field]}`, 'error');
      showField(box.current, field);
      return;
    }
    const patch = { ...changes(was, form.value), ...(main !== was.imageUrl && { imageUrl: main }), ...(was.todo && { todo: '' }) };
    if (!moreChanged && !Object.keys(patch).length) { back({ force: true }); return; }
    setBusy(true);
    let undoPhotos = null;
    if (moreChanged) {
      // 先に 2 枚目からの写真を書く。逆だと、途中で失敗したときに、一覧から外した写真がどこにも残らない。
      // 開いたときに無かった写真（ほかのタブで足したもの）は、消さずに後ろへ残す。
      const now = await readPhotos(item.id).catch((err) => { showToast(explainError(err), 'error'); });
      const others = now?.filter((p) => !extra.some((x) => x.id === p.id));
      undoPhotos = now && await setPhotos(item.id, [...rest, ...others].map(({ id, imageUrl }) => ({ id, imageUrl })));
      if (!undoPhotos) { setBusy(false); return; }
    }
    const undo = await patchItem(item.id, patch);
    if (!undo) { await undoPhotos?.(); setBusy(false); return; }
    // 見たばかりの写真なら、見た結果も控えておく。あとの相談で、もう一度見なくて済む。
    const look = looks.current.get(main);
    if (look) loadAi().then((m) => m.saveLook({ id: item.id, imageUrl: main }, look)).catch(() => {});
    showToast('保存しました', 'success', { action: { label: '元に戻す', run: async () => { await undo(); await undoPhotos?.(); } } });
    if (here.current) back({ force: true });
  };

  // 前からある服の購入年は、勝手に入れない。分からないので空にしてあるのかもしれない。
  const year = item.createdAt && !String(form.value.purchaseYear ?? '').trim() ? presetYear('', item.createdAt) : '';
  const putYear = () => {
    change((v) => ({ ...v, purchaseYear: year }));
    // 押したボタンは消えるので、前の年に直せる「−」へ、フォーカスを移しておく。
    box.current.querySelector('[data-field="purchaseYear"]').parentElement.querySelector('button').focus({ preventScroll: true });
  };
  const useCut = ({ key, image }) => setShots((list) => [...list.filter((p) => p.key === key).map((p) => ({ ...p, imageUrl: image })), ...list.filter((p) => p.key !== key)]);

  return (
    <Page width="max-w-5xl" bar={(
      <div className="flex flex-wrap gap-3 md:justify-end">
        <Button className="flex-1 whitespace-nowrap max-[280px]:!px-2 md:flex-none md:w-40" onClick={() => back()}>やめる</Button>
        <Button kind="main" icon={Save} busy={busy} data-save onClick={save} className="flex-[2] whitespace-nowrap max-[280px]:!px-2 max-[280px]:[&>svg]:hidden md:flex-none md:w-72">保存する</Button>
      </div>
    )}>
      <LeaveGuard when={(dirty || opening) && !busy} title="編集をやめて戻りますか？" message="直したところは、まだ保存されていません。" cancelText="編集を続ける" />
      <div className="grid gap-4 items-start grid-cols-1 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] short:grid-cols-[10rem_minmax(0,1fr)] short:gap-4">
        <section aria-label="写真" className={cx(PANEL, 'md:sticky md:top-6 short:static')}>
          <Photos name={item.name} shots={shots} setShots={setShots} lost={lost} onOpening={setOpening} />
        </section>
        <section ref={box} aria-label="服の情報" className={cx(PANEL, 'space-y-5')}>
          <ReadAgain form={form} shots={shots} opening={opening} box={box} onLook={(image, look) => look && looks.current.set(image, look)} onCut={useCut} />
          <ItemForm form={form} yearHint={year && (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">登録した年：<Button size="sm" kind="tint" onClick={putYear}>{year}年を入れる</Button></span>
          )} />
        </section>
      </div>
    </Page>
  );
}
