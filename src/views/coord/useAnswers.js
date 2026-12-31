import { useCloset } from '../../closet.jsx';
import { isAtHand, sameSet } from '../../lib/items.js';

export const COUNT = 3;   // 1 度に見せる案の数
export const NO_ANSWERS = { pages: [], at: 0 };

/**
 * 案を 3 つずつ見せて、「ほかの案」「前の案」「合わない」に答えるしくみ。AI スタイリストと、その日のおすすめで使う。
 *   answers・setAnswers … 答えの置き場所。{ pages: [{ cond, outfits, note, end }], at いま見せているページ }。cond は、頼んだときの条件（形は自由）
 *   ask(cond, before, count) … before のほかから、count 組まで選んでもらう。返り値は { outfits, note }。失敗したら undefined
 * 返り値
 *   page  … いま見せている答え。まだなら null。end は、ほかの案がもう無い印
 *   shown … page のうち、いま見せる案 / from … 前のページまでに見せた案の数（案の番号に使う）
 *   think（考えてもらう）・next（ほかの案）・replace（代わりを入れる）は、案が増えたら true、もう無ければ false、失敗したら undefined を返す
 */
export const useAnswers = (answers, setAnswers, ask) => {
  const { byId, coords } = useCloset();
  const { pages, at } = answers;
  const page = pages[at] || null;
  const all = pages.flatMap((p) => p.outfits);

  // 「合わない」と答えた案と、手放した服や手元に無い服が入った案は見せない。主役に選んだ服は、手元に無くてもよい。
  const ready = (id, main) => { const i = byId.get(id); return i && !i.disposedAt && (id === main || isAtHand(i)); };
  const complete = (o, p) => o.itemIds.every((id) => ready(id, p.cond.base));
  const visible = (p) => p.outfits.filter((o) => complete(o, p) && !coords.some((c) => c.hidden && sameSet(c.itemIds, o.itemIds)));
  const patch = (fn) => setAnswers((a) => ({ ...a, pages: a.pages.map((p, n) => (n === at ? { ...p, ...fn(p) } : p)) }));

  const think = async (cond) => {
    const r = await ask(cond, [], COUNT);
    if (r) setAnswers({ pages: [{ ...r, cond }], at: 0 });
    return r && true;
  };
  const next = async () => {
    if (at < pages.length - 1) { setAnswers({ pages, at: at + 1 }); return true; }
    const r = await ask(page.cond, all, COUNT);
    if (r?.outfits.length) setAnswers({ pages: [...pages, { ...r, cond: page.cond }], at: at + 1 });
    else if (r) patch(() => ({ end: true }));
    return r && r.outfits.length > 0;
  };
  // 代わりは、同じ場所に入れる。もとの案も残しておき、「元に戻す」を押したら、また見せる。
  const replace = async (bad) => {
    const r = await ask(page.cond, all, 1);
    if (r?.outfits.length) patch((p) => ({ outfits: p.outfits.flatMap((o) => (o === bad ? [o, ...r.outfits] : [o])) }));
    return r && r.outfits.length > 0;
  };
  return {
    page, think, next, replace,
    prev: () => setAnswers({ pages, at: at - 1 }),
    shown: page ? visible(page) : [],
    broken: Boolean(page) && page.outfits.some((o) => !complete(o, page)),   // 手元に無くなった服のある案が、まじっているか
    from: pages.slice(0, at).reduce((n, p) => n + visible(p).length, 0),
    hasPrev: at > 0,
  };
};
