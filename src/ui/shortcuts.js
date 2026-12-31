import { useEffect, useRef } from 'react';

/** 設定の画面に出す一覧。[押すキー, できること] */
export const SHORTCUTS = [
  ['1〜5', 'タブを切り替える'],
  ['/', '服を探す'],
  ['N', '服を登録する'],
  ['← →', '前の服・次の服（詳細）、前の月・次の月（カレンダー）'],
  ['Ctrl + Enter', '保存する・終わる（登録・確かめる・編集・コーデ・まとめて入れる）'],
  ['Ctrl + V', 'コピーした写真で登録する'],
  ['Ctrl + Z', '知らせの「元に戻す」を押す'],
  ['Esc', '閉じる・1つ戻る'],
];

/** 文字を打っているところか。打っている間は、文字のキーを近道に使わない。 */
export const typing = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(textarea|select)$/i.test(el.tagName) || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit)$/.test(el.type)));

/**
 * キーボードの近道。keys は { キー: すること }。
 * 'Mod+Enter' は、Ctrl（Mac では ⌘）といっしょに押す。文字を打っている途中でも効く。
 * ⚠️ 日本語を変換している間と、窓が開いている間は、何もしない。
 *    変換を決める Enter や、窓を閉じる Esc まで受けとると、入力や窓ごと消えてしまう。
 */
export const useShortcuts = (keys) => {
  const now = useRef(keys);
  now.current = keys;
  useEffect(() => {
    const onKey = (e) => {
      // ブラウザの自動入力は、キーの名前の無い合図を送ってくる。
      if (!e.key || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey || document.querySelector('[aria-modal="true"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const run = now.current[mod ? `Mod+${e.key}` : e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!run || (!mod && typing(e.target) && e.key !== 'Escape')) return;
      // 入力欄の Esc は、まず入力欄から出る。いきなり画面を戻ると、打ったものが消える。
      if (e.key === 'Escape' && typing(e.target)) { e.target.blur(); return; }
      // range（写真の大きさ）などは、矢印を自分で使う。
      if (e.key.startsWith('Arrow') && e.target?.closest?.('input, [role="group"][tabindex], [data-keys]')) return;
      e.preventDefault();
      run(e);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
};
