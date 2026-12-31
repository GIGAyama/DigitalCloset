import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { LABELS, OPENING } from '../../lib/itemEdit.js';
import { fillBlank } from '../../lib/items.js';
import { useNav } from '../../nav.jsx';
import { AiStatus, useAi } from '../../ui/ai.jsx';
import { useAnnounce, useToast } from '../../ui/toast.jsx';
import { Button, Photo, cx } from '../../ui/index.jsx';

const NOTHING = '新しく分かったことはありませんでした';
// 画面の欄と同じ順に並べる。
const names = (keys) => Object.keys(LABELS).filter((k) => keys.includes(k)).map((k) => LABELS[k]).join('・');
const same = (a, b) => String(a ?? '') === String(b ?? '');
/** いま文字を打っている欄。無ければ undefined。 */
const typingIn = () => { const el = document.activeElement; return el?.matches('input, textarea, select') ? el : undefined; };
const show = (el) => { el.tabIndex = -1; el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); };

/** 欄の下に出ている、はじめの案（ItemForm.jsx の Hint）まで送る。畳んである所にも案があれば、開いておく。 */
const showHints = (box) => {
  const list = [...box.querySelectorAll('[data-hint]')];
  list.forEach((el) => { const fold = el.closest('details'); if (fold) fold.open = true; });
  if (list.length) show(list[0]);
};

/**
 * 登録した服の写真を、AI にもう一度読んでもらう。
 * 空いている欄にだけ入れる。書いてあるものとちがう答えは「AIの案」として欄の下に出し、押すまで変えない。
 *   box   … 入力欄の入れ物（はじめの案まで送るため） / onLook(写真, 見た結果) … 見た写真を伝える
 *   onCut … 商品ページの画面写真から取り出した、服だけの写真を使う
 */
