import { useEffect, useRef, useState } from 'react';
import { deliver } from './inbox.js';
import { typing } from './shortcuts.js';

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

/**
 * どの画面でも、写真を貼りつけたり、落としたりできるようにする。
 * 受けとる画面が開いていなければ onNew を呼ぶ（登録の画面を開く。写真はそこへ届く）。
 * 返り値は、写真を画面の上に持ってきている間だけ true。
 */
export const usePhotoDrop = (onNew) => {
  const [over, setOver] = useState(false);
  const open = useRef(onNew);
  open.current = onNew;
  useEffect(() => {
    const send = (files) => { if (files.length && !deliver(files)) open.current(); };
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files || [])];
      // 文字の貼りつけは、いつもどおり。表計算ソフトのセルは、文字といっしょに、その写真も入っている。
      if (!files.length || (typing(e.target) && e.clipboardData.types.includes('text/plain'))) return;
      e.preventDefault();
      send(files);
    };
    let last = 0;
    const onOver = (e) => {
      if (!hasFiles(e)) return;
      // 止めないと、ブラウザが写真を新しいタブで開いてしまう。
      e.preventDefault();
      setOver(true);
      clearTimeout(last);
      last = setTimeout(() => setOver(false), 250);   // 画面の外へ出ると、何も届かなくなる
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      clearTimeout(last);
      setOver(false);
      send([...e.dataTransfer.files]);
    };
    document.addEventListener('paste', onPaste);
    document.addEventListener('dragover', onOver);
    document.addEventListener('drop', onDrop);
    return () => { clearTimeout(last); document.removeEventListener('paste', onPaste); document.removeEventListener('dragover', onOver); document.removeEventListener('drop', onDrop); };
  }, []);
  return over;
};
