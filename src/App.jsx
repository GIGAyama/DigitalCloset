import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AlertCircle, BarChart3, CalendarDays, ChevronLeft, ImagePlus, Layers, MessageCircle, Plus, RefreshCw, Settings, Shirt } from 'lucide-react';
import { ClosetProvider, useCloset } from './closet.jsx';
import { NavProvider, useNav } from './nav.jsx';
import { onUpdateAvailable } from './pwa.js';
import { ReadingProvider } from './reading.jsx';
import { ErrorBoundary } from './ui/ErrorBoundary.jsx';
import { watchFocus } from './ui/follow.js';
import { Button, Empty, IconButton, Spinner, cx } from './ui/index.jsx';
import { watchPresses } from './ui/press.js';
import { useShortcuts } from './ui/shortcuts.js';
import { ToastProvider } from './ui/toast.jsx';
import { usePhotoDrop } from './ui/usePhotoDrop.js';
import ClosetView from './views/ClosetView.jsx';

/*
 * 画面の枠（見出し・タブ・更新の案内）と、画面の切り替え。中身は views/ に 1 画面ずつある。
 *
 * クローゼットの一覧のほかは、開くときに読みこむ。AI の計算や集計の部分まで最初に読むと、
 * 回線の細い所で、はじめの表示が遅くなるため。
 */
const load = {
  coord: () => import('./views/CoordView.jsx'),
  calendar: () => import('./views/CalendarView.jsx'),
  stats: () => import('./views/StatsView.jsx'),
  settings: () => import('./views/SettingsView.jsx'),
  detail: () => import('./views/DetailView.jsx'),
  edit: () => import('./views/EditView.jsx'),
  add: () => import('./views/AddView.jsx'),
  coordEdit: () => import('./views/CoordEditView.jsx'),
  stylist: () => import('./views/StylistView.jsx'),
  chat: () => import('./views/ChatView.jsx'),
  disposed: () => import('./views/DisposedView.jsx'),
  wishes: () => import('./views/WishesView.jsx'),
  check: () => import('./views/CheckView.jsx'),
  fill: () => import('./views/FillView.jsx'),
};
const SCREENS = { closet: ClosetView, ...Object.fromEntries(Object.entries(load).map(([k, f]) => [k, lazy(f)])) };

const TABS = [
  ['closet', 'クローゼット', Shirt],
  ['coord', 'コーデ', Layers],
  ['calendar', 'カレンダー', CalendarDays],
  ['stats', 'ダッシュボード', BarChart3],
  ['settings', '設定', Settings],
];
const APP = 'デジタルワードローブ';
const TITLES = {
  closet: APP, ...Object.fromEntries(TABS.slice(1).map(([k, name]) => [k, name])),
  detail: 'アイテムの詳細', edit: 'アイテムの編集', add: 'アイテムを追加', disposed: '手放した服', wishes: '考え中の服',
  coordEdit: 'コーデを作る', stylist: 'AIスタイリスト', chat: 'AI相談室', check: '登録した服を確かめる', fill: 'まとめて入れる',
};
// 下にいつもボタンの帯がある画面。通知の帯を、その上に出す（index.css の --bar）。
const BARS = { edit: 'form', add: 'form', coordEdit: 'form', check: 'form', fill: 'form', chat: 'chat' };

