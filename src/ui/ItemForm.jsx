import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Sparkles } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { yearOf } from '../lib/date.js';
import { NO_NAME, SEASONS, autoName, fillBlank, formErrors, presetYear, toPrice, toYear, valuesOf, yen } from '../lib/items.js';
import { withOption } from '../lib/options.js';
import { loadAi } from './ai.jsx';
import { useAnnounce } from './toast.jsx';
import { Button, Chips, Field, IconButton, SeasonToggle, Select, cx, inputClass } from './index.jsx';

export { formErrors };

// 種類や色を選び直したときに、いっしょに書き直す欄。自分で直してあるものは変えない。
const MADE = ['name', 'category', 'color', 'seasons', 'material', 'coordinate', 'advice'];

/**
 * 服の情報の、書きかけ。登録と編集で使う。
 *   value / change(いまの値 => 新しい値)
 *   take(答え)   … analyzeImages() の答えを、空の欄にだけ入れる。書いてあるものとちがう答えは hints に残る
 *   hints       … { 欄: AI の案 } / use(欄) … その案を使う
 *   guess       … 見立ての候補。choose({ type } か { color }) で選び直す / addOption('color') … 候補に足す
 *   reset(値)   … 次の服の登録へ移る
 */
export const useItemForm = (first) => {
  const { categories, colors, setOption } = useCloset();
  const [state, setState] = useState(() => ({ value: first, hints: {}, guess: null }));
  const say = useAnnounce();
  const change = useCallback((fn) => setState((s) => ({ ...s, value: fn(s.value) })), []);
  const reset = useCallback((value) => setState({ value, hints: {}, guess: null }), []);
  const use = useCallback((key) => setState((s) => {
    const { [key]: hint, ...hints } = s.hints;
    return { ...s, value: { ...s.value, [key]: hint }, hints };
  }), []);

  const take = useCallback(async ({ data, seen, add }) => {
    const { remake } = await loadAi();
    setState((s) => {
      const { next, hints } = fillBlank(s.value, data);
      return { value: next, hints, guess: seen.types.length || seen.colors.length ? { seen, add, type: seen.types[0]?.key, color: seen.colors[0], made: remake(seen, {}, categories, colors) } : null };
    });
  }, [categories, colors]);

  const again = useCallback(async (patch, lists = { categories, colors }) => {
    const { remake } = await loadAi();
    setState((s) => {
      if (!s.guess) return s;
      const guess = { ...s.guess, ...patch };
      const made = remake(guess.seen, guess, lists.categories, lists.colors);
      const blank = (v) => !String(v ?? '').trim();
      const fresh = MADE.filter((k) => k in made && (blank(s.value[k]) || String(s.value[k]) === String(guess.made[k])));
      const value = { ...s.value, ...Object.fromEntries(fresh.map((k) => [k, made[k]])) };
      // 欄の下に出ている案も、選び直した見立てに合わせる。同じになった案は消す。
      const hints = Object.fromEntries(Object.entries(s.hints).map(([k, v]) => [k, MADE.includes(k) && k in made ? made[k] : v]).filter(([k, v]) => String(v) !== String(value[k])));
      return { ...s, value, hints, guess: { ...guess, made } };
    });
  }, [categories, colors]);
  const choose = useCallback(async (patch) => { await again(patch); say('名前・カテゴリ・色・季節を、選んだものに合わせました'); }, [again, say]);
  const addOption = useCallback(async (field) => {
    const kind = field === 'color' ? 'colors' : 'categories';
    const name = state.guess?.add[field];
    if (!name) return;
    const list = { categories, colors }[kind];
    const next = withOption(list, name);
    if (list.includes(name) || !(await setOption(kind, next))) return;
    const add = Object.fromEntries(Object.entries(state.guess.add).filter(([k]) => k !== field));
    await again({ add }, { categories, colors, [kind]: next });
  }, [state.guess, categories, colors, setOption, again]);

  return { ...state, change, take, use, choose, addOption, reset };
};

