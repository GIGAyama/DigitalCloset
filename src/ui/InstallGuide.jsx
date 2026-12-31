import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Share, Smartphone } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { exportBackup } from '../lib/exportBackup.js';
import { inAppBrowser, isIos, isStandalone } from '../pwa.js';
import { Button, Card, Heading } from './index.jsx';
import { useToast } from './toast.jsx';

/**
 * ホーム画面への追加の案内。もう追加してあるとき・案内できることが無いときは、何も出さない。
 *
 * ⚠️ iPhone では、Safari と、ホーム画面に追加したアプリとで、入れ物が別になる。
 *    Safari で登録した服は、追加したアプリには出てこない。消えたと思わせないよう、先に伝える。
 */
export function InstallGuide() {
  const { items } = useCloset();
  const showToast = useToast();
  // ブラウザの合図（install-hook.js が取っておく）。画面ができる前に来ることも、後から来ることもある。
  const [prompt, setPrompt] = useState(() => window.__pwaInstallPrompt || null);
  const [done, setDone] = useState(isStandalone);
  useEffect(() => {
    const look = () => setPrompt(window.__pwaInstallPrompt || null);
    const finish = () => { setPrompt(null); setDone(true); };
    window.addEventListener('pwa-install-available', look);
    window.addEventListener('pwa-installed', finish);
    return () => { window.removeEventListener('pwa-install-available', look); window.removeEventListener('pwa-installed', finish); };
  }, []);
  if (done) return null;

  const app = inAppBrowser();
  if (app) {
    return (
      <Card className="border-amber-300 bg-amber-50">
        <Heading icon={ExternalLink}>{isIos() ? 'Safari' : 'Chrome'}で開き直してください</Heading>
        <p className="text-sm text-gray-800 leading-relaxed">いまは{app}の中で開いています。このまま登録すると、服のデータが{app}の中にしか残らず、消えることがあります。画面のメニューから「{isIos() ? 'Safari' : 'ほかのブラウザ'}で開く」を選んでください。</p>
      </Card>
    );
  }
  if (prompt) {
    const install = async () => {
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      // 1 度使った合図は、もう使えない。
      window.__pwaInstallPrompt = null;
      setPrompt(null);
      if (outcome === 'accepted') setDone(true);
    };
    return (
      <Card>
        <Heading icon={Smartphone}>アプリとして使う</Heading>
        <p className="text-sm text-gray-700 leading-relaxed mb-4">ホーム画面やデスクトップに追加すると、ワンタップで開けます。登録した服は、そのまま使えます。</p>
        <Button kind="blue" icon={Download} onClick={install}>この端末に追加する</Button>
      </Card>
    );
  }
  if (!isIos()) return null;
  const save = async () => { try { await exportBackup(); showToast('書き出しました。「ファイル」アプリから、あとで読みこめます', 'success'); } catch { showToast('書き出せませんでした', 'error'); } };
  return (
    <Card>
      <Heading icon={Smartphone}>ホーム画面に追加する</Heading>
      <p className="text-sm text-gray-700 leading-relaxed mb-3">
        {items.length
          ? 'Safari のままだと、しばらく開かないうちに、登録した服が消えることがあります。追加したアプリには、いまの服が自動では移らないので、次の順に行ってください。'
          : '服を登録する前に、追加しておくのがおすすめです。Safari のままだと、しばらく開かないうちに、登録した服が消えることがあります。'}
      </p>
      <ol className="text-sm text-gray-800 leading-relaxed space-y-2 list-decimal pl-5">
        {items.length > 0 && <li><Button size="sm" kind="tint" icon={Download} onClick={save}>いまの服を書き出す</Button></li>}
        <li>
          共有ボタン（<Share size={16} className="inline -mt-1" aria-hidden="true" /> 四角から上向きの矢印）を押し、「ホーム画面に追加」を選ぶ
          <span className="block text-xs text-gray-600 mt-0.5">共有ボタンが見えないときは、アドレスの横の「…」を押すと、中にあります。</span>
        </li>
        <li>これからは、ホーム画面の「ワードローブ」から開く</li>
        {items.length > 0 && <li>開いたアプリの「設定」で、書き出したファイルを読みこむ</li>}
      </ol>
    </Card>
  );
}
