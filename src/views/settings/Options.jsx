import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Palette, Pencil, Plus, RotateCcw, Tags, Trash2 } from 'lucide-react';
import { swatch } from '../../ai/color.js';
import { firstOptions, useCloset } from '../../closet.jsx';
import { countBy } from '../../lib/items.js';
import { moveOption, putBack, strays, whyNot, withOption } from '../../lib/options.js';
import { Button, Card, Dialog, Field, Heading, IconButton, cx, inputClass } from '../../ui/index.jsx';
import { useAnnounce, useToast } from '../../ui/toast.jsx';
import { GoRow, Lead } from './parts.jsx';

const KINDS = {
  categories: { field: 'category', title: 'カテゴリの候補', icon: Tags, example: '例: ルームウェア' },
  colors: { field: 'color', title: '色の候補', icon: Palette, example: '例: アイボリー' },
};
const AGAIN = 1200;   // 並べかえのボタンを、この間に同じ所でもう 1 度押したら、続けて動かしている（ミリ秒）
const ICON = 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 aria-disabled:opacity-40';
const rowOf = (name) => `[data-option="${CSS.escape(name)}"]`;

/** 名前を変えているときの 1 行。 */
function Rename({ name, count, list, onSave, onCancel }) {
  const [value, setValue] = useState(name);
  const [wrong, setWrong] = useState('');
  const form = useRef(null);
  // 下のほうの行では、決めるボタンが画面の外になる。
  useEffect(() => { form.current.scrollIntoView({ block: 'nearest' }); }, []);
  const next = value.trim();
  const merge = next !== name && list.includes(next);
  const submit = (e) => {
    e.preventDefault();
    if (!next) { setWrong('名前を入れてください'); form.current.querySelector('input').focus(); } else if (next === name) onCancel(); else onSave(next);
  };
  // Esc でやめるのは、この行だけ。窓ごと閉じると、どこを直していたのか分からなくなる。
  const onKeyDown = (e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.stopPropagation(); onCancel(); } };
  return (
    <form ref={form} className="flex-1 min-w-0 py-2 pr-3" onSubmit={submit} onKeyDown={onKeyDown}>
      <Field label={`「${name}」の新しい名前`} error={wrong}
        hint={merge ? `「${next}」は、もうあります。変えると、1つにまとまります。` : count > 0 && `この名前の服${count}着も、いっしょに変わります。`}>
        <input autoFocus value={value} onChange={(e) => { setValue(e.target.value); setWrong(''); }} onFocus={(e) => e.target.select()} className={inputClass} />
      </Field>
      <div className="flex flex-wrap gap-2 mt-2.5">
        <Button onClick={onCancel}>やめる</Button>
        <Button type="submit" kind="main">{merge ? 'まとめる' : '名前を変える'}</Button>
      </div>
    </form>
  );
}

