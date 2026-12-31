import { useCallback, useEffect, useMemo, useRef } from 'react';
import { canonicalColor } from '../../ai/color.js';
import { useCloset } from '../../closet.jsx';
import { changes, closest, refit, toForm } from '../../lib/itemEdit.js';
import { formErrors } from '../../lib/items.js';
import { useKept } from '../../nav.jsx';
import { loadAi } from '../../ui/ai.jsx';
import { onLeave } from '../../ui/useDraft.js';

const REST_MS = 1000;   // 直し終わってから、端末に残すまで

/** 画面に出す値。服の中身に、書きかけの直しを重ねたもの。 */
export const valueOf = (item, card) => ({ ...toForm(item), ...card?.edit });
/**
 * AI がはっきり分からなかった服か。中身がまだ空の服も、見てほしいので同じに扱う。
 * 空だったかは、並べたときに決めて、変えない。選んで 1 秒たつと端末に残る（keep）ので、いまの中身で決めると、そこで箱が消えて
 * 下のボタンが上がり、「これでよい」を押したつもりで「この服は登録しない」を押してしまう。
 */
export const isDoubtful = (card) => Boolean(card?.blank) || card?.guess?.seen.sure === false;

/** 候補（seen・add）に、いま選んでいる種類・色と、それで作った中身（made）を付ける。 */
const guessFor = (remake, item, { seen, add }, categories, colors) => {
  const types = seen.types.map((t) => t.key);
  // 色は、候補のほかに、選ぶ欄から選んだものかもしれない。
  const tones = [...new Set([...seen.colors, canonicalColor(item.color)])].filter(Boolean);
  const all = (types.length ? types : [undefined]).flatMap((type) => (tones.length ? tones : [undefined]).map((color) => ({ type, color, made: remake(seen, { type, color }, categories, colors) })));
  return { seen, add, ...closest(item, all) };
};

/** もう調べてある服の、AI の見立て。{ 服の ID: { guess } }。まだ調べていない服は入らない。 */
const readGuesses = async (items, categories, colors) => {
  try {
    const m = await loadAi();
    const found = await m.guessesOf(items, categories, colors);
    return Object.fromEntries(items.filter((i) => found.has(i.id)).map((i) => [i.id, { guess: guessFor(m.remake, i, found.get(i.id), categories, colors) }]));
  } catch (err) {
    // 見立ての候補が出ないだけで、確かめることはできる。
    console.warn(err);
    return {};
  }
};

/** 見立てを選び直したカード。名前や季節も、自分で直した所をのぞいて、いっしょに合わせる。 */
const redo = (remake, item, card, patch, { categories, colors }) => {
  const guess = { ...card.guess, ...patch };
  const made = remake(guess.seen, guess, categories, colors);
  return { guess: { ...guess, made }, edit: { ...card.edit, ...refit(valueOf(item, card), card.guess.made, made) } };
};

/**
 * 確かめ待ちの服（items）と、1 着ずつの書きかけ。
 *   list    … 並べる順の服。はっきり分からなかった服が先。あとから読み終わった服は下に足すので、いま直している服が動かない
 *   cards   … { 服の ID: { guess: AI の見立て, blank: 並べたとき、カテゴリが空だったか, edit: 書きかけの直し, open: 季節などの欄を開いているか } }
 *   loading … まだ並べていない服があるか
 *   fold(ID, 開いたか) / edit(ID, 直すところ) / choose(ID, { type } か { color }) / paint(ID, 色の候補の名前) / addOption('colors' など, 名前) → 足せたか
 *   keep(ID) … 書きかけを、確かめ待ちのまま保存する。ID を省くと全部
 */
export const useCards = (items) => {
  const { byId, categories, colors, patchItems, setOption } = useCloset();
  const [order, setOrder] = useKept('order', []);
  const [cards, setCards] = useKept('cards', {});
  const latest = useRef({});
  latest.current = { items, byId, cards, categories, colors };

  const coming = useMemo(() => items.filter((i) => !order.includes(i.id)), [items, order]);
  useEffect(() => {
    if (!coming.length) return undefined;
    let on = true;
    readGuesses(coming, categories, colors).then((found) => {
      if (!on) return;
      const made = Object.fromEntries(coming.map((i) => [i.id, { ...found[i.id], blank: !i.category }]));
      const rank = (i) => (isDoubtful(made[i.id]) ? 0 : 1);
      const ids = [...coming].sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt).map((i) => i.id);
      setCards((all) => ({ ...made, ...all }));
      setOrder((o) => [...o, ...ids.filter((id) => !o.includes(id))]);
    });
    return () => { on = false; };
  }, [coming, categories, colors, setCards, setOrder]);
  const list = useMemo(() => { const now = new Map(items.map((i) => [i.id, i])); return order.map((id) => now.get(id)).filter(Boolean); }, [items, order]);

  // 開いた所も覚えておく。くわしく直して戻ったときに、高さが変わって見ていた場所がずれないように。
  const fold = useCallback((id, open) => setCards((all) => (Boolean(all[id]?.open) === open ? all : { ...all, [id]: { ...all[id], open } })), [setCards]);
  const edit = useCallback((id, patch) => setCards((all) => ({ ...all, [id]: { ...all[id], edit: { ...all[id]?.edit, ...patch } } })), [setCards]);
  const choose = useCallback(async (id, patch, fixed) => {
    const { remake } = await loadAi();
    const item = latest.current.byId.get(id);
    if (!item) return;
    setCards((all) => {
      const next = redo(remake, item, all[id], patch, latest.current);
      return { ...all, [id]: { ...all[id], ...next, edit: { ...next.edit, ...fixed } } };
    });
  }, [setCards]);
  const paint = useCallback((id, color) => {
    const tone = canonicalColor(color);
    if (tone && latest.current.cards[id]?.guess) return choose(id, { color: tone }, { color });
    return edit(id, { color });
  }, [choose, edit]);
  const addOption = useCallback(async (kind, name) => {
    const { categories: a, colors: b } = latest.current;
    const lists = { categories: a, colors: b };
    if (!(await setOption(kind, [...lists[kind], name]))) return false;
    const { remake } = await loadAi();
    const more = { ...lists, [kind]: [...lists[kind], name] };
    // 同じ色の服がほかにもあれば、それも新しい候補に合わせる。
    setCards((all) => Object.fromEntries(Object.entries(all).map(([id, card]) => {
      const item = latest.current.byId.get(id);
      return [id, item && card.guess ? { ...card, ...redo(remake, item, card, {}, more) } : card];
    })));
    return true;
  }, [setOption, setCards]);

  const keep = useCallback(async (only) => {
    const patches = latest.current.items.filter((i) => !only || i.id === only).map((i) => {
      const value = valueOf(i, latest.current.cards[i.id]);
      Object.keys(formErrors(value)).forEach((k) => { delete value[k]; });   // 読めない値段や年は、直してもらうまで入れない
      return { id: i.id, ...changes(i, value) };
    }).filter((p) => Object.keys(p).length > 1);
    if (patches.length) await patchItems(patches);
  }, [patchItems]);
  // 何着も直してから「すべてこれでよい」を押す人もいる。その前に読みこみ直したり、電池が切れたりしても、直したところを失わない。
  // 「これでよい」はまだなので、次も確かめ待ちに出る。
  useEffect(() => { const id = setTimeout(() => keep(), REST_MS); return () => clearTimeout(id); }, [cards, keep]);
  useEffect(() => { const stop = onLeave(() => keep()); return () => { stop(); keep(); }; }, [keep]);

  return { list, cards, loading: coming.length > 0, fold, edit, choose, paint, addOption, keep };
};
