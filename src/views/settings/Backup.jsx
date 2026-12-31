import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Download, FolderOpen, HardDrive, Send, Table, Undo2 } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { readAllPhotos } from '../../db.js';
import { makeCsv, readBackup } from '../../lib/backup.js';
import { ago, daysBetween, jpDate, ymd } from '../../lib/date.js';
import { isEmptyNote } from '../../lib/days.js';
import { buildBackup, download, exportBackup, fileSize, lastBackup, markBackup } from '../../lib/exportBackup.js';
import { addedSince, brief, joinBackups, tally } from '../../lib/transfer.js';
import { useNav } from '../../nav.jsx';
import { isIos, isStandalone } from '../../pwa.js';
import { leave, useInbox } from '../../ui/inbox.js';
import { Button, Card, Confirm, Heading, cx } from '../../ui/index.jsx';
import { useToast } from '../../ui/toast.jsx';
import { useAct } from '../detail/useAct.js';
import { ImportDialog } from './ImportDialog.jsx';
import { Failed, Joined, Lead } from './parts.jsx';

const LONG_AGO = 30;                      // この日数より前なら、書き出しをすすめる
const MAX_SEND = 50 * 1024 * 1024;        // これより大きいファイルは、共有のメニューが受けとれないことがある

/** ファイルを「共有」で渡せる端末か。渡せないのにボタンを置くと、押しても何も起きない。 */
const canSend = () => { try { return Boolean(navigator.canShare?.({ files: [new File(['a'], 'a.txt', { type: 'text/plain' })] })); } catch { return false; } };

