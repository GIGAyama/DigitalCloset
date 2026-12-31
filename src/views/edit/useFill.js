import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useCloset } from '../../closet.jsx';
import { lacks, toValue } from '../../lib/itemEdit.js';
import { formErrors } from '../../lib/items.js';
import { useKept } from '../../nav.jsx';
import { onLeave, useDraft } from '../../ui/useDraft.js';

export const KINDS = ['price', 'purchaseYear', 'size'];
const errorOf = (kind, text, item) => formErrors({ [kind]: text, createdAt: item.createdAt })[kind];
const isSame = (a, b) => String(a ?? '') === String(b ?? '');

/**
 * まとめて入れる画面の、並べる服と、打ちかけの文字。欄を出るたびに 1 つずつ保存する。
 *   missing … { 種類: まだ入っていない服 } / rows … いま並べている服
 *   drafts  … いまの種類の打ちかけ。{ 服の ID: { text, error（読めなかったわけ） } }。保存したら消える
 */
export const useFill = () => {
  const { active, byId, patchItem, patchItems } = useCloset();
  const missing = useMemo(() => Object.fromEntries(KINDS.map((k) => [k, active.filter((i) => lacks(i, k))])), [active]);
  const [kind, setKind] = useKept('kind', () => KINDS.find((k) => missing[k].length) || KINDS[0]);
  // 入れた服も、並びから消さない。並びが動くと、次の服に打ちまちがえる。
  const [lists, setLists] = useKept('lists', { price: [], purchaseYear: [], size: [] });
  const more = missing[kind].filter((i) => !lists[kind].includes(i.id));
  if (more.length) setLists({ ...lists, [kind]: [...lists[kind], ...more.map((i) => i.id)] });
  const rows = useMemo(() => lists[kind].map((id) => byId.get(id)).filter((i) => i && !i.disposedAt), [lists, kind, byId]);

  const [drafts, setDrafts] = useKept('drafts', { price: {}, purchaseYear: {}, size: {} });
  const now = useRef(null);
  now.current = { kind, drafts, byId };

  // 読みこみ直したときは、打ちかけの文字も、並びも、続きから。端末への保存は、画面が閉じるまでに間に合わないことがある。
  const before = useDraft('fill', { at: Date.now(), kind, lists, drafts }, KINDS.some((k) => Object.values(drafts[k]).some(Boolean)));
  useEffect(() => {
    if (!before) return;
    // 控えたあとに保存した服は、保存した値のほうが新しい。
    const isOld = (id) => now.current.byId.get(id)?.updatedAt > before.at;
    setKind(before.kind);
    setLists(before.lists);
    setDrafts(Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(Object.entries(before.drafts[k]).filter(([id]) => !isOld(id)))])));
  }, [before, setKind, setLists, setDrafts]);

  const actions = useMemo(() => {
    const write = (k, id, draft) => setDrafts((all) => ({ ...all, [k]: { ...all[k], [id]: draft } }));
    // 保存しているあいだに続きを打っていたら、その文字には触らない。
    const settle = (k, id, text, draft) => setDrafts((all) => (all[k][id]?.text === text ? { ...all, [k]: { ...all[k], [id]: draft } } : all));
    const save = async (k, id, text) => {
      const item = now.current.byId.get(id);
      const value = toValue(k, text, item);
      const ok = isSame(value, item[k]) || await patchItem(id, { [k]: value });
      settle(k, id, text, ok ? undefined : { text, error: 'まだ保存できていません' });
    };
    /** 打った文字が読めるか。読めなければ、欄の下にわけを出す。 */
    const check = (id) => {
      const { kind: k, drafts: all, byId: map } = now.current;
      const text = all[k][id]?.text;
      const error = text !== undefined && errorOf(k, text, map.get(id));
      if (error) write(k, id, { text, error });
      return !error;
    };
    return {
      check,
      type: (id, text) => write(now.current.kind, id, { text }),
      /** 欄を出たとき。 */
      leave: (id) => {
        const { kind: k, drafts: all } = now.current;
        if (all[k][id] && check(id)) save(k, id, all[k][id].text);
      },
      /** ボタンで選んだ値を入れる。続けて押せるように、保存を待たずに欄へ出す。 */
      put: (id, text) => { const k = now.current.kind; write(k, id, { text }); save(k, id, text); },
    };
  }, [patchItem, setDrafts]);

  const typed = useCallback(() => {
    const { drafts: all, byId: map } = now.current;
    // ほかのタブで手放した服や消した服は、もう並びに無い。
    const shown = (id) => map.has(id) && !map.get(id).disposedAt;
    return KINDS.flatMap((k) => Object.entries(all[k]).filter(([id, d]) => d && shown(id)).map(([id, { text }]) => ({ kind: k, id, text, item: map.get(id) })));
  }, []);
  /** 読めない文字の残っている欄。無ければ undefined。 */
  const findBad = () => typed().find((d) => errorOf(d.kind, d.text, d.item));
  /** 打ちかけのうち、読めるものを保存する。保存できなければ false。 */
  const keep = useCallback(async () => {
    const patches = new Map();
    for (const { kind: k, id, text, item } of typed()) {
      const value = toValue(k, text, item);
      if (!errorOf(k, text, item) && !isSame(value, item[k])) patches.set(id, { ...patches.get(id), id, [k]: value });
    }
    return !patches.size || Boolean(await patchItems([...patches.values()]));
  }, [typed, patchItems]);

  // 打ちかけのまま、画面を離れたり、アプリを閉じたりしても残す。
  useEffect(() => { const stop = onLeave(() => keep()); return () => { stop(); keep(); }; }, [keep]);

  return { kind, setKind, missing, rows, drafts: drafts[kind], ...actions, findBad, keep };
};
