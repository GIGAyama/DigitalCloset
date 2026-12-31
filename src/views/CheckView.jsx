import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { LABELS, changes } from '../lib/itemEdit.js';
import { autoName, formErrors } from '../lib/items.js';
import { useKept, useNav } from '../nav.jsx';
import { PhotoViewer } from '../ui/PhotoViewer.jsx';
import { shield } from '../ui/press.js';
import { useAnnounce, useToast } from '../ui/toast.jsx';
import { Button, Empty, Page, Spinner } from '../ui/index.jsx';
import { useHere } from '../ui/useHere.js';
import { CheckCard } from './edit/CheckCard.jsx';
import { Unread } from './edit/Unread.jsx';
import { useCards, valueOf } from './edit/useCards.js';

const nameOf = (value) => value.name.trim() || autoName(value);

/** まとめて登録した服の、AI の見立てを確かめる。 */
export default function CheckView() {
  const { active, patchItem, patchItems, removeItem } = useCloset();
  const { go, setTab } = useNav();
  const say = useAnnounce();
  const showToast = useToast();
  const here = useHere();
  const box = useRef(null);
  const waiting = useMemo(() => active.filter((i) => i.todo === 'check'), [active]);
  const unread = useMemo(() => active.filter((i) => i.todo === 'read').reverse(), [active]);
  // 読み終わっても、上の箱は残す。急に無くなると、下で直している服が動いて、押しまちがえる。
  const [met] = useKept('met', () => new Map());
  unread.forEach((i) => met.set(i.id, i));
  const read = [...met.values()].filter((i) => !unread.includes(i));
  const { list, cards, loading, fold, edit, choose, paint, addOption, keep } = useCards(waiting);
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState(false);
  const closeView = useCallback(() => setViewing(null), []);

  const latest = useRef({});
  latest.current = { list, cards };
  const next = useRef('');        // 次にフォーカスを置く服
  const undoNote = useRef(null);  // 「元に戻す」の付いた知らせを消す関数
  useEffect(() => {
    if (!next.current) return;
    const card = box.current?.querySelector(`[data-check="${CSS.escape(next.current)}"]`);
    if (!card && loading && next.current !== 'done') return;   // これから並ぶ服
    next.current = '';
    // カテゴリや色が空の服は、その欄から。読んでいる途中で、いまある服をぜんぶ済ませたときは、次に押すものがまだ無いので、画面の中身へ。
    const empty = card && [...card.querySelectorAll('select')].find((el) => !el.value);
    (empty || card?.querySelector('[data-ok]') || box.current?.querySelector('[data-done]') || box.current?.closest('main'))?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  }, [list, loading]);

  /** 直さないと保存できない所があれば、そこを開いて知らせる。 */
  const isBad = useCallback((item) => {
    const bad = formErrors(valueOf(item, latest.current.cards[item.id]));
    const [field] = Object.keys(bad);
    if (!field) return false;
    showToast(`${LABELS[field]}：${bad[field]}`, 'error');
    const input = box.current.querySelector(`[data-check="${CSS.escape(item.id)}"] [data-field="${field}"]`);
    input.closest('details').open = true;
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'center' });
    return true;
  }, [showToast]);

  const on = useMemo(() => {
    const toNext = (id) => { const { list: all } = latest.current; const at = all.findIndex((i) => i.id === id); next.current = (all[at + 1] || all[at - 1])?.id || 'done'; };
    return {
      fold, edit, choose, paint,
      view: setViewing,
      // 押したボタンは消えるので、フォーカスは、いま足した候補の入った欄へ移す。
      addOption: async (id, kind, name) => {
        if (!(await addOption(kind, name))) return;
        say(`「${name}」を候補に足しました`);
        box.current?.querySelector(`[data-check="${CSS.escape(id)}"] select[data-kind="${kind}"]`)?.focus({ preventScroll: true });
      },
      ok: async (item) => {
        if (isBad(item)) return;
        const value = valueOf(item, latest.current.cards[item.id]);
        const rest = latest.current.list.length - 1;
        toNext(item.id);
        if (!(await patchItem(item.id, { ...changes(item, value), todo: '' }))) { next.current = ''; return; }
        shield();
        say(`${nameOf(value)}を確かめました。のこり${rest}着`);
      },
      detail: async (item) => { await keep(item.id); if (here.current) go({ view: 'edit', id: item.id }); },
      remove: async (item) => {
        toNext(item.id);
        const undo = await removeItem(item.id);
        if (!undo) { next.current = ''; return; }
        shield();
        undoNote.current = showToast('登録をやめました', 'info', { action: { label: '元に戻す', run: undo } });
      },
    };
  }, [fold, edit, choose, paint, addOption, keep, isBad, patchItem, removeItem, go, here, say, showToast]);

  const okAll = async () => {
    if (list.some(isBad)) return;
    setBusy(true);
    next.current = 'done';
    const done = await patchItems(list.map((i) => ({ id: i.id, ...changes(i, valueOf(i, cards[i.id])), todo: '' })));
    setBusy(false);
    if (!done) { next.current = ''; return; }
    // 元に戻すときも、直したところは残して、確かめ待ちにだけ戻す。
    undoNote.current = showToast(`${list.length}着を確かめました`, 'success', { action: { label: '元に戻す', run: () => patchItems(list.map(({ id }) => ({ id, todo: 'check' }))) } });
  };
  const bySelf = async () => {
    const ids = unread.map((i) => i.id);
    met.clear();   // AI は読んでいないので、「読み終わりました」の箱は残さない
    [next.current] = ids;
    if (!(await patchItems(ids.map((id) => ({ id, todo: 'check' }))))) { next.current = ''; return; }
    showToast(`${ids.length}着を下に並べました`, 'info', { action: { label: '元に戻す', run: () => patchItems(ids.map((id) => ({ id, todo: 'read' }))) } });
  };

  // 読んでいる途中は、上に「のこり5着を読んでいます」と出ている。同じ「のこり」を、ちがう数で使わない。
  const all = `${unread.length ? 'この' : 'のこり'}${list.length}着を${list.length > 1 ? 'すべて' : ''}これでよいにする`;
  const toFill = () => {
    undoNote.current?.();   // 値段の画面に「元に戻す」が残ると、入れた値段を取り消すものに見える
    go({ view: 'fill' }, { replace: true });
  };

  return (
    <Page width="max-w-6xl" bar={list.length > 0 && (
      <div className="flex md:justify-end">
        <Button kind="main" icon={CheckCheck} busy={busy} data-save onClick={okAll} className="w-full md:w-auto md:px-8 max-[359px]:[&>svg]:hidden">{all}</Button>
      </div>
    )}>
      <div ref={box}>
        {(unread.length > 0 || (read.length > 0 && list.length > 0)) && <Unread items={unread} done={read} onSelf={bySelf} />}
        {list.length > 0 && (
          <>
            {/* 数や、読み終わったかどうかで、文を変えない。行の数が変わると、下で直している服が動いてしまう。 */}
            <p className="text-sm text-gray-700 mb-3 leading-relaxed">カテゴリ・色・名前を確かめてください。</p>
            <ul className="grid gap-4 items-start grid-cols-1 md:grid-cols-2 xl:grid-cols-3 short:!grid-cols-1">{list.map((i) => <CheckCard key={i.id} item={i} card={cards[i.id]} on={on} />)}</ul>
          </>
        )}
        {!list.length && loading && !unread.length && <Spinner />}
        {!list.length && !loading && !unread.length && (
          <Empty icon={CheckCheck} title="すべて確かめました" text="値段は、続けてまとめて入れられます。">
            <Button kind="main" data-done onClick={() => setTab('closet')}>クローゼットへ</Button>
            <Button onClick={toFill}>値段をまとめて入れる</Button>
          </Empty>
        )}
      </div>
      <PhotoViewer src={viewing?.imageUrl} alt={viewing?.name} onClose={closeView} />
    </Page>
  );
}