/** 使う人に、そのまま見せてよい文の Error。 */
const tell = (message) => Object.assign(new Error(message), { friendly: true });
const readFile = async (f) => {
  if (/\.csv$/i.test(f.name)) throw tell(`「${f.name}」は、表（CSV）のファイルなので、読みこめません。「書き出す」で作ったファイルを選んでください`);
  // クラウドに置いたままのファイルは、つながらないと開けない。
  const read = (part) => part.text().catch(() => { throw tell(`「${f.name}」を開けませんでした。この端末に保存してから、もう一度選んでください`); });
  // まちがえて動画などを選んだとき、ぜんぶ読むと端末が止まってしまう。書き出したファイルらしいときだけ、続きを読む。
  const head = await read(f.slice(0, 100));
  try { return readBackup(/^\s*[[{]/.test(head) ? await read(f) : head); } catch (err) { throw err.friendly ? err : tell(`「${f.name}」: ${err.message}`); }
};
const isBackup = (f) => /\.(json|txt)$/i.test(f.name) || /^(text\/|application\/json)/.test(f.type);

const lead = (empty) => {
  if (!empty) return '服の写真と記録は、この端末の中にだけあります。端末をかえるときや、ブラウザの閲覧データを消すときは、先に書き出してください。';
  if (isIos() && isStandalone()) return 'Safariで登録した服は、このアプリには自動では移りません。Safariでデジタルワードローブを開き、「設定」で書き出したファイルを、ここで読みこんでください。写真も、着た記録も、そのまま移ります。';
  return 'まだ、書き出すものはありません。前の端末や、ほかのブラウザで書き出したファイルがあれば、ここで読みこめます。写真も、着た記録も、そのまま移ります。';
};

// 書き出しは、上に出る「ホーム画面に追加する」の中からも、ほかのタブからもできる。どこでしても、日付が古いまま残らないように見はる。
const watchLast = (fn) => { const id = setInterval(fn, 1000); return () => clearInterval(id); };

/** 前に書き出した日と、そのあとに増えたもの。 */
function LastTime() {
  const { today, items, wearLogs } = useCloset();
  const last = useSyncExternalStore(watchLast, lastBackup);
  const more = last ? addedSince(last, { items, wearLogs }, today) : [];
  const old = !last || daysBetween(last, today) >= LONG_AGO;
  return (
    <p className={cx('mt-3 px-3.5 py-2.5 rounded-xl text-sm leading-relaxed fc-outline', old ? 'bg-amber-50 text-amber-900 font-bold' : 'bg-gray-50 text-gray-700')}>
      {last ? `前に書き出したのは、${last === today ? '' : `${jpDate(last, today)}、`}${ago(last, today)}です。` : 'まだ、1度も書き出していません。'}
      {more.length > 0 && <>そのあと、<Joined list={more} />が増えています。</>}
    </p>
  );
}

// さっき読みこんだもの { total, undo }。一覧を見てきてからでも戻せるように、画面の外に置く。
let latest = null;
const watchers = new Set();
const watch = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
const remember = (value) => { latest = value; watchers.forEach((fn) => fn()); };

export function Backup() {
  const { today, items, wearLogs, coords, notes, wishes, wears, categories, colors } = useCloset();
  const { go } = useNav();
  const showToast = useToast();
  const act = useAct();
  const [busy, setBusy] = useState('');         // いましていること: save / table / send / read
  const [made, setMade] = useState(null);       // できたファイルの知らせ { title, file, note }
  const [parcel, setParcel] = useState(null);   // 「共有」で送る用意のできたファイル { file, mine }
  const [error, setError] = useState('');
  const [incoming, setIncoming] = useState(null);
  const brought = useSyncExternalStore(watch, () => latest);
  const [asking, setAsking] = useState(false);
  const [send] = useState(canSend);
  const input = useRef(null);
  const mine = useMemo(() => ({ items, wearLogs, coords, wishes, categories, colors, notes: notes.filter((n) => !isEmptyNote(n)) }), [items, wearLogs, coords, wishes, categories, colors, notes]);
  const empty = !tally(mine, today).length;
  // 用意したあとで中身が変わったら、作り直してもらう。古い内容を送ると、送ったつもりのものが入っていない。
  const ready = parcel?.mine === mine && parcel.file;

  const work = async (name, job) => {
    if (busy) return;
    setBusy(name); setError(''); setMade(null);
    try { await job(); } catch (err) {
      if (!err.friendly) console.error(err);
      setError(err.friendly ? err.message : 'うまくいきませんでした。もう一度お試しください');
    } finally { setBusy(''); }
  };
  const place = `ふつうは、${isIos() ? '「ファイル」アプリの' : ''}「ダウンロード」に入ります。`;
  // ホーム画面から開いた iPhone では、保存した先が分かりにくいことがある。もう 1 つの渡し方を、ここでも知らせる。
  const more = send ? '見当たらないときや、クラウドにも入れておきたいときは、「ほかの端末やクラウドへ送る」を押してください。' : 'クラウドや、ほかの端末にも入れておくと安心です。';
  const save = () => work('save', async () => {
    const file = await exportBackup();
    setMade({ title: `${brief(tally(mine, today))}を書き出しました`, file, note: `${place}${more}` });
  });
  const table = () => work('table', async () => {
    const file = new File([makeCsv(items, wears)], `digital_wardrobe_${ymd()}.csv`, { type: 'text/csv' });
    download(file);
    setMade({ title: `${tally({ items }).join('・')}の表を書き出しました`, file, note: place });
  });
  // 共有のメニューは、押したすぐあとでないと開けない。ファイルを作るのに時間がかかるので、先に作っておき、もう 1 度押してもらう。
  const pack = () => work('send', async () => {
    const file = await buildBackup({ asText: true });
    if (file.size > MAX_SEND) throw tell(`写真が多く、${fileSize(file.size)}あるため、この方法では送れません。「書き出す」で保存してから送ってください`);
    setParcel({ file, mine });
  });
  const post = async () => {
    try {
      // title は付けない。iPhone で「ファイルに保存」を選ぶと、題だけの文字のファイルも、いっしょに保存される。
      await navigator.share({ files: [ready] });
      markBackup();
      setParcel(null);
      showToast('送りました', 'success');
    } catch (err) {
      if (err?.name !== 'AbortError') { console.error(err); setParcel(null); setError('送れませんでした。「書き出す」で保存してから送ってください'); }
    }
  };

  const open = (files) => work('read', async () => {
    const all = [];
    for (const f of files) all.push(await readFile(f));
    setIncoming({ file: all.length > 1 ? joinBackups(all) : all[0], count: all.length, photos: await readAllPhotos() });
  });
  // 画面に落とした書き出しのファイルは、ここで読む。写真なら、いつもどおり登録の画面へ渡す。
  useInbox((files) => {
    if (incoming) return;
    if (files.every(isBackup)) open(files); else { leave(files); go({ view: 'add' }); }
  });

  const back = () => {
    setAsking(false);
    act(async () => {
      if (!latest || !(await latest.undo())) return false;
      remember(null);
      showToast('読みこむ前に戻しました', 'success');
      return true;
    }, '[data-read]');
  };
  const finish = (total, undo) => {
    setIncoming(null);
    remember({ total: total.length ? total : ['カテゴリと色の候補'], undo });
    showToast(`${total.length ? brief(total) : 'カテゴリと色の候補'}を読みこみました`, 'success', { action: { label: '元に戻す', run: back } });
  };

  return (
    <Card>
      <Heading icon={HardDrive}>記録の書き出しと読みこみ</Heading>
      <Lead>{lead(empty)}</Lead>
      {!empty && <LastTime />}
      <div className="mt-4 grid grid-cols-1 gap-2.5">
        {!empty && <Button kind="main" size="lg" icon={Download} busy={busy === 'save'} onClick={save}>書き出す</Button>}
        {!empty && send && (ready
          ? <Button kind="blue" icon={Send} onClick={post}>用意ができました。送り先を選ぶ（{fileSize(ready.size)}）</Button>
          : <Button kind="line" icon={Send} busy={busy === 'send'} onClick={pack}>{busy === 'send' ? '送る用意をしています…' : 'ほかの端末やクラウドへ送る'}</Button>)}
        <Button kind={empty ? 'main' : 'line'} icon={FolderOpen} busy={busy === 'read'} data-read onClick={() => input.current.click()}>{busy === 'read' ? 'ファイルを読んでいます…' : '書き出したファイルを読みこむ'}</Button>
        {/* iPhone は、種類をしぼるとファイルを選べなくなることがある。中身は、読むときに確かめる。 */}
        <input ref={input} type="file" multiple accept="application/json,.json,text/plain,.txt,*/*" className="hidden" onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) open(files); }} />
      </div>
      <div role="status">
        {made && (
          <div className="mt-3 flex items-start gap-2 text-sm text-emerald-800 leading-relaxed">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-bold">{made.title}</p>
              <p className="text-xs text-gray-700 mt-0.5 leading-relaxed"><span className="[overflow-wrap:anywhere]">{made.file.name}</span>（{fileSize(made.file.size)}）</p>
              <p className="text-xs text-gray-700 mt-1 leading-relaxed">{made.note}</p>
            </div>
          </div>
        )}
      </div>
      {error && <Failed className="mt-3">{error}</Failed>}
      {brought && (
        <div className="mt-4 p-3.5 rounded-2xl bg-gray-50 fc-outline">
          <p className="text-sm text-gray-800 leading-relaxed"><span className="font-bold">ファイルから読みこんだもの：</span><Joined list={brought.total} /></p>
          <Button size="sm" kind="line" icon={Undo2} className="mt-2.5" onClick={() => setAsking(true)}>読みこむ前に戻す</Button>
        </div>
      )}
      {items.length > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-1 min-w-[min(12rem,100%)] text-xs text-gray-600 leading-relaxed">服の一覧を、表計算ソフトで見られる表にもできます。写真は入らず、読みこみには使えません。</p>
          <Button size="sm" kind="tint" icon={Table} onClick={table}>表（CSV）にする</Button>
        </div>
      )}
      {incoming && <ImportDialog {...incoming} onDone={finish} onClose={() => setIncoming(null)} />}
      <Confirm open={asking} title="読みこむ前に戻しますか？" message={'ファイルから入ったものを取りのぞき、変わったものは元の内容にします。\n読みこんだあとに、それらの服に付けた記録や直しも、無くなります。'} confirmText="戻す" onConfirm={back} onCancel={() => setAsking(false)} />
    </Card>
  );
}
