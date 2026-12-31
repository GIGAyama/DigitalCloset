import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useBackToClose } from '../nav.jsx';
import { IconButton } from './index.jsx';

/** 写真を、切り取らずに画面いっぱいで見る。Esc・外側・端末の「戻る」で閉じる。 */
export function PhotoViewer({ src, alt, onClose }) {
  const [big, setBig] = useState(false);
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const open = Boolean(src);
  useBackToClose(open, onClose);
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    setBig(false);
    box.current?.querySelector('button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab') return;
      // 中のボタンの間だけを回る。うしろの画面へ出ると、見えないものを操作してしまう。
      const list = [...box.current.querySelectorAll('button')];
      e.preventDefault();
      list[(list.indexOf(document.activeElement) + (e.shiftKey ? list.length - 1 : 1)) % list.length]?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;
  const tone = 'bg-black/70 text-white hover:bg-black';
  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label={`${alt}の写真`} className="fixed inset-0 z-[60] bg-black animate-in fade-in">
      <div className="absolute inset-0 overflow-auto overscroll-contain" onClick={onClose}>
        {/* min-w-full min-h-full で、小さいときは真ん中、大きくしたときは端までスクロールできる */}
        <div className="min-w-full min-h-full flex items-center justify-center" style={big ? { width: '220%' } : { height: '100%' }}>
          <img src={src} alt={alt} width={800} height={800} onClick={(e) => { e.stopPropagation(); setBig(!big); }} className={big ? 'w-full h-auto cursor-zoom-out' : 'max-w-full max-h-full w-auto h-auto object-contain cursor-zoom-in'} />
        </div>
      </div>
      <div className="absolute right-3 flex gap-2" style={{ top: 'calc(12px + var(--safe-t))' }}>
        <IconButton label={big ? '小さくする' : '大きくする'} icon={big ? ZoomOut : ZoomIn} onClick={() => setBig(!big)} className={tone} />
        <IconButton label="閉じる" icon={X} onClick={onClose} className={tone} />
      </div>
    </div>,
    document.body,
  );
}
