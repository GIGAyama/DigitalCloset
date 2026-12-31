import { useCallback, useEffect, useRef } from 'react';
import { useCloset } from '../../closet.jsx';
import { sceneOf } from '../../lib/coords.js';
import { isAtHand, sameSet } from '../../lib/items.js';
import { useKept } from '../../nav.jsx';
import { useAi } from '../../ui/ai.jsx';
import { NO_SITUATION, requestText } from '../../ui/Situation.jsx';
import { useAnnounce } from '../../ui/toast.jsx';
import { rememberShown, shownNear } from './shown.js';

/**
 * その日に着るコーデを、1 組ずつ選んでもらう。開くと、押さなくても 1 組出る。
 *   outfit … いま見せる 1 組 { itemIds, reason }。無ければ null
 *   any    … いままでに見せて、いまも見せられるものがあるか / end … ほかの組み合わせが、もう無いか
 *   more() … ほかの案 / again() … はじめから / change(場面) … 選び直す / dislike() … 「合わない」のあと、次へ進む
 * 見せたものと選んだ場面は、服の詳細を見て戻ってきても残る。
 */
export const usePick = (date) => {
  const closet = useCloset();
  const { byId, coords, noteOf } = closet;
  const ai = useAi();
  const { run } = ai;
  const say = useAnnounce();
  const [{ situation, shown, refused, end }, setState] = useKept(`pick-${date}`, () => (
    { situation: { ...NO_SITUATION, scene: sceneOf(noteOf(date)?.events || []) }, shown: [], refused: null, end: false }));

  // 「合わない」と答えたものは見せない。その知らせの「元に戻す」を押したら、また見せる。
  const live = shown.filter((o) => !coords.some((c) => c.hidden && sameSet(c.itemIds, o.itemIds)));
  const last = live[live.length - 1] || null;
  // 代わりを選んでいる間に、その前の案をちらりと見せない。
  const waiting = ai.busy && last !== shown[shown.length - 1];
  const outfit = live.includes(refused) ? refused : waiting ? null : last;

  const latest = useRef(closet);
  latest.current = closet;
  const pick = useCallback(async (where, before, { no = null, quiet = false } = {}) => {
    const r = await run((m) => m.askStylist({ request: requestText(where), count: 1, seen: before.map((o) => o.itemIds), past: shownNear(date), closet: { ...latest.current, today: date } }));
    if (!r) return;
    const [next] = r.outfits;
    if (next) rememberShown(date, next.itemIds);
    setState({ situation: where, shown: next ? [...before, next] : before, refused: no, end: !next });
    if (!quiet) say(next ? `次の案です。${next.itemIds.map((id) => latest.current.byId.get(id)?.name).join('、')}` : 'ほかの組み合わせは見つかりませんでした');
  }, [run, say, date, setState]);

  // 戻ってきたときに、見せていた服を手放したり、洗濯中にしたりしていれば、選び直す。
  const first = useRef(null);
  first.current = () => { if (!outfit?.itemIds.every((id) => byId.has(id) && isAtHand(byId.get(id)))) pick(situation, shown, { quiet: true }); };
  useEffect(() => { first.current(); }, []);

  return {
    ai, situation, outfit, end, any: live.length > 0,
    more: () => pick(situation, shown),
    again: () => pick(situation, []),
    change: (where) => { setState((s) => ({ ...s, situation: where })); pick(where, []); },
    dislike: () => pick(situation, shown, { no: outfit }),
  };
};
