import { useRef } from 'react';
import { useCloset } from '../../closet.jsx';
import { useKept } from '../../nav.jsx';
import { useAi } from '../../ui/ai.jsx';
import { NO_SITUATION, requestText } from '../../ui/Situation.jsx';
import { NO_ANSWERS, useAnswers } from './useAnswers.js';

/**
 * AIスタイリストの条件と答え。服の詳細を見て戻ってきても残る。
 *   cond … いまの条件 { base, situation, text } / change … 条件を変える / ほかは useAnswers() のとおり
 */
export const useStylist = (base) => {
  const closet = useCloset();
  const ai = useAi();
  const [cond, setCond] = useKept('cond', () => ({ base: closet.byId.has(base) ? base : null, situation: NO_SITUATION, text: '' }));
  const [answers, setAnswers] = useKept('answers', NO_ANSWERS);
  const latest = useRef(closet);
  latest.current = closet;
  const list = useAnswers(answers, setAnswers, (where, before, count) => ai.run((m) => m.askStylist({
    base: latest.current.byId.get(where.base) || null, request: requestText(where.situation, where.text), count, seen: before.map((o) => o.itemIds), closet: latest.current,
  })));
  return { ai, cond, ...list, think: () => list.think(cond), change: (p) => setCond((c) => ({ ...c, ...p })) };
};
