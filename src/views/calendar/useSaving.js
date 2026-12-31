import { useCallback, useEffect, useRef, useState } from 'react';
import { onLeave, useDraft } from '../../ui/useDraft.js';

/**
 * 押した結果をすぐ画面に出し、そのあとで保存する。保存できなければ、元に戻る。
 * 保存を待ってから変えると、続けて 2 つ押したときに、先に押したほうが消える。
 */
export const useQuickSave = (value, save) => {
  const [mine, setMine] = useState(null);
  const change = async (next) => {
    setMine({ next });
    await save(next);
    setMine((m) => (m?.next === next ? null : m));
  };
  return [mine ? mine.next : value, change];
};

const WAIT_MS = 800;
/**
 * 打った文字を、保存のボタンなしで残す。打つのが止まったとき・欄を出たとき・画面を離れるときに保存する。
 * 打ってすぐに読みこみ直すと、保存が間に合わない。そのぶんは key の名前で控えておき、次に開いたときに保存する。
 * 返り値は { text, type(文字), flush(), state }。state は '' | 'typing' | 'saved'
 */
export const useTypedSave = (key, value, save) => {
  const [draft, setDraft] = useState(null);   // 打っている途中の文字。null なら、保存してあるもののまま
  const kept = useDraft(key, draft, draft !== null);
  useEffect(() => { if (kept !== null) setDraft(kept); }, [kept]);
  const [state, setState] = useState('');
  const now = useRef({});
  now.current = { draft, value, save };
  const flush = useCallback(async () => {
    const { draft: text, value: old, save: put } = now.current;
    if (text === null) return;
    if (text !== old && !(await put(text))) return;   // 失敗したら、打った文字は欄に残しておく
    setDraft((d) => (d === text ? null : d));
    setState((s) => (s === 'typing' ? 'saved' : s));
  }, []);
  useEffect(() => {
    if (draft === null) return undefined;
    const id = setTimeout(flush, WAIT_MS);
    return () => clearTimeout(id);
  }, [draft, flush]);
  useEffect(() => { const stop = onLeave(flush); return () => { stop(); flush(); }; }, [flush]);
  return { text: draft ?? value, type: (text) => { setDraft(text); setState('typing'); }, flush, state };
};
