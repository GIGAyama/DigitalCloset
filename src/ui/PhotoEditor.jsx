import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { loadImage } from '../lib/image.js';
import { explainAi } from './ai.jsx';
import { Button, Dialog, IconButton, Spinner } from './index.jsx';

const SIZE = 800;
const MOST = 6;      // わくいっぱいのときの、何倍まで大きくできるか
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 回したあとの幅と高さ、わくに全部入る倍率（fit）、わくがうまる倍率（fill）。わくの一辺を 1 とする。 */
const shape = (img, turn) => {
  const [w, h] = turn % 2 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
  return { w, h, fit: 1 / Math.max(w, h), fill: 1 / Math.min(w, h) };
};
/** 写真の外がわくの中へ入りすぎないように、位置と大きさを直す。x と y は、わくの真ん中に来る場所（0〜1）。 */
const settle = (img, v) => {
  const { w, h, fit, fill } = shape(img, v.turn);
  const k = clamp(v.k, fit, fill * MOST);
  const side = (at, len) => { const half = 0.5 / (len * k); return half >= 0.5 ? 0.5 : clamp(at, half, 1 - half); };
  return { ...v, k, x: side(v.x, w), y: side(v.y, h) };
};

/**
 * 写真を、一覧に出る形（正方形）に切り抜く。わくは動かず、中の写真を動かす・大きくする・回す。
 * できあがりがそのまま一覧に出るので、「一覧で上が切れていた」が起きない。
 *   src … File か data URL / onDone(data URL) / onClose
 */
export function PhotoEditor({ src, onDone, onClose }) {
  const [img, setImg] = useState(null);
  const [view, setView] = useState(null);   // { x, y, k, turn }
  const [error, setError] = useState('');
  const frame = useRef(null);
  const fingers = useRef(new Map());

  useEffect(() => {
    let live = true;
    const touching = fingers.current;
    setImg(null); setError('');
    if (!src) return undefined;
    // 画面にも出すので、開いている間は、写真の宛名（blob:）を残しておく。
    const url = src instanceof Blob ? URL.createObjectURL(src) : src;
    loadImage(url).then((i) => { if (!live) return; setImg(i); setView({ x: 0.5, y: 0.5, k: shape(i, 0).fill, turn: 0 }); }, (e) => live && setError(explainAi(e)));
    return () => { live = false; touching.clear(); if (src instanceof Blob) URL.revokeObjectURL(url); };
  }, [src]);

  // 写真を開き終わるまで、わくはまだ無い。出たところで、矢印ですぐ動かせるようにする。
  useEffect(() => { if (img) frame.current?.focus({ preventScroll: true }); }, [img]);

  const move = useCallback((fn) => setView((v) => settle(img, { ...v, ...fn(v) })), [img]);
  const zoom = useCallback((by) => move((v) => ({ k: v.k * by })), [move]);

  // 車輪で大きさを変える。画面が動かないように止めるには、React の onWheel では間に合わない。
  useEffect(() => {
    const el = frame.current;
    if (!el || !img) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [img, zoom]);

  const spread = () => { const [a, b] = [...fingers.current.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const onDown = (e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const onMove = (e) => {
    const last = fingers.current.get(e.pointerId);
    if (!last) return;
    const before = spread();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const n = fingers.current.size;
    const size = frame.current.clientWidth;
    const { w, h } = shape(img, view.turn);
    move((v) => ({ x: v.x - (e.clientX - last.x) / n / size / (w * v.k), y: v.y - (e.clientY - last.y) / n / size / (h * v.k), k: n > 1 && before ? v.k * spread() / before : v.k }));
  };
  const onUp = (e) => fingers.current.delete(e.pointerId);
  const onKey = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const { w, h } = shape(img, view.turn);
    move((v) => ({ x: v.x + step[0] * 0.04 / (w * v.k), y: v.y + step[1] * 0.04 / (h * v.k) }));
  };

  const finish = () => {
    const { w, h } = shape(img, view.turn);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE; canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(SIZE * (0.5 + (0.5 - view.x) * w * view.k), SIZE * (0.5 + (0.5 - view.y) * h * view.k));
    ctx.rotate(view.turn * Math.PI / 2);
    ctx.scale(SIZE * view.k, SIZE * view.k);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    onDone(canvas.toDataURL('image/jpeg', 0.8));
  };

  const s = img && view && shape(img, view.turn);
  const level = s ? Math.log(view.k / s.fit) / Math.log(s.fill * MOST / s.fit) : 0;
  return (
    <Dialog open={Boolean(src)} onClose={onClose} sheet title="写真を切り抜く" footer={(
      <div className="flex flex-wrap gap-3 max-[279px]:gap-2">
        <Button className="flex-1" onClick={onClose}>キャンセル</Button>
        <Button kind="main" className="flex-1" disabled={!s} data-save onClick={finish}>この形にする</Button>
      </div>
    )}>
      {error && <p role="alert" className="text-sm text-red-700 py-10 text-center">{error}</p>}
      {!s && !error && <Spinner label="写真を開いています" />}
      {s && (
        <div className="flex flex-col short:flex-row items-center short:items-start justify-center gap-3 short:gap-5">
          <div ref={frame} data-first tabIndex={0} role="group" aria-label="写真の位置。矢印キーで動かせます" onKeyDown={onKey}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            className="relative shrink-0 w-full max-w-[min(26rem,45dvh)] aspect-square overflow-hidden rounded-2xl bg-white border border-gray-300 cursor-move touch-none select-none">
            <img src={img.src} alt="" width={800} height={800} draggable={false} className="absolute max-w-none pointer-events-none"
              style={{ width: `${img.naturalWidth * view.k * 100}%`, height: `${img.naturalHeight * view.k * 100}%`, left: `${(0.5 + (0.5 - view.x) * s.w * view.k) * 100}%`, top: `${(0.5 + (0.5 - view.y) * s.h * view.k) * 100}%`, transform: `translate(-50%, -50%) rotate(${view.turn * 90}deg)` }} />
          </div>
          <div className="w-full max-w-[26rem] space-y-3">
            <div className="flex items-center gap-1">
              <IconButton label="小さくする" icon={ZoomOut} onClick={() => zoom(1 / 1.2)} />
              <input type="range" min={0} max={1} step={0.01} value={level} aria-label="写真の大きさ" className="flex-1 min-w-0 h-11 accent-blue-700"
                onChange={(e) => move(() => ({ k: s.fit * (s.fill * MOST / s.fit) ** Number(e.target.value) }))} />
              <IconButton label="大きくする" icon={ZoomIn} onClick={() => zoom(1.2)} />
            </div>
            <Button full icon={RotateCw} onClick={() => setView((v) => settle(img, { x: 1 - v.y, y: v.x, turn: (v.turn + 1) % 4, k: v.k }))}>右へ90度回す</Button>
            <p className="text-xs text-gray-600 text-center leading-relaxed">写真をずらして、わくの中に服を入れてください。この形で一覧に出ます。</p>
          </div>
        </div>
      )}
    </Dialog>
  );
}
