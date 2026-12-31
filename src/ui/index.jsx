/**
 * どの画面でも使う部品。見た目と押しやすさを、ここでそろえる。
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ImageOff, Loader2, Star, X } from 'lucide-react';
import { clusters, ending, pieces } from '../lib/shelf.js';
import { useBackToClose, useNav } from '../nav.jsx';
import { forget } from './inbox.js';

export const cx = (...list) => list.filter(Boolean).join(' ');

// --- ボタン -----------------------------------------------------------------
const KINDS = {
  main: 'bg-gray-900 text-white hover:bg-gray-800 shadow-sm',
  blue: 'bg-blue-700 text-white hover:bg-blue-800 shadow-sm',
  tint: 'bg-blue-50 text-blue-700 hover:bg-blue-100',
  soft: 'bg-gray-100 text-gray-700 hover:bg-gray-200',
  line: 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 shadow-sm',
  danger: 'bg-red-700 text-white hover:bg-red-800 shadow-sm',
  dangerTint: 'bg-red-50 text-red-700 hover:bg-red-100',
};
// とても狭い画面（スマホを 200% に拡大したとき）では、左右の余白をつめる。そのままだと、2 つ並べたボタンが右へはみ出す。
const SIZES = {
  lg: 'min-h-[56px] px-5 max-[279px]:px-3 py-3 text-base rounded-2xl gap-2',
  md: 'min-h-[48px] px-4 max-[279px]:px-2 py-2.5 text-sm rounded-xl gap-1.5',
  sm: 'min-h-[36px] px-3 max-[279px]:px-2 py-1.5 text-xs rounded-lg gap-1 tap-44',
};
// busy（待っているあいだ）は、disabled にしないで、押しても何もしないだけにする。
// disabled にするとフォーカスが外れて、キーボードの人は、画面の先頭からやり直しになる。
const wait = (e) => e.preventDefault();
/** kind: main 主な操作 / blue 目立たせる / tint・soft・line ひかえめ / danger 取り返しのつかない操作 */
export function Button({ kind = 'soft', size = 'md', icon: Icon, busy = false, full = false, className, children, onClick, ...rest }) {
  const px = size === 'lg' ? 20 : size === 'md' ? 18 : 14;
  return (
    <button type="button" {...rest} aria-disabled={busy || undefined} onClick={busy ? wait : onClick}
      className={cx('inline-flex items-center justify-center font-bold transition active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 aria-disabled:opacity-50 aria-disabled:active:scale-100', KINDS[kind], SIZES[size], full && 'w-full', className)}>
      {busy ? <Loader2 size={px} className="animate-spin shrink-0" aria-hidden="true" /> : Icon && <Icon size={px} className="shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

/** 絵だけのボタン。label（読み上げと、マウスを乗せたときに出る名前）は必ず書く。 */
export function IconButton({ label, icon: Icon, size = 20, className, ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={cx('shrink-0 w-[44px] h-[44px] inline-flex items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40', className || 'text-gray-600 hover:bg-gray-100 hover:text-gray-900')}>
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

// --- 囲みと見出し -------------------------------------------------------------
/**
 * 画面 1 つぶんの中身。広い画面でも行が長くなりすぎないよう、幅を決めて真ん中に置く。
 * bar … 下にいつも見えている帯（保存など）。width … 'max-w-5xl' のような幅
 */
export function Page({ bar, width = 'max-w-3xl', className, children }) {
  return (
    <div className="min-h-full flex flex-col">
      <div className={cx('page-body flex-1 w-full mx-auto p-4 sm:p-6 animate-in fade-in', width, className)}>{children}</div>
      {bar && <div className="action-bar sticky bottom-0 z-20 bg-white border-t border-gray-200"><div className={cx('w-full mx-auto px-4 sm:px-6', width)}>{bar}</div></div>}
    </div>
  );
}

export const Card = ({ className, children, as: Tag = 'section', ...rest }) => <Tag {...rest} className={cx('bg-white p-5 max-[359px]:p-4 rounded-3xl border border-gray-100 shadow-sm', className)}>{children}</Tag>;

export const Heading = ({ icon: Icon, children, action, className }) => (
  <div className={cx('flex items-center justify-between gap-2 mb-3', className)}>
    <h2 className="font-bold text-gray-900 flex items-center gap-2 min-w-0">{Icon && <Icon size={18} className="shrink-0 text-blue-700" aria-hidden="true" />}<span>{children}</span></h2>
    {action}
  </div>
);

export const Spinner = ({ label = '読みこみ中' }) => (
  <div role="status" className="flex flex-col items-center justify-center gap-3 py-20 text-gray-600">
    <Loader2 className="animate-spin text-gray-500" size={32} aria-hidden="true" /><span className="text-sm">{label}</span>
  </div>
);

/** 何も無いときの案内。次に何をすればよいかを、children のボタンで必ず示す。 */
export const Empty = ({ icon: Icon, title, text, children }) => (
  <div className="text-center py-14 px-4">
    {Icon && <div className="bg-gray-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-500"><Icon size={36} strokeWidth={1.5} aria-hidden="true" /></div>}
    <p className="text-gray-800 font-bold">{title}</p>
    {text && <p className="text-sm text-gray-600 mt-2 leading-relaxed">{text}</p>}
    {children && <div className="mt-6 flex flex-col items-center gap-2.5">{children}</div>}
  </div>
);

// --- 入力 -------------------------------------------------------------------
// 文字は 16px。それより小さいと、iPhone が入力のたびに画面を勝手に拡大する。
export const inputClass = 'w-full min-h-[48px] px-3.5 py-2.5 bg-gray-50 rounded-xl border border-gray-300 text-base text-gray-900 focus:bg-white';

/** 名前つきの入力欄。label で包むので、名前を押しても入力できる。error は、直してほしいことを欄の下に赤で出す。 */
export const Field = ({ label, hint, error, children, className }) => (
  <label className={cx('block', className)}>
    <span className="block text-xs font-bold text-gray-700 ml-1 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-xs text-gray-600 mt-1 ml-1 leading-relaxed">{hint}</span>}
    {error && <span role="alert" className="block text-xs font-bold text-red-700 mt-1 ml-1 leading-relaxed">{error}</span>}
  </label>
);

export const Select = ({ children, className, ...rest }) => (
  <span className="relative block">
    <select {...rest} className={cx(inputClass, 'appearance-none pr-10 truncate', className)}>{children}</select>
    <ChevronDown size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 pointer-events-none" aria-hidden="true" />
  </span>
);

/** 横に並んだ、1 つだけ選ぶボタン。多いときは横にスクロールする。 */
export function Chips({ label, options, value, onChange, wrap = false, className }) {
  return (
    <div role="group" aria-label={label} className={cx('flex gap-2', // 余白は、切り取られる箱の中に、フォーカスの枠が入る場所をあけるため。
      wrap ? 'flex-wrap' : 'overflow-x-auto scrollbar-hide p-1.5 -m-1.5', className)}>
      {options.map((o) => {
        const [v, text] = Array.isArray(o) ? o : [o, o];
        return (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
            className={cx('tap-44 shrink-0 whitespace-nowrap px-4 py-2 rounded-full text-xs font-bold transition active:scale-95 border', v === value ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50')}>
            <span>{text}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 春・夏・秋・冬。いくつでも選べる。 */
export function SeasonToggle({ value = [], onChange }) {
  return (
    <div role="group" aria-label="季節" className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-2">
      {['春', '夏', '秋', '冬'].map((s) => {
        const on = value.includes(s);
        return (
          <button key={s} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])}
            className={cx('min-h-[44px] inline-flex items-center justify-center gap-0.5 rounded-xl text-sm font-bold transition active:scale-95 border', on ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50')}>
            {on && <Check size={14} strokeWidth={3} aria-hidden="true" />}{s}
          </button>
        );
      })}
    </div>
  );
}

/** ★ 1〜5。同じ★をもう一度押すと消える。onChange が無ければ、見るだけ。 */
export function Stars({ value, onChange, label = '評価' }) {
  const star = (n) => <Star size={22} aria-hidden="true" className={value >= n ? 'fill-amber-400 text-amber-700' : 'text-gray-500'} />;
  if (!onChange) return <span role="img" aria-label={`${label} ★${value}`} className="inline-flex">{[1, 2, 3, 4, 5].map((n) => <React.Fragment key={n}>{star(n)}</React.Fragment>)}</span>;
  return (
    <div role="group" aria-label={`${label}（いまは${value ? `★${value}` : 'なし'}）`} className="flex -ml-2.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-label={`★${n}`} aria-pressed={value === n} onClick={() => onChange(value === n ? 0 : n)} className="w-[44px] h-[44px] flex items-center justify-center rounded-lg transition active:scale-110 hover:bg-gray-100">{star(n)}</button>
      ))}
    </div>
  );
}

// --- 写真 -------------------------------------------------------------------
/**
 * 服の写真。読みこむ前から場所を取っておき、開けないときは印を出す。
 * alt は、そばに名前が書いてあるときは空にする。
 */
export function Photo({ src, alt = '', className, fit = 'cover', width = 400, height = 400 }) {
  // どの写真の結果かも覚えておく。写真を差しかえたとき、前の写真の「読めた」を引きつがないように。
  const [seen, setSeen] = useState({ src: null, ok: false });
  const state = seen.src !== src ? '' : seen.ok ? 'ok' : 'bad';
  return (
    <div className={cx('relative overflow-hidden bg-gray-100', className)}>
      {state === 'bad' || !src
        ? <div role={alt ? 'img' : undefined} aria-label={alt || undefined} className="absolute inset-0 flex items-center justify-center text-gray-500"><ImageOff size={24} aria-hidden="true" /></div>
        // width / height は「読みこむ前に場所を取っておく」ための比。実寸は CSS で決まる。
        : <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" onLoad={() => setSeen({ src, ok: true })} onError={() => setSeen({ src, ok: false })}
          className={cx('w-full h-full transition-opacity duration-150', fit === 'cover' ? 'object-cover' : 'object-contain', state === 'ok' ? 'opacity-100' : 'opacity-0')} />}
    </div>
  );
}

/**
 * 分けた名前（parts）を、切れ目でだけ折り返すようにして並べる。
 * 1 行に入らない長い言葉も、終わりのひとまとまりは離さない（「カーディガ／ン」ではなく「カーディ／ガン」）。
 * もっと長く続く所は、どこで切れてもよいことにする（words-long）。
 */
export const cutAt = (parts) => parts.map((p, n) => {
  const [head, tail] = ending(p);
  const long = head.length > 8 && clusters(head).map((s, k) => (k % 2 ? <span key={k} className="whitespace-nowrap">{s}</span> : s));
  return <React.Fragment key={n}>{n > 0 && <wbr />}{long ? <span className="words-long">{long}</span> : head}{tail && <span className="whitespace-nowrap">{tail}</span>}</React.Fragment>;
});
/**
 * 写真の下などの、せまい所に出す服の名前。「デニムパン／ツ」とならないよう、言葉の切れ目で折り返す。
 * ⚠️ 押すものの中で使う。字を細かく分けるので、見出しや文に使うと、スマホの読み上げが途中でとぎれることがある（見出しは NameTitle、文は NameText）。
 */
export const Name = ({ text, className }) => <span className={cx('words', className)}>{cutAt(pieces(text))}</span>;

/** 見出しにする名前。細かく分けた字がひと続きに読まれるよう、見出しそのものにも名前を付けておく。 */
export const NameTitle = ({ as: Tag = 'h3', text, ...rest }) => <Tag aria-label={text} {...rest}><Name text={text} /></Tag>;

/** 文に置く名前。文には名前を付けられないので、細かく分けた字は目で見る分だけにして、読み上げには、ひと続きの字をわたす。 */
export const NameText = ({ text }) => <><span className="sr-only">{text}</span><span aria-hidden="true"><Name text={text} /></span></>;

/** 選べる服の 1 マス。selected なら印を付ける。色だけに頼らず、印の形でも分かるようにする。 */
export function ItemTile({ item, selected = false, note, disabled, onClick, className, tabIndex }) {
  return (
    // disabled にしない。矢印のキーで通れなくなり、「記録ずみ」なのも読み上げで分からない。
    <button type="button" aria-pressed={selected} aria-disabled={disabled || undefined} tabIndex={tabIndex} onClick={disabled ? undefined : onClick} className={cx('relative self-start text-left rounded-2xl transition active:scale-95 aria-disabled:active:scale-100', className)}>
      <span className={cx('block relative rounded-2xl overflow-hidden border-2', selected ? 'border-blue-700 ring-2 ring-blue-200' : 'border-transparent')}>
        <Photo src={item.imageUrl} className={cx('aspect-square w-full', disabled && 'opacity-50')} />
        {selected && <span className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-blue-700 text-white flex items-center justify-center shadow"><Check size={18} strokeWidth={3} aria-hidden="true" /></span>}
        {note && <span className="absolute inset-x-0 bottom-0 bg-gray-900 text-white text-xs font-bold text-center py-0.5">{note}</span>}
      </span>
      <Name text={item.name} className="text-xs text-gray-700 mt-1 px-0.5 leading-snug line-clamp-2" />
    </button>
  );
}

// --- 窓 ---------------------------------------------------------------------
const FOCUSABLE = 'button:not([disabled]), [href], input:not([type="file"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 画面の上に重ねる窓。Esc・外側・端末の「戻る」で閉じる。
 *   sheet  … 中身の多い窓。スマホでは下から出て画面いっぱいに広がり、中だけがスクロールする
 *   footer … sheet の下に、いつも見えているボタンの帯
 *   first  … はじめにフォーカスを置くもの（CSS の選び方）。省くと [data-first] か、最初に押せるもの
 *
 * ⚠️ body の直下に出す。画面の中に置くと、動き（slide-in-*）の付いた親が基準になり、
 *    下までスクロールしたときに、窓が見えない所に出る。うしろのボタンが押せてしまう。
 * history={false} は、端末の「戻る」をきっかけに出す窓のときだけ使う。
 */
export function Dialog({ open, onClose, title, children, sheet = false, footer, history = true, first, describedBy }) {
  const panel = useRef(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  const outside = useRef(false);
  useBackToClose(open, onClose, !history);

  // フォーカスを閉じこめる。Esc も Tab も効かないと、キーボードだけの人が出られなくなる。
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    (panel.current?.querySelector(first || '[data-first]') || panel.current?.querySelector(FOCUSABLE))?.focus();
    const onKey = (e) => {
      // 窓が重なっているときは、いちばん上の窓だけが受けとる。
      const all = document.querySelectorAll('[aria-modal="true"]');
      // Mac の Safari は、変換をやめる Esc を、isComposing ではなく keyCode 229 で届ける。
      if (all[all.length - 1] !== panel.current || e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current?.(); return; }
      // 画面の「保存する」と同じように、窓の「記録する」なども、一覧の終わりまで行かずに押せるようにする。
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); panel.current.querySelector('[data-save]')?.click(); return; }
      if (e.key !== 'Tab') return;
      const inside = [...panel.current.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length);
      if (!inside.length) return;
      // 窓の中でしたことの「元に戻す」は、窓の外（知らせの帯）に出る。窓の終わりの次に、そこへも行けるようにする。
      const list = [...inside, ...document.querySelectorAll('.toast-area button')];
      const at = list.indexOf(document.activeElement);
      const to = at < 0 ? 0 : at + (e.shiftKey ? -1 : 1);
      // 窓の中どうしの行き来は、ブラウザにまかせる。日付の欄のように、1 つの中で何度も止まるものがある。
      if (at >= 0 && at < inside.length && to >= 0 && to < inside.length) return;
      e.preventDefault();
      list[(to + list.length) % list.length].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [open, first]);

  if (!open) return null;
  const box = { ref: panel, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'aria-describedby': describedBy };
  return createPortal(
    // 押しはじめも離したのも外側のときだけ閉じる。中の文字を選ぼうとして外へ出たときに、閉じないように。
    <div className={cx('fixed inset-0 z-[60] flex justify-center bg-black/50 animate-in fade-in', sheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4')}
      onPointerDown={(e) => { outside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (outside.current && e.target === e.currentTarget) close.current?.(); }}>
      {sheet ? (
        <div {...box} className="bg-white w-full max-w-3xl h-[calc(100%-2rem-var(--safe-t))] sm:h-auto sm:max-h-full rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom-4 fc-outline">
          <div className="shrink-0 flex items-center gap-2 pl-5 pr-2 py-1.5 border-b border-gray-200">
            <h2 id={titleId} className="flex-1 min-w-0 font-bold text-gray-900">{title}</h2>
            <IconButton label="閉じる" icon={X} onClick={() => close.current?.()} />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
          {footer && <div className="action-bar shrink-0 px-4 sm:px-5 border-t border-gray-200">{footer}</div>}
        </div>
      ) : (
        <div {...box} className={cx('bg-white rounded-3xl w-full max-h-full overflow-y-auto overscroll-contain p-6 shadow-2xl animate-in zoom-in-95 fc-outline max-w-sm')}>
          <h2 id={titleId} className="text-lg font-bold text-gray-900 mb-2">{title}</h2>
          {children}
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * 「〜しますか」と聞く窓。はじめのフォーカスは、安全な「やめる」側に置く。
 * children … 文とボタンの間に出すもの。消すときは、どれを消すのか分かるように写真と名前を入れる。
 */
export function Confirm({ open, title, message, children, confirmText = 'OK', cancelText = 'キャンセル', onConfirm, onCancel, danger = false, history = true }) {
  const id = useId();
  return (
    <Dialog open={open} onClose={onCancel} title={title} history={history} describedBy={id}>
      <div id={id} className="mb-6 space-y-3">
        {message && <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{message}</p>}
        {children}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button data-first onClick={onCancel} className="flex-[1_1_8rem]">{cancelText}</Button>
        <Button kind={danger ? 'danger' : 'blue'} onClick={onConfirm} className="flex-[1_1_8rem]">{confirmText}</Button>
      </div>
    </Dialog>
  );
}

/**
 * 入力の途中で画面を離れようとしたときに、1 度だけ聞く。画面のどこかに置いておく。
 * when … まだ保存していない入力があるか
 */
export function LeaveGuard({ when, title = '入力をやめて戻りますか？', message = '入力した内容は、まだ保存されていません。', cancelText = '入力を続ける' }) {
  const { addLayer, back } = useNav();
  const [leave, setLeave] = useState(null);   // 「やめる」を選んだときにすること
  const [round, setRound] = useState(0);
  useEffect(() => (when ? addLayer({ close: () => setLeave(() => () => back({ force: true })), ask: (go) => setLeave(() => go) }) : undefined), [when, round, addLayer, back]);
  // タブを閉じる・読みこみ直すときは、ブラウザに聞いてもらう。
  useEffect(() => {
    if (!when) return undefined;
    const stop = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [when]);
  return (
    <Confirm open={Boolean(leave)} history={false} danger title={title} message={message} confirmText="やめて戻る" cancelText={cancelText}
      onConfirm={() => { const go = leave; setLeave(null); go(); }}
      onCancel={() => { forget(); setLeave(null); setRound((n) => n + 1); }} />
  );
}