/** latest … いちばん新しい useCloset() の値の入った ref。窓を閉じたあとの「元に戻す」でも使う */
function OptionDialog({ kind, latest, onClose }) {
  const { items, [kind]: list, setOption, renameOption, patchItems } = useCloset();
  const { field, title, example } = KINDS[kind];
  const showToast = useToast();
  const say = useAnnounce();
  const box = useRef(null);
  const [name, setName] = useState('');
  const [told, setTold] = useState(null);       // 入れる欄の下に出す文 { text, bad }
  const [editing, setEditing] = useState('');
  const [moved, setMoved] = useState('');       // いま動かした行。どこへ行ったのか分かるように、少しの間だけ色を付ける
  const held = useRef(null);                    // 前に押した、並べかえのボタン
  const next = useRef('');                      // 並びが変わったあとに、フォーカスを置く所
  const counts = countBy(items, (i) => i[field]);
  const others = strays(items, field, list);
  const first = firstOptions(kind);
  const same = first.length === list.length && first.every((x, n) => x === list[n]);

  useLayoutEffect(() => {
    if (!next.current) return;
    const el = box.current.querySelector(next.current);
    next.current = '';
    el?.focus({ preventScroll: true });
    el?.closest('li').scrollIntoView({ block: 'nearest' });
  }, [list, editing]);
  useEffect(() => {
    if (!moved) return undefined;
    const id = setTimeout(() => setMoved(''), 2500);
    return () => clearTimeout(id);
  }, [moved, list]);

  /** 並びを変える。to は、変わったあとにフォーカスを置く所。 */
  const change = async (after, to = '') => {
    next.current = to;
    const ok = await setOption(kind, after);
    if (!ok) next.current = '';
    return ok;
  };
  /** 「元に戻す」は、押したときの並びから考える。知らせが出ている間に足したものを、消さないように。 */
  const undoable = (message, undo) => showToast(message, 'success', { action: { label: '元に戻す', run: () => undo(latest.current) } });

  const add = async (e) => {
    e.preventDefault();
    const value = name.trim();
    const why = whyNot(list, value);
    if (why) { setTold({ text: why, bad: true }); e.currentTarget.querySelector('input').focus(); return; }
    const after = withOption(list, value);
    if (!(await change(after))) return;
    setName('');
    setMoved(value);
    setTold({ text: `「${value}」を足しました（上から${after.indexOf(value) + 1}番目）` });
  };
  const adopt = async (x) => { if (await change(withOption(list, x), rowOf(x))) { setMoved(x); say(`「${x}」を足しました`); } };

  const move = async (e, x, step) => {
    const h = held.current;
    const now = { x: e.clientX, y: e.clientY, at: Date.now() };
    // 動かすと、押した所には別の行が来る。すぐにまた同じ所を押したら、いま動かしたものを、もう 1 つ動かす。
    const more = h && h.step === step && e.detail > 0 && now.at - h.at < AGAIN && Math.hypot(now.x - h.x, now.y - h.y) < 24;
    const target = more ? h.name : x;
    held.current = { ...now, step, name: target };
    const after = moveOption(list, target, step);
    if (after === list) { say(`「${target}」は、もういちばん${step < 0 ? '上' : '下'}です`); return; }
    setMoved(target);
    if (await change(after, `${rowOf(target)} [data-step="${step}"]`)) say(`「${target}」を、上から${after.indexOf(target) + 1}番目に動かしました`);
  };
  const remove = async (x, n) => {
    if (list.length === 1) { showToast('候補は、1つは残してください', 'error'); return; }
    if (!(await change(list.filter((y) => y !== x), rowOf(list[n + 1] || list[n - 1])))) return;
    undoable(`「${x}」を候補から消しました${counts.has(x) ? '。服はそのままです' : ''}`, (now) => setOption(kind, putBack(now[kind], x, list)));
  };
  const rename = async (from, to) => {
    const merged = list.includes(to);
    const ids = items.filter((i) => i[field] === from).map((i) => i.id);
    next.current = rowOf(to);
    if (!(await renameOption(kind, from, to))) { next.current = ''; return; }
    setEditing('');
    setMoved(to);
    undoable(`「${from}」を「${to}」に${merged ? 'まとめました' : '変えました'}${ids.length ? `。服${ids.length}着も直しました` : ''}`, async (now) => {
      // そのあとに、ほかの名前へ変えた服は、そのままにする。
      const back = now.items.filter((i) => ids.includes(i.id) && i[field] === to);
      if (back.length && !(await patchItems(back.map(({ id }) => ({ id, [field]: from }))))) return;
      setOption(kind, merged ? putBack(now[kind], from, list) : now[kind].map((x) => (x === to ? from : x)));
    });
  };
  const reset = async () => {
    if (await change(first, 'li')) undoable('はじめの候補に戻しました', (now) => setOption(kind, [...list, ...now[kind].filter((x) => !first.includes(x) && !list.includes(x))]));
  };

  return (
    <Dialog open sheet onClose={onClose} title={title}>
      <Lead>服を登録するときに、この順番で出ます。</Lead>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={add}>
        <Field label="新しく足す" className="flex-[1_1_8rem] min-w-0"><input value={name} onChange={(e) => { setName(e.target.value); setTold(null); }} placeholder={example} className={inputClass} /></Field>
        <Button type="submit" kind="main" icon={Plus}>足す</Button>
      </form>
      <p role="status" className={cx('text-xs font-bold ml-1 leading-relaxed', told && 'mt-1.5', told?.bad ? 'text-red-700' : 'text-emerald-800')}>{told?.text}</p>

      <ul ref={box} aria-label={title} className="mt-4 rounded-2xl border border-gray-200 divide-y divide-gray-200">
        {list.map((x, n) => (
          <li key={x} data-option={x} tabIndex={-1} className={cx('focus-inset flex flex-wrap items-center gap-x-1 pl-4 pr-1 py-1 first:rounded-t-2xl last:rounded-b-2xl transition-colors', moved === x && 'bg-blue-50')}>
            {editing === x ? <Rename name={x} count={counts.get(x) || 0} list={list} onSave={(to) => rename(x, to)} onCancel={() => { next.current = `${rowOf(x)} [data-rename]`; setEditing(''); }} /> : (
              <>
                <div className="flex-[1_1_5rem] min-w-0 flex items-center gap-2.5">
                  {kind === 'colors' && <span aria-hidden="true" className={cx('shrink-0 w-4 h-4 rounded-full border border-gray-500 forced-color-adjust-none max-[359px]:hidden', !swatch(x) && 'border-dashed')} style={{ backgroundColor: swatch(x) || undefined }} />}
                  <p className="min-w-0 flex flex-wrap items-baseline gap-x-2 text-sm text-gray-900 font-medium"><span className="min-w-0 break-words">{x}</span>{counts.has(x) && <span className="text-xs font-normal text-gray-600">{counts.get(x)}着</span>}</p>
                </div>
                <div className="ml-auto flex flex-wrap justify-end">
                  <IconButton label={`「${x}」を上へ`} icon={ArrowUp} size={18} data-nav="up" data-step="-1" aria-disabled={n === 0} onClick={(e) => move(e, x, -1)} className={ICON} />
                  <IconButton label={`「${x}」を下へ`} icon={ArrowDown} size={18} data-nav="down" data-step="1" aria-disabled={n === list.length - 1} onClick={(e) => move(e, x, 1)} className={ICON} />
                  <IconButton label={`「${x}」の名前を変える`} icon={Pencil} size={18} data-rename onClick={() => setEditing(x)} />
                  <IconButton label={`「${x}」を消す`} icon={Trash2} size={18} onClick={() => remove(x, n)} />
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold text-gray-900">服に付いているのに、候補に無い名前</h3>
          <p className="text-xs text-gray-600 mt-1 leading-relaxed">押すと、候補に足します。</p>
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {others.map(([x, n]) => <li key={x} className="max-w-full"><Button size="sm" kind="line" icon={Plus} onClick={() => adopt(x)} aria-label={`${x}（${n}着）を候補に足す`} className="max-w-full [overflow-wrap:anywhere]">{x}（{n}着）</Button></li>)}
          </ul>
        </div>
      )}
      {!same && <Button kind="line" size="sm" icon={RotateCcw} className="mt-6" onClick={reset}>はじめの候補に戻す</Button>}
    </Dialog>
  );
}

export function Options() {
  const closet = useCloset();
  const latest = useRef(closet);
  latest.current = closet;
  const [open, setOpen] = useState('');
  return (
    <Card>
      <Heading icon={Tags}>選ぶときの候補</Heading>
      <div className="grid grid-cols-1 gap-2.5">
        {Object.entries(KINDS).map(([kind, { title, icon }]) => <GoRow key={kind} icon={icon} title={title} note={closet[kind]} count={`${closet[kind].length}個`} onClick={() => setOpen(kind)} />)}
      </div>
      {open && <OptionDialog kind={open} latest={latest} onClose={() => setOpen('')} />}
    </Card>
  );
}
