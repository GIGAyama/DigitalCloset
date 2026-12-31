import { useEffect, useRef, useState } from 'react';
import { useCloset } from '../../closet.jsx';
import { LABELS } from '../../lib/itemEdit.js';
import { fillBlank } from '../../lib/items.js';
import { blankItem, coverOf, makeRoom, readingOrder, withShots, withoutMade } from '../../lib/newItem.js';
import { useItemForm } from '../../ui/ItemForm.jsx';
import { loadAi, useAi } from '../../ui/ai.jsx';
import { useAnnounce, useToast } from '../../ui/toast.jsx';

const NONE = { done: false, textFailed: false, twins: [], seen: null };
/** AI の部品が、もうこの端末にあるか。 */
export const isAiReady = () => loadAi().then((m) => m.isAiReady()).catch(() => false);

// 画面を開き直すまで覚えておくこと。写真を選ぶたびに、同じことを聞かないために。
//   agreed … AI の部品を読みこんでよいと答えた / off … 読みこまないと答えた・途中でやめた
const said = { agreed: false, off: false };

/**
 * 登録しようとしている 1 着。写真・入力欄・AI の読みとりを、まとめて持つ。
 *   photos / cover / chosen … 写真と、そのうち一覧に使うもの（src/lib/newItem.js の形）
 *   form / touched   … 入力欄と、自分で何か決めたか（書いた・写真を直した）
 *   ai / answer      … 読みとりの進みぐあいと、答え { done, textFailed, twins 似た服の ID, seen 見た写真と結果 }
 *   add / remove / putBack / change / choose … 写真を足す・外す・戻す・直す・一覧に使う
 *   replace(写真, 値) … 写真を選びなおす。自分で書いたものは残る / begin(写真) … まっさらにして、この写真から始める
 *   load({ … })      … まるごと入れかえる。省いたものは、まっさらになる
 *   start() / read() … 読みとりを始める。start は、前に断られていれば何もしない
 *   quit()           … いまの読みとりをやめる / settled() … 終わるのを待つ
 */
export const useNewItem = (seed) => {
  const { active, categories, colors } = useCloset();
  const ai = useAi();
  const form = useItemForm(seed.value);
  const say = useAnnounce();
  const showToast = useToast();
  const [photos, setPhotos] = useState(seed.photos);
  const [chosen, setChosen] = useState('');
  const [touched, setTouched] = useState(seed.resumed && seed.step === 'one');
  const [answer, setAnswer] = useState(NONE);
  const filled = useRef({});   // AI が入れた値の控え
  const turn = useRef(0);
  const job = useRef(Promise.resolve());
  const now = useRef(null);
  now.current = { value: form.value, active };
  useEffect(() => () => { turn.current += 1; }, []);

  const read = async (list = photos) => {
    turn.current += 1;
    const mine = turn.current;
    const order = readingOrder(list, chosen);
    const work = ai.run((m) => m.analyzeImages(order.map((p) => p.image), order.map((p) => p.source), categories, colors), { photo: !said.agreed });
    job.current = work;
    const result = await work;
    if (turn.current !== mine) return;
    // 部品が無いまま終わった（断った・圏外だった）ら、次の服からは、押してもらうまで始めない。
    if (!result) { said.off = !(await isAiReady()); return; }
    Object.assign(said, { agreed: true, off: false });
    const { data, shots, main, image, look, textFailed } = result;
    const before = filled.current;
    const room = makeRoom(now.current.value, before, data);
    filled.current = room.made;
    const { next } = fillBlank(room.value, data);
    const news = Object.keys(LABELS).filter((k) => String(next[k] ?? '') !== String(now.current.value[k] ?? '')).map((k) => LABELS[k]);
    form.change((v) => makeRoom(v, before, data).value);
    await form.take(result);
    setPhotos((all) => withShots(all, order.map((p) => p.id), shots));
    setAnswer({ done: true, textFailed, twins: [], seen: look && { url: image || order[main].image, look } });
    // 2 回めからは、入る所が画面の外のことが多い（品質表示を足して読むと、素材だけが変わる）。何が入ったかを知らせる。
    if (answer.done) showToast(news.length ? `${news.slice(0, 3).join('・')}${news.length > 3 ? 'など' : ''}を入れました` : '新しく分かったことはありませんでした', news.length ? 'success' : 'info');
    else say('AIの読みとりが終わりました。入力欄を確かめてください');
    if (!look) return;
    const twins = await loadAi().then((m) => m.findTwins(look, now.current.active)).catch(() => []);
    if (turn.current === mine) setAnswer((a) => ({ ...a, twins }));
  };
  const start = async (list) => { if (list.length && (!said.off || await isAiReady())) read(list); };
  /** いまの読みとりをやめる。はじめての読みこみ（約50MB）の途中なら、止めずに続けさせる。止めると、また最初からになる。 */
  const quit = async () => { turn.current += 1; if (ai.busy && await isAiReady()) ai.stop(); };

  const load = ({ value = blankItem(), photos: list = [], chosen: id = '', touched: by = false } = {}) => {
    filled.current = {};
    form.reset(value); setPhotos(list); setChosen(id); setTouched(by); setAnswer(NONE);
    return quit();
  };
  const replace = async (list, more) => {
    const mine = withoutMade(withoutMade(form.value, filled.current), form.guess?.made || {});
    await load({ value: { ...mine, ...more }, photos: list, touched });
    start(list);
  };
  /** 前のものは残さずに、この写真から始める。 */
  const begin = async (list) => { await load({ photos: list }); start(list); };
  const add = (more) => {
    const list = [...photos, ...more];
    setPhotos(list); setTouched(true);
    // 服の写真を足してもらったのなら、聞かずに読む。ほかは、読ませるかどうかを選んでもらう。
    if (!photos.length || (answer.done && !answer.seen)) start(list);
  };
  const remove = async (id) => {
    const list = photos.filter((p) => p.id !== id);
    setPhotos(list); setTouched(true);
    // 読んでいる途中なら、残った写真で読みなおす。外した写真の答えを入れないように。
    if (ai.busy) { await quit(); start(list); }
  };
  const putBack = (photo, at) => setPhotos((all) => [...all.slice(0, at), photo, ...all.slice(at)]);
  const change = (id, patch) => { setTouched(true); setPhotos((all) => all.map((p) => (p.id === id ? { ...p, ...patch } : p))); };
  const choose = (id) => { setTouched(true); setChosen(id); };

  const byHand = (fn) => (...args) => { setTouched(true); return fn(...args); };
  return {
    photos, cover: coverOf(photos, chosen), chosen, touched, answer,
    form: { ...form, change: byHand(form.change), use: byHand(form.use), choose: byHand(form.choose) },
    // はじめての読みこみは、写真を外しても続いている。写真の無い画面に「読みとっています」と出さない。
    ai: { ...ai, busy: ai.busy && photos.length > 0, answer: (ok) => { Object.assign(said, { agreed: ok, off: !ok }); ai.answer(ok); } },
    read, start, quit, load, begin, replace, add, remove, putBack, change, choose, settled: () => job.current,
  };
};
