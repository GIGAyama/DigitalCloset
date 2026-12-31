import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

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

function Band({ toast, onClose, onHold, onRelease }) {
  const [color, Icon] = LOOK[toast.type] || LOOK.info;
  const box = useRef(null);
  // キーボードで押すと、フォーカスが知らせごと消える。行き先を失わないように、中身（main）へ移す。
  const leave = () => { if (box.current?.contains(document.activeElement)) document.querySelector('main')?.focus({ preventScroll: true }); onClose(); };
  return (
    <div ref={box}
      onPointerEnter={onHold} onPointerLeave={onRelease} onFocus={onHold} onBlur={onRelease}
      className={`pointer-events-auto w-full max-w-sm mx-auto flex items-center gap-2.5 pl-4 pr-1.5 py-1.5 rounded-2xl shadow-xl text-sm font-medium text-white fc-outline animate-in slide-in-from-bottom-4 ${color}`}
    >
      <Icon size={20} className="shrink-0 max-[279px]:hidden" aria-hidden="true" />
      {/* 文字を大きくしている人の画面では、押すものを次の行へ送る。横に並べたままだと、文が 1 文字ずつ折れる。 */}
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5">
        <p className="flex-[1_1_7rem] min-w-0 break-words leading-relaxed py-2">{toast.message}</p>
        {toast.action && (
          <button type="button" onClick={() => { leave(); toast.action.run(); }} className="ml-auto shrink-0 min-h-[44px] px-3 rounded-xl bg-black/20 hover:bg-black/30 font-bold">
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
    timer.current = setTimeout(() => setToast(null), Math.max(action ? 8000 : 4000, 2000 + message.length * 110));
    return () => setToast((t) => (t?.key === key ? null : t));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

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