/** AI の見立て。ちがっていたら、次の候補から選び直せる。名前や季節も、いっしょに直る。 */
function Guess({ form }) {
  const { guess } = form;
  if (!guess) return null;
  const { seen, add } = guess;
  const row = (label, options, value, pick) => options.length > 1 && (
    <div className="flex items-start gap-3">
      <span className="shrink-0 w-9 pt-2 text-xs font-bold text-gray-700" aria-hidden="true">{label}</span>
      <Chips wrap label={`AIの見立て（${label}）`} options={options} value={value} onChange={pick} />
    </div>
  );
  return (
    <section aria-label="AIの見立て" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 space-y-3">
      <p className="flex items-start gap-2 text-sm font-bold text-blue-900">
        <Sparkles size={16} className="shrink-0 mt-1" aria-hidden="true" />
        <span>{(seen.sure ? ['AIの見立てです。', 'ちがうときは選び直せます'] : ['AIには、', 'はっきり分かりませんでした。', '近いものを選んでください']).map((t) => <span key={t} className="inline-block">{t}</span>)}</span>
      </p>
      {row('種類', seen.types.map((t) => [t.key, t.name]), guess.type, (type) => form.choose({ type }))}
      {row('色', seen.colors.map((c) => [c, c]), guess.color, (color) => form.choose({ color }))}
      {[['color', '色'], ['category', 'カテゴリ']].map(([field, label]) => add[field] && (
        <Button key={field} size="sm" kind="line" icon={Plus} onClick={() => form.addOption(field)}>「{add[field]}」を{label}の候補に足す</Button>
      ))}
    </section>
  );
}

const show = (key, v) => (key === 'price' ? yen(v) : Array.isArray(v) ? v.join('・') : v);
/** 書いてあるものとちがう、AI の案。押すまで入れない。 */
function Hint({ form, name }) {
  const box = useRef(null);
  if (!(name in form.hints)) return null;
  const text = String(show(name, form.hints[name]));
  const use = () => {
    const field = box.current.parentElement.querySelector('input, select, textarea, button');
    form.use(name);
    // 押したボタンは、案ごと消える。いま入った欄へフォーカスを移す。指の端末では、キーボードが開いてしまうので移さない。
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) field.focus();
  };
  return (
    <div ref={box} data-hint={name} className="flex items-center gap-2 mt-1 pl-3 pr-1 py-1 rounded-xl bg-blue-50 text-blue-900 text-xs leading-relaxed">
      <p className="flex-1 min-w-0 line-clamp-3"><span className="font-bold">AIの案：</span><span className={cx(text.length < 9 && 'inline-block')}>{text}</span></p>
      <Button size="sm" kind="line" onClick={use}>使う</Button>
    </div>
  );
}

/**
 * 候補から選ぶ欄。候補に無いものは「自分で入れる」で書ける。
 * ⚠️ 入力欄と datalist の組にしない。もう値が入っていると、その文字に合う候補しか出ないので、
 *    AI が入れたカテゴリを直したいときに、ほかの候補を見られない。
 */
function Choice({ label, value, options, onChange, placeholder }) {
  const [text, setText] = useState(null);   // 自分で入れている文字。候補から選ぶ欄を出しているときは null
  const from = useRef({ value: '', at: 0, byKey: false });
  const list = value && !options.includes(value) ? [value, ...options] : options;
  const open = () => { from.current = { value, at: Date.now(), byKey: false }; setText(''); };
  // 何か書くまでは、前の値のまま。矢印のキーで選んでいて、終わりの「自分で入れる」まで来ただけで消えないように。
  const write = (v) => { setText(v); onChange(v.trim() ? v : from.current.value); };
  // iPhone では、候補の窓が閉じるときに、出したばかりの欄からフォーカスだけが外れることがある（行き先は無い）。
  const onBlur = (e) => { if (text.trim() || e.relatedTarget || Date.now() - from.current.at > 600) setText(null); };
  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || !(e.key === 'Escape' || (e.key === 'ArrowUp' && !text.trim()))) return;
    e.preventDefault();
    from.current.byKey = true;   // 選ぶ欄へ、フォーカスもいっしょに帰す
    setText(null);
  };
  return (
    <Field label={label}>
      {text !== null
        ? <input autoFocus value={text} onChange={(e) => write(e.target.value)} onBlur={onBlur} onKeyDown={onKeyDown} className={inputClass} placeholder={placeholder} />
        : (
          <Select autoFocus={from.current.byKey} value={value} onChange={(e) => { if (e.target.value === '\n') open(); else onChange(e.target.value); }}>
            <option value="">選ぶ</option>
            {list.map((o) => <option key={o} value={o}>{o}</option>)}
            <option value={'\n'}>自分で入れる…</option>
          </Select>
        )}
    </Field>
  );
}

