import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { typing } from './shortcuts.js';

const Toast = createContext(() => {});
/** showToast(文, 'success' | 'error' | 'info', { action: { label, run } })。返り値は、その知らせを消す関数。 */
export const useToast = () => useContext(Toast);
const Say = createContext(() => {});
/** 画面には出さず、読み上げのソフトにだけ伝える。say('3着を選んでいます')。件数や選んだ数が変わったときに使う。 */
export const useAnnounce = () => useContext(Say);

// 面の色は「白抜きの文字が 4.5:1 に届く濃さ」で選んである（bg-red-500 は 3.76 しかない）。
const LOOK = {
  error: ['bg-red-700', AlertCircle],
  success: ['bg-emerald-700', CheckCircle2],
  info: ['bg-gray-800', Info],
};
const UNDO = '元に戻す';
const PRESS_MS = 8000;   // 押すものがある知らせを、出しておく長さ
const ROOM = 7;          // 帯が出ている間に足す余白（rem）。index.css の [data-room] と同じ数

/**
 * いちばん下まで送った所で帯が出ると、下のボタンが隠れ、それ以上は送れないので、消えるまで押せない。
 * 帯が出たら、中身の下に余白を足して、帯より上まで送れるようにする。
 * ⚠️ 帯が消えても、余白の所まで送ってある間は外さない。外すと中身がずれて、押そうとしたものと、ちがうものを押してしまう。
 */
const useRoom = (shown) => useEffect(() => {
  const root = document.documentElement;
  const main = document.querySelector('main');
  if (shown) root.dataset.room = '';
  if (shown || !main) return undefined;
  const tidy = () => {
    if (!('room' in root.dataset)) return;
    const left = main.scrollHeight - main.clientHeight - main.scrollTop;
    if (main.scrollTop <= 0 || left >= ROOM * parseFloat(getComputedStyle(root).fontSize)) delete root.dataset.room;
  };
  tidy();
  main.addEventListener('scroll', tidy, { passive: true });
  return () => main.removeEventListener('scroll', tidy);
}, [shown]);

function Band({ toast, onClose, onHold, onRelease }) {
  const [color, Icon] = LOOK[toast.type] || LOOK.info;
  const box = useRef(null);
  const from = useRef(null);
  // 押すと、フォーカスが知らせごと消える。行き先を失わないように、窓が開いていれば窓へ、キーボードなら来た所へ、ほかは中身（main）へ移す。
  // 指で押したときに来た所へ返すと、それが入力欄だったとき、キーボードが開いてしまう。
  const leave = () => {
    const at = document.activeElement;
    if (box.current?.contains(at)) {
      const top = [...document.querySelectorAll('[aria-modal="true"]')].pop()?.querySelector('button');
      const back = at.matches(':focus-visible') && from.current?.isConnected && from.current;
      (top || back || document.querySelector('main'))?.focus({ preventScroll: true });
    }
    onClose();
  };
  return (
    <div ref={box}
      onPointerEnter={onHold} onPointerLeave={onRelease} onBlur={onRelease}
      onFocus={(e) => { if (!box.current.contains(e.relatedTarget)) from.current = e.relatedTarget; onHold(); }}
      className={`pointer-events-auto w-full max-w-sm mx-auto flex items-center gap-2.5 pl-4 pr-1.5 py-1.5 rounded-2xl shadow-xl text-sm font-medium text-white fc-outline animate-in slide-in-from-bottom-4 ${color}`}
    >
      <Icon size={20} className="shrink-0 max-[279px]:hidden" aria-hidden="true" />
      {/* 文字を大きくしている人の画面では、押すものを次の行へ送る。横に並べたままだと、文が 1 文字ずつ折れる。 */}
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5">
        <p className="flex-[1_1_7rem] min-w-0 break-words leading-relaxed py-2">{toast.message}</p>
        {toast.action && (
          <button type="button" onClick={() => { leave(); toast.action.run(); }} {...(toast.action.label === UNDO && { title: 'Ctrl+Z', 'aria-keyshortcuts': 'Control+Z Meta+Z' })} className="ml-auto shrink-0 min-h-[44px] px-3 rounded-xl bg-black/20 hover:bg-black/30 font-bold">
            {toast.action.label}
          </button>
        )}
      </div>
      <button type="button" onClick={leave} aria-label="知らせを閉じる" className="shrink-0 w-11 h-11 flex items-center justify-center rounded-xl hover:bg-black/20"><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

/**
 * 通知の帯。
 *
 * ⚠️ 外側の箱を画面の幅いっぱいに置いて、その中で真ん中へ寄せる。
 *    left-1/2 と -translate-x-1/2 で寄せると、出てくる動き（slide-in-*）の transform に
 *    上書きされ、右半分へずれたまま画面の外へ切れる。実際に切れていた。
 * ⚠️ 読み上げのための箱（role）は、知らせが無いときも置いておく。
 *    箱ごと後から足すと、読み上げないソフトがある。
 */
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [said, say] = useState('');
  const timer = useRef(0);
  const close = useCallback(() => { clearTimeout(timer.current); setToast(null); }, []);
  const hold = () => clearTimeout(timer.current);
  const release = (ms = 3000) => { clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), ms); };

  const show = useCallback((message, type = 'info', { action } = {}) => {
    const key = Math.random();
    setToast({ key, message, type, action });
    // 長い文と、押すものがある知らせは、読んで押せるだけ長く出す。
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), Math.max(action ? PRESS_MS : 4000, 2000 + message.length * 110));
    return () => setToast((t) => (t?.key === key ? null : t));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useRoom(Boolean(toast));

  // 知らせは画面の並びの終わりにあるので、キーボードでは、消えるまでに着けない。Ctrl+Z でも戻せるようにして、Tab で探している間は消さない。
  const now = useRef(null);
  now.current = toast?.action;
  useEffect(() => {
    const onKey = (e) => {
      const action = now.current;
      if (!action || !e.key) return;
      if (e.key === 'Tab') release(PRESS_MS);
      if (action.label !== UNDO || e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      close();
      action.run();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);

  const band = toast && <Band key={toast.key} toast={toast} onClose={close} onHold={hold} onRelease={() => release()} />;
  return (
    <Toast.Provider value={show}>
      <Say.Provider value={say}>{children}</Say.Provider>
      <p aria-live="polite" className="sr-only">{said}</p>
      <div className="toast-area fixed inset-x-0 z-[70] px-4 pointer-events-none">
        <div role="status">{toast?.type !== 'error' && band}</div>
        <div role="alert">{toast?.type === 'error' && band}</div>
      </div>
    </Toast.Provider>
  );
}
