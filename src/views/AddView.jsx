import React, { useEffect, useRef, useState } from 'react';
import { useCloset } from '../closet.jsx';
import { firstState, isEnough, isUntouched, nameOf, newPhoto, readingOrder, toDraft, toItems, toSave } from '../lib/newItem.js';
import { takeShared } from '../lib/shared.js';
import { useNav } from '../nav.jsx';
import { useReading } from '../reading.jsx';
import { formErrors } from '../ui/ItemForm.jsx';
import { usePhotoInput } from '../ui/PhotoInput.jsx';
import { loadAi } from '../ui/ai.jsx';
import { deliver } from '../ui/inbox.js';
import { Button, Dialog, LeaveGuard } from '../ui/index.jsx';
import { useAnnounce, useToast } from '../ui/toast.jsx';
import { useDraft } from '../ui/useDraft.js';
import { ManyStep } from './add/ManyStep.jsx';
import { OneStep } from './add/OneStep.jsx';
import { AskStep, PickStep } from './add/PickStep.jsx';
import { isAiReady, useNewItem } from './add/useNewItem.js';

const FIELDS = { price: '値段', purchaseYear: '購入年' };

/** その欄まで送って、すぐ直せるようにする。 */
const point = (selector) => {
  const el = document.querySelector(selector);
  el?.scrollIntoView({ block: 'center' });
  el?.focus({ preventScroll: true });
};

/**
 * アイテムを追加。写真を選ぶ → （何枚もあれば、1 着か、べつべつの服かを聞く）→ 1 着の入力、またはまとめて登録。
 *   wish   … 考え中のものの ID。その写真・名前・値段から始める
 *   shared … ほかのアプリの「共有」から開いた
 */