/** 買った年。はじめから登録した年が入っているので、ちがうときは − ＋ で直せる。 */
function YearField({ value, at, onChange, hint, error }) {
  const id = useId();
  const now = Number(yearOf());
  const year = Number(toYear(value, at)) || 0;
  // 空のときは、登録した年（登録する前なら今年）から選びはじめる。
  const move = (n) => onChange(year ? String(year + n) : presetYear('', at));
  const look = 'text-gray-700 bg-gray-100 hover:bg-gray-200 aria-disabled:opacity-40';
  const note = error || hint;
  return (
    // label で包まない。中に押すものが 3 つあり、名前がどれのものか決まらなくなる。
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-gray-700 ml-1 mb-1">購入年</label>
      <div className="flex flex-wrap items-center gap-1.5">
        <IconButton label="購入年を1年前にする" icon={Minus} onClick={() => move(-1)} className={look} />
        <input id={id} inputMode="numeric" maxLength={8} value={value} placeholder="不明" aria-invalid={Boolean(error)} aria-describedby={note ? `${id}-note` : undefined} data-field="purchaseYear"
          onChange={(e) => onChange(e.target.value)} onBlur={() => { const y = toYear(value, at); if (y && y !== value) onChange(y); }} className={cx(inputClass, 'flex-1 min-w-[3.25rem] !px-1 text-center')} />
        {/* disabled にしない。今年まで進めたところでフォーカスが外れて、キーボードの居場所が無くなる。 */}
        <IconButton label="購入年を1年あとにする" icon={Plus} aria-disabled={year >= now} onClick={() => year < now && move(1)} className={look} />
      </div>
      {note && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={cx('text-xs mt-1 ml-1 leading-relaxed', error ? 'font-bold text-red-700' : 'text-gray-600')}>{note}</p>}
    </div>
  );
}

const BEFORE = [0, 5, 10, 20, 30, 50, 100, 200, 300];