export function ReadAgain({ form, shots, opening, box, onLook, onCut }) {
  const { categories, colors } = useCloset();
  const { scroller } = useNav();
  const ai = useAi();
  const say = useAnnounce();
  const showToast = useToast();
  const self = useRef(null);
  const [result, setResult] = useState(null);   // { put: AI が入れた値, before: その前の値, blind: 文字が読めなかったか, left: 読まなかった枚数 }
  const [cut, setCut] = useState(null);         // { key, image }
  const [round, setRound] = useState(0);
  const held = useRef(null);                    // 答えを入れるときに、打っていた欄と、その高さ
  const now = useRef(form.value);
  now.current = form.value;
  const hints = Object.keys(form.hints);
  const put = Object.keys(result?.put || {});
  const offer = cut && shots.some((p) => p.key === cut.key);

  const read = async () => {
    if (opening) { showToast(OPENING); return; }
    if (!shots.length) { showToast('先に、写真を足してください', 'error'); return; }
    // 調べられる枚数に限りがあるので、いま足した写真を先にする。
    const [main, ...rest] = shots;
    const list = [main, ...rest.filter((p) => p.source), ...rest.filter((p) => !p.source)];
    let most = list.length;
    setResult(null);
    setCut(null);
    const answer = await ai.run((m) => { most = m.MAX_AI_IMAGES; return m.analyzeImages(list.map((p) => p.imageUrl), list.map((p) => p.source || p.full), categories, colors); }, { photo: true });
    if (!answer) return;
    const { next, hints: other } = fillBlank(now.current, answer.data);
    const filled = Object.keys(answer.data).filter((k) => !same(next[k], now.current[k]));
    const before = Object.fromEntries(filled.map((k) => [k, now.current[k]]));
    const el = typingIn();
    held.current = el && { el, top: el.getBoundingClientRect().top };
    await form.take(answer);
    const seen = list[answer.main];
    if (seen) onLook(answer.image || seen.imageUrl, answer.look);
    if (answer.image) setCut({ key: seen.key, image: answer.image });
    setResult({ put: Object.fromEntries(filled.map((k) => [k, next[k]])), before, blind: answer.textFailed, left: Math.max(0, list.length - most) });
    const count = Object.keys(other).length;
    showToast(count ? `AIの案が${count}つあります` : filled.length ? `空いていた欄に${filled.length}つ入れました` : NOTHING, count || filled.length ? 'success' : 'info', {
      action: el && count ? { label: '見る', run: () => showHints(box.current) } : undefined,
    });
    setRound((n) => n + 1);
  };

  // 待っている間に打ちはじめた欄が、上に増えた案のぶんだけ下へ逃げないように、同じ高さに置いたままにする。
  useLayoutEffect(() => {
    if (held.current) scroller.current.scrollTop += held.current.el.getBoundingClientRect().top - held.current.top;
  });
  useEffect(() => {
    held.current = null;
    if (!round || typingIn()) return;
    // 写真の案があるときは、先にそれを見せる。欄まで送ってしまうと、気づかれない。
    const photo = self.current.querySelector('[data-offer]');
    if (photo) show(photo); else showHints(box.current);
  }, [round, box]);

  // 押したボタンは消えるので、キーボードの居場所を「AIで読みとる」へ戻す。
  const close = (message) => { say(message); self.current.querySelector('button').focus({ preventScroll: true }); };
  const stop = () => { ai.stop(); close('読むのをやめました'); };
  const undo = () => {
    // AI が入れたあとに自分で直した欄は、そのまま残す。
    const mine = (k) => !same(form.value[k], result.put[k]) && !same(form.value[k], form.guess?.made[k]);
    form.reset({ ...form.value, ...Object.fromEntries(put.filter((k) => !mine(k)).map((k) => [k, result.before[k]])) });
    setResult(null);
    close('AIが入れた所を、元に戻しました');
  };

  return (
    <div ref={self} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {/* 待っている印は、すぐ下に出る。2 つ並べて回さない。 */}
        <Button kind="tint" icon={Sparkles} busy={ai.busy} onClick={read} className={cx('w-full md:w-auto', ai.busy && '[&>svg]:invisible')}>AIで読みとる</Button>
        <p className="text-xs text-gray-600 leading-relaxed">書いたものは変えず、空いた欄に入れます</p>
      </div>
      <AiStatus ai={{ ...ai, stop }} label="写真を読んでいます…" />
      {offer && (
        <div data-offer className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3.5">
          <Photo src={cut.image} className="shrink-0 w-16 h-16 rounded-xl border border-blue-200" />
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-bold text-blue-900 leading-relaxed">一覧の写真を、服だけの写真にしますか</p>
            <div className="flex gap-2">
              <Button size="sm" kind="line" onClick={() => { onCut(cut); setCut(null); close('一覧の写真を、服だけの写真にしました'); }}>する</Button>
              <Button size="sm" kind="line" onClick={() => { setCut(null); close('いまの写真のままにしました'); }}>しない</Button>
            </div>
          </div>
        </div>
      )}
      {result && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3.5 space-y-2 text-sm text-blue-900 leading-relaxed">
          {put.length > 0 && <p><span className="font-bold">空いていた欄に入れました：</span>{names(put)}</p>}
          {hints.length > 0 && <p><span className="font-bold">AIの案が{hints.length}つあります：</span>{names(hints)}</p>}
          {!put.length && !hints.length && <p className="font-bold">{NOTHING}</p>}
          {result.blind && <p>写真の文字は読めませんでした。ブランドや値段は、手で入れてください。</p>}
          {result.left > 0 && <p>一度に読める枚数をこえたので、のこりの{result.left}枚は読んでいません。</p>}
          {(hints.length > 0 || put.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {hints.length > 0 && <Button size="sm" kind="line" onClick={() => showHints(box.current)}>案を見る</Button>}
              {put.length > 0 && <Button size="sm" kind="line" onClick={undo}>元に戻す</Button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