function Shell() {
  const { route, go, back, setTab, scroller } = useNav();
  const { status, reload } = useCloset();
  const main = route.view === 'main';
  const name = main ? route.tab : route.view;
  const Screen = SCREENS[name] || ClosetView;
  const title = name === 'coordEdit' && route.id ? 'コーデを直す' : TITLES[name] || APP;
  const key = `${name}:${route.id || ''}`;

  // 新しい版が待っているときだけ入る「切り替える関数」。切り替えるかどうかは、押して決めてもらう。
  // 登録や相談の途中で画面が入れ替わると、打ちかけの入力が消えるため。
  const [update, setUpdate] = useState(null);
  useEffect(() => onUpdateAvailable((apply) => setUpdate(() => apply)), []);
  useEffect(watchPresses, []);
  useEffect(watchFocus, []);

  // 手があいたら、ほかの画面も読んでおく。押してから待たせない。
  useEffect(() => {
    const id = setTimeout(() => Object.values(load).forEach((f) => f().catch(() => {})), 2500);
    return () => clearTimeout(id);
  }, []);

  // 貼りつけた写真・画面に落とした写真は、いま開いている画面へ。受けとらない画面なら、登録の画面を開く。
  const dropping = usePhotoDrop(() => go({ view: 'add' }));
  useShortcuts({
    ...Object.fromEntries(TABS.map(([tab], n) => [String(n + 1), () => setTab(tab)])),
    n: () => { if (name !== 'add') go({ view: 'add' }); },
    '/': () => { const box = document.querySelector('[data-search]'); if (box) box.focus(); else setTab('closet'); },
    'Mod+Enter': () => document.querySelector('[data-save]:not([disabled])')?.click(),
    ...(!main && { Escape: () => back() }),
  });

  useEffect(() => {
    document.title = title === APP ? APP : `${title} | ${APP}`;
    document.documentElement.dataset.bar = main ? 'nav' : BARS[name] || '';
  }, [name, title, main]);

  return (
    // app-shell は 100dvh と左右のセーフエリアを持つ（index.css）。
    // 100vh を直接書かないのは、モバイルのアドレスバー分だけはみ出すため。
    <div className="app-shell bg-gray-200 text-gray-800 selection:bg-blue-200 flex justify-center overflow-hidden">
      <div className="w-full max-w-[1600px] h-full bg-white flex flex-col-reverse sm:flex-row shadow-2xl">
        {/* タブ。狭い画面では下、広い画面では左に置く。 */}
        <nav aria-label="画面の切り替え" className={cx('shrink-0 bg-white border-gray-200 z-20 flex pt-1 px-1 pb-safe border-t sm:flex-col sm:gap-1 sm:w-24 sm:pt-3 sm:border-t-0 sm:border-r sm:overflow-y-auto scrollbar-hide', !main && 'hidden sm:flex')}>
          {TABS.map(([tab, label, Icon]) => {
            const on = route.tab === tab;
            return (
              // 選んでいないタブも、行き先を示す文字なので本文と同じ濃さにする（gray-600 で比 7.56）。
              <button key={tab} type="button" onClick={() => setTab(tab)} aria-label={`${label}タブ`} aria-current={on ? 'page' : undefined}
                className={cx('focus-inset flex-auto sm:flex-none min-w-0 min-[260px]:min-w-[44px] flex flex-col items-center justify-center gap-1 min-h-[48px] sm:min-h-[56px] px-0.5 rounded-xl transition active:scale-95 select-none', on ? 'text-blue-700 sm:bg-blue-50' : 'text-gray-600 hover:text-gray-900 sm:hover:bg-gray-50')}>
                <Icon size={22} strokeWidth={on ? 2.5 : 2} aria-hidden="true" />
                <span className={cx('nav-label whitespace-nowrap', on ? 'font-bold' : 'font-medium')}>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <header className="shrink-0 pl-4 pr-3 pt-safe flex items-center gap-2 border-b border-gray-200 bg-white z-10">
            {main
              ? <span className="bg-blue-700 p-1.5 rounded-xl max-[359px]:hidden"><Shirt className="text-white" size={22} strokeWidth={2.5} aria-hidden="true" /></span>
              : <IconButton label="戻る" icon={ChevronLeft} size={24} onClick={() => back()} className="-ml-3 text-gray-700 hover:bg-gray-100" />}
            <h1 className="flex-1 min-w-0 truncate text-lg font-bold text-gray-900">{title}</h1>
            {main && (
              <>
                <IconButton label="AI相談室を開く" icon={MessageCircle} size={22} data-nav="chat" onClick={() => go({ view: 'chat' })} />
                <IconButton label="アイテムを追加する" icon={Plus} size={22} data-nav="add" onClick={() => go({ view: 'add' })} className="bg-gray-900 text-white hover:bg-gray-800 shadow-sm" />
              </>
            )}
          </header>

          {update && (
            <div role="status" className="shrink-0 flex items-center gap-3 pl-4 pr-2 py-1.5 bg-gray-900 text-white text-sm fc-outline">
              <RefreshCw size={18} className="shrink-0" aria-hidden="true" />
              <p className="flex-1 font-medium">新しい版があります</p>
              <button type="button" onClick={() => { setUpdate(null); update(); }} className="shrink-0 min-h-[44px] px-4 rounded-xl bg-white text-gray-900 font-bold hover:bg-gray-100">更新する</button>
            </div>
          )}

          {/* 画面が変わったら、ここにフォーカスを置く（nav.jsx）。題名を読み上げ、矢印や PageDown ですぐ送れる。 */}
          <main ref={scroller} tabIndex={-1} aria-label={title} className="scroll-area relative flex-1 min-h-0 overflow-y-auto bg-gray-50 focus:outline-none">
            {status === 'loading' && <Spinner />}
            {status === 'blocked' && (
              <Empty icon={AlertCircle} title="ほかのタブでも、このアプリが開いています" text="新しい版に切りかえるため、ほかのタブやウィンドウで開いているデジタルワードローブを閉じてください。閉じると、ここに自動で表示されます。" />
            )}
            {status === 'failed' && (
              <Empty icon={AlertCircle} title="登録した内容を読みこめませんでした" text="端末の空きが少ないか、ブラウザの設定で保存が止められています。登録した内容が消えたわけではありません。">
                <Button kind="main" icon={RefreshCw} onClick={reload}>もう一度読みこむ</Button>
              </Empty>
            )}
            {status === 'ready' && (
              <ErrorBoundary key={key}>
                <Suspense fallback={<Spinner />}><Screen key={key} {...route} /></Suspense>
              </ErrorBoundary>
            )}
            {/* 利用規約・プライバシーへの行き先の置き場所。中身は giga-app-links.js が入れる。
                見せるのは設定の画面だけでも、置き場所はいつも置いておく（あとから現れると入らない）。 */}
            <p className={name === 'settings' ? 'page-end text-center pb-6' : 'hidden'}>
              {/* せまい画面では、行き先が小さな絵だけになる（配布物の決まり）。何の絵かが分かるように、言葉を添える。 */}
              <span aria-hidden="true" className="hidden max-[640px]:[&:has(+_:not(:empty))]:inline text-sm text-gray-600 mr-2">利用規約・プライバシー</span>
              <span data-giga-links data-theme="light" />
            </p>
          </main>
        </div>
      </div>
      {dropping && (
        <div aria-hidden="true" className="fixed inset-3 z-[80] rounded-3xl border-4 border-dashed border-blue-700 bg-blue-50/90 text-blue-900 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <ImagePlus size={48} /><p className="text-lg font-bold">{name === 'settings' ? '写真か、書き出したファイルを、ここに落としてください' : '写真をここに落としてください'}</p>
        </div>
      )}
    </div>
  );
}

/** 開いたときの宛名（?go=…）。ホーム画面のアイコンの長押しと、ほかのアプリの「共有」から来る。 */
const firstRoute = () => {
  const q = new URLSearchParams(location.search);
  const to = { add: { view: 'add' }, chat: { view: 'chat' }, calendar: { tab: 'calendar', view: 'main' }, coord: { tab: 'coord', view: 'main' } }[q.get('go')];
  return to && { tab: 'closet', ...to, ...(q.has('shared') && { shared: true }) };
};

export default function App() {
  const [first] = useState(firstRoute);
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ClosetProvider>
          <NavProvider first={first}>
            <ReadingProvider>
              <Shell />
            </ReadingProvider>
          </NavProvider>
        </ClosetProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