export default function AddView({ wish = '', shared = false }) {
  const { wishes, addItems, saveWish, setFresh } = useCloset();
  const { back, scroller } = useNav();
  const reading = useReading();
  const showToast = useToast();
  const say = useAnnounce();

  // 控えは、画面が隠れるときに作る（JSON にするときに toJSON が呼ばれる）。打つたびに、写真の重さを数えなくてよい。
  const sketch = useRef(null);
  const [lazy] = useState(() => ({ toJSON: () => sketch.current?.() ?? null }));
  const draft = useDraft('add', lazy, true);
  const [first] = useState(() => firstState(draft, wishes.find((w) => w.id === wish)));

  const item = useNewItem(first);
  const [step, setStep] = useState(first.step);
  const [list, setList] = useState(first.list);
  const [batch, setBatch] = useState(first.batch);
  const [wishId, setWishId] = useState(first.wish);
  const [resumed, setResumed] = useState(first.resumed);
  const [done, setDone] = useState([]);          // 続けて登録した服の ID
  const [busy, setBusy] = useState(false);
  const [arrived, setArrived] = useState(null);  // 書きかけがあるのに、「共有」で届いた写真
  const saving = useRef(false);
  const gifts = useRef([]);
  const afterLeave = useRef(null);
  const undo = useRef(null);                     // 「元に戻す」の付いた知らせを消す。画面を離れたら、戻すものが無い
  const live = useRef(null);                     // 「元に戻す」を押したときの、いまの場面
  live.current = { step, item };

  // 考え中のものから入れただけの写真は、戻っても無くならないので、見はらない。
  const given = first.wish && !first.resumed ? first.photos.map((p) => p.id) : [];
  const dirty = list.length > 0 || item.touched || item.photos.some((p) => !given.includes(p.id));
  sketch.current = () => (dirty ? toDraft({ step: step === 'pick' ? 'one' : step, value: item.form.value, photos: list.length ? list : item.photos, chosen: item.chosen, wish: wishId, batch }) : null);

  const toOne = (photos, more) => { setList([]); item.replace(photos, more); setStep('one'); };
  const receive = (found) => {
    const more = found.map(newPhoto);
    if (step === 'one') {
      item.add(more);
      showToast(`写真を${more.length}枚足しました`, 'success');
    } else if (step !== 'pick') {
      setList([...list, ...more]);
      say(`写真が${list.length + more.length}枚になりました`);
    // 書きかけや考え中のものがあるときは、その服の写真。聞くまでもない。
    } else if (more.length > 1 && !item.touched && !wishId) {
      setList(more);
      setStep('ask');
    } else toOne(more);
  };
  const input = usePhotoInput({
    multiple: true,
    onPhotos: (found) => { if (dirty && found.some((f) => gifts.current.includes(f.source))) setArrived(found); else receive(found); },
  });

  const open = useRef(null);
  open.current ||= () => {
    // 続きから始めたときは、押してもらうまで読まない。メモリの少ない端末では、読みとりの途中でタブが捨てられたのかもしれない。
    if (!first.resumed) item.start(first.photos);
    if (first.lost) showToast(`写真が多く、${first.lost}枚は残せませんでした。もう一度選んでください`, 'error');
    if (shared) takeShared().then((files) => { if (files.length) { gifts.current = files; deliver(files); } });
  };
  useEffect(() => { open.current(); return () => { afterLeave.current?.(); undo.current?.(); }; }, []);

  // 場面が変わったら、上から見せて、見出しにフォーカスを移す。はじめて開いたときは、画面の枠（nav.jsx）が行う。
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (scroller.current) scroller.current.scrollTop = 0;
    const head = document.querySelector('[data-step]');
    (head?.dataset.step === 'button' ? head.querySelector('button') : head)?.focus({ preventScroll: true });
  }, [step, scroller]);

  const startOver = () => {
    const before = { value: item.form.value, photos: item.photos, chosen: item.chosen, touched: true };
    item.load();
    setResumed(false); setWishId(''); setStep('pick');
    undo.current = showToast('書きかけを消しました', 'info', { action: { label: '元に戻す', run: () => { item.load(before); setWishId(wishId); setStep('one'); } } });
  };

  const saveOne = async (more) => {
    if (saving.current) return;
    const { value } = item.form;
    const errors = formErrors(value);
    const [bad] = Object.keys(errors);
    if (bad) { showToast(`${FIELDS[bad]}は、${errors[bad]}`, 'error'); point(`[data-field="${bad}"]`); return; }
    if (input.busy) { showToast('写真を開いています。終わってから、もう一度押してください'); return; }
    if (!item.photos.length && isUntouched(value)) { showToast('写真か名前を入れてください', 'error'); point('[data-form] input'); return; }

    saving.current = true;
    setBusy(true);
    // AI がまだ読んでいる途中なら、残りは登録したあとに後ろで読む。待たなくても登録できるように。
    const later = item.ai.busy && item.photos.length > 0 && !isEnough(value);
    const saved = await addItems([{ ...value, ...toSave(item.photos, item.chosen), ...(later && { todo: 'read' }) }]);
    if (!saved) { saving.current = false; setBusy(false); return; }
    const [made] = saved;
    const { seen } = item.answer;
    if (seen && made.imageUrl === seen.url) loadAi().then((m) => m.saveLook(made, seen.look)).catch(() => {});
    if (wishId) await saveWish({ id: wishId, state: 'bought', closedAt: Date.now() });
    const readLater = () => { item.quit(); item.settled().then(reading.start); };
    if (later) reading.give(made.id, readingOrder(item.photos, item.chosen));
    const name = nameOf(value);
    showToast(`${name ? `「${name}」を` : ''}登録しました${later ? '。AIが残りを読みとっています' : ''}`, 'success');
    if (done.length) setFresh([made.id, ...done]);
    if (!more) { if (later) afterLeave.current = readLater; back({ force: true }); return; }

    if (later) readLater();
    item.load();
    setDone([made.id, ...done]);
    setResumed(false); setWishId(''); setStep('pick');
    saving.current = false;
    setBusy(false);
  };

  const saveMany = async () => {
    if (saving.current) return;
    if (input.busy) { showToast('写真を開いています。終わってから、もう一度押してください'); return; }
    saving.current = true;
    setBusy(true);
    const saved = await addItems(toItems(list, batch));
    if (!saved) { saving.current = false; setBusy(false); return; }
    if (batch.read) {
      saved.forEach((i, n) => reading.give(i.id, [list[n]]));
      // 画面を離れてから始める。準備を聞く窓が、画面の行き来とぶつからないように。
      afterLeave.current = reading.start;
    }
    showToast(`${saved.length}着を登録しました${batch.read && await isAiReady() ? '。AIが名前や色を入れています' : ''}`, 'success');
    setFresh([...saved.map((i) => i.id), ...done]);
    back({ force: true });
  };

  const removeFromList = (photo) => {
    const at = list.indexOf(photo);
    const rest = list.filter((p) => p !== photo);
    setList(rest);
    if (!rest.length) setStep('pick');
    const restore = () => {
      if (live.current.step === 'one') { live.current.item.add([photo]); return; }
      setList((now) => [...now.slice(0, at), photo, ...now.slice(at)]);
      setStep('many');
    };
    undo.current = showToast('写真を1枚外しました', 'info', { action: { label: '元に戻す', run: restore } });
  };
  const repick = () => { setList([]); setStep('pick'); };
  const split = () => { setList(item.photos); item.load(); setStep('many'); };
  const startNew = () => {
    const found = arrived.map(newPhoto);
    setArrived(null); setResumed(false); setWishId('');
    if (found.length > 1) { item.load(); setList(found); setStep('ask'); } else { item.begin(found); setList([]); setStep('one'); }
  };

  return (
    <>
      {input.inputs}
      <LeaveGuard when={dirty} title="登録をやめて戻りますか？" message="選んだ写真と書いた内容は、まだ登録していません。" cancelText="続ける" />
      {step === 'pick' && <PickStep input={input} done={done.length} onSkip={() => setStep('one')} onBack={item.touched || item.photos.length || wishId ? () => setStep('one') : null} onFinish={() => back({ force: true })} />}
      {step === 'ask' && <AskStep list={list} onOne={() => toOne(list)} onMany={() => setStep('many')} onRepick={repick} />}
      {step === 'many' && <ManyStep list={list} input={input} busy={busy} batch={batch} onBatch={setBatch} onRemove={removeFromList} onAgain={() => toOne(list, { purchaseYear: batch.year })} onSave={saveMany} />}
      {step === 'one' && (
        <OneStep item={item} input={input} busy={busy} resumed={resumed} onReset={startOver} onRepick={repick} onSave={saveOne}
          onSplit={!item.touched && !wishId ? split : null} />
      )}
      <Dialog open={Boolean(arrived)} onClose={() => setArrived(null)} title="書きかけの服があります">
        <p className="text-sm text-gray-700 leading-relaxed mb-5">届いた写真は、どちらに使いますか？</p>
        <div className="flex flex-col gap-3">
          <Button kind="blue" onClick={() => { setArrived(null); receive(arrived); }}>書きかけの服に足す</Button>
          <Button onClick={startNew}>書きかけを消して、新しく登録する</Button>
        </div>
      </Dialog>
    </>
  );
}