/** 服の情報を書く欄。form は useItemForm() の返り値、yearHint は購入年の下に出す説明。 */
export function ItemForm({ form, yearHint }) {
  const { items, categories, colors } = useCloset();
  const { value, change } = form;
  const brands = useMemo(() => valuesOf(items, 'brand').slice(0, 50), [items]);
  // サイズの候補は、同じカテゴリの服で使ったものから出す。靴の欄に「M」を出さない。
  const sizes = useMemo(() => valuesOf(items.filter((i) => i.category === value.category), 'size').slice(0, 20), [items, value.category]);
  // 前の年に買った服だけに聞く。今年買った服なら、これからの記録で足りる。
  const before = Number(value.wornBefore) || 0;
  const year = toYear(value.purchaseYear, value.createdAt || undefined);
  const old = before > 0 || (year && year < yearOf(value.createdAt || undefined));
  const set = (key) => (v) => change((now) => ({ ...now, [key]: v }));
  const text = (key) => ({ value: value[key] ?? '', onChange: (e) => set(key)(e.target.value) });
  const hint = (name) => <Hint form={form} name={name} />;

  const errors = formErrors(value);
  const price = toPrice(value.price);
  // 「1万2000」のような書き方も読む。どの数で残るのかを、保存の前に見せる。
  const read = price !== null && String(value.price).trim() !== String(price);
  const priceHint = price > 1000000 ? `${yen(price)}で合っていますか？` : read ? `${yen(price)}として保存します` : undefined;
  const auto = autoName(value);
  return (
    <div className="space-y-4">
      <Guess form={form} />
      <div>
        <Field label="名前" hint={!String(value.name ?? '').trim() && (auto === NO_NAME ? '空のままでも登録できます。' : `空のままなら「${auto}」になります。`)}>
          <input {...text('name')} className={inputClass} placeholder={auto === NO_NAME ? '例: 白いTシャツ' : auto} enterKeyHint="done" />
        </Field>
        {hint('name')}
      </div>
      <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-3">
        <div><Choice label="カテゴリ" value={value.category || ''} options={categories} onChange={set('category')} placeholder="例: トップス" />{hint('category')}</div>
        <div><Choice label="色" value={value.color || ''} options={colors} onChange={set('color')} placeholder="例: ホワイト" />{hint('color')}</div>
      </div>
      <div><span className="block text-xs font-bold text-gray-700 ml-1 mb-1" aria-hidden="true">季節</span><SeasonToggle value={value.seasons || []} onChange={(v) => set('seasons')(SEASONS.filter((s) => v.includes(s)))} />{hint('seasons')}</div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-3 gap-y-4">
        <div><Field label="値段（円）" hint={priceHint} error={errors.price}><input inputMode="numeric" {...text('price')} data-field="price" aria-invalid={Boolean(errors.price)} className={inputClass} placeholder="例: 3990" /></Field>{hint('price')}</div>
        <YearField value={String(value.purchaseYear ?? '')} at={value.createdAt || undefined} onChange={set('purchaseYear')} hint={yearHint} error={errors.purchaseYear} />
      </div>
      {old && (
        <Field label="登録する前に着た回数（だいたい）" hint="「1回あたり」（値段を、着た回数で割った金額）の計算に使います。">
          <Select value={before} onChange={(e) => set('wornBefore')(Number(e.target.value))}>
            {[...new Set([...BEFORE, before])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? `約${n}回` : '数えない'}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-1 min-[340px]:grid-cols-[2fr_1fr] gap-3">
        <div><Field label="ブランド"><input {...text('brand')} list="brand-list" className={inputClass} placeholder="例: UNIQLO" /></Field>{hint('brand')}</div>
        <Field label="サイズ"><input {...text('size')} list="size-list" className={inputClass} placeholder="例: M" /></Field>
      </div>
      <datalist id="brand-list">{brands.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="size-list">{sizes.map((b) => <option key={b} value={b} />)}</datalist>
      <div><Field label="素材"><textarea {...text('material')} rows={2} className={cx(inputClass, 'resize-y')} placeholder="例: 綿100%" /></Field>{hint('material')}</div>
      <Field label="メモ"><textarea {...text('memo')} rows={2} className={cx(inputClass, 'resize-y')} placeholder="例: 首まわりがきつめ" /></Field>
      <details className="rounded-xl border border-gray-200 bg-gray-50">
        <summary className="min-h-[48px] px-4 flex items-center text-sm font-bold text-gray-700 cursor-pointer">合わせ方・お手入れのひとこと{'coordinate' in form.hints || 'advice' in form.hints ? '（AIの案があります）' : value.coordinate || value.advice ? '（入力ずみ）' : ''}</summary>
        <div className="px-4 pb-4 space-y-4">
          <div><Field label="合わせ方"><textarea {...text('coordinate')} rows={3} className={cx(inputClass, 'bg-white resize-y')} placeholder="例: デニムと合わせやすい" /></Field>{hint('coordinate')}</div>
          <div><Field label="お手入れ"><textarea {...text('advice')} rows={3} className={cx(inputClass, 'bg-white resize-y')} placeholder="例: ネットに入れて洗う" /></Field>{hint('advice')}</div>
        </div>
      </details>
    </div>
  );
}
