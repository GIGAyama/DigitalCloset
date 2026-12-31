import { useRef } from 'react';
import { useCloset } from '../../closet.jsx';
import { sameSet } from '../../lib/coords.js';
import { isAtHand } from '../../lib/items.js';
import { useKept } from '../../nav.jsx';
import { useAi } from '../../ui/ai.jsx';
import { NO_SITUATION, requestText } from '../../ui/Situation.jsx';

const COUNT = 3;   // 1 度に見せる案の数

/**
 * AIスタイリストの条件と答え。服の詳細を見て戻ってきても残る。
 *   cond  … いまの条件 { base, situation, text }
 *   page  … いま見せている答え { cond, outfits, note, end }。まだなら null。end は、ほかの案がもう無い印
 *   shown … page のうち、いま見せる案 / from … 前のページまでに見せた案の数（案の番号に使う）
 * think（考えてもらう）・next（ほかの案）・replace（代わりを入れる）は、案が増えたら true、もう無ければ false、失敗したら undefined を返す。
 */
export const useStylist = (base) => {
  const closet = useCloset();
  const { byId, coords } = closet;
  const ai = useAi();
  const [cond, setCond] = useKept('cond', () => ({ base: byId.has(base) ? base : null, situation: NO_SITUATION, text: '' }));
  const [{ pages, at }, setAnswers] = useKept('answers', { pages: [], at: 0 });
  const page = pages[at] || null;
  const all = pages.flatMap((p) => p.outfits);

  // 「合わない」と答えた案と、手放した服や手元に無い服が入った案は見せない。主役に選んだ服は、手元に無くてもよい。
  const ready = (id, main) => { const i = byId.get(id); return i && !i.disposedAt && (id === main || isAtHand(i)); };
  const visible = (p) => p.outfits.filter((o) => o.itemIds.every((id) => ready(id, p.cond.base)) && !coords.some((c) => c.hidden && sameSet(c.itemIds, o.itemIds)));

  const latest = useRef(closet);
  latest.current = closet;
  const ask = (where, before, count) => ai.run((m) => m.askStylist({
    base: latest.current.byId.get(where.base) || null, request: requestText(where.situation, where.text), count, seen: before.map((o) => o.itemIds), closet: latest.current,
  }));
  const patch = (fn) => setAnswers((a) => ({ ...a, pages: a.pages.map((p, n) => (n === at ? { ...p, ...fn(p) } : p)) }));

  const think = async () => {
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
  const replace = async (bad) => {
    const r = await ask(page.cond, all, 1);
    if (r?.outfits.length) patch((p) => ({ outfits: p.outfits.flatMap((o) => (o === bad ? [o, ...r.outfits] : [o])) }));
    return r && r.outfits.length > 0;
  };

  return {
    ai, cond, page, think, next, replace,
    change: (p) => setCond((c) => ({ ...c, ...p })),
    prev: () => setAnswers({ pages, at: at - 1 }),
    shown: page ? visible(page) : [],
    from: pages.slice(0, at).reduce((n, p) => n + visible(p).length, 0),
    hasPrev: at > 0,
  };
};
