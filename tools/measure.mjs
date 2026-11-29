#!/usr/bin/env node
/**
 * GIGA Standard v5 §7 実測ツール
 *
 * 「読むだけでは分からない」ものを実ブラウザで測る。
 *   - コントラスト比（§2-8）            ┐
 *   - タップ領域 44px（§2-9）            ├ 艦隊共通の scanPage（.claude/skills/giga-measure）
 *   - 320px 幅での横スクロール（§2-1）  ┘
 *   - 位置指定が奪われていないか（このアプリ固有）
 *   - JS エラー / CSP 違反 / 読み込み失敗（§2-13）
 *   - Service Worker の登録・初回リロード（§3-6, §7-5）
 *
 * 使い方: node tools/measure.mjs [--url http://localhost:4173/DigitalCloset/]
 * （先に npm run build と npx vite preview で dist/ を 4173 番に出しておく）
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { scanPage } from '../.claude/skills/giga-measure/scripts/inpage.mjs';

// playwright は「測るため」だけに要るもので、アプリの実行にも CI の品質ゲートにも要らない。
// package.json の依存に入れるとブラウザの取得で CI が数分伸びるので、
// 入っている場所を探して使う形にしてある（グローバル導入でもよい）。
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  try {
    const require = createRequire(import.meta.url);
    const paths = require('node:child_process')
      .execSync('npm root -g', { encoding: 'utf8' }).trim();
    ({ chromium } = await import(`${paths}/playwright/index.mjs`));
  } catch {
    console.error('playwright が見つかりません。次のどちらかを実行してください:');
    console.error('  npm i -D playwright   (このリポジトリだけに入れる)');
    console.error('  npm i -g playwright   (端末全体に入れる)');
    process.exit(1);
  }
}

const URL_ARG = process.argv.includes('--url')
  ? process.argv[process.argv.indexOf('--url') + 1]
  : 'http://localhost:4173/';

// ---------------------------------------------------------------------------
// コントラスト・タップ領域・横へのはみ出しは、艦隊共通の scanPage（giga-measure）で測る。
// 以前はここに手書きの走査コードがあり、キャンバスで読んだ色を「アルファで割って」いた。
// getImageData の値はもう割られているので 2 度割りになり、半透明の地が実際より明るく出て、
// 比が実際より高く出る（＝基準を割っているのに合格に見える）。入力欄の案内文も測っていなかった。
// 同じ測り方を 10 本が別々に持つと、直しがどれか 1 本にしか届かない。だから自前では持たない。
// ⚠️ inpage.mjs は正本の写し。直すときは正本（GIGAyama.github.io/standards/skills/）を直す。
// ---------------------------------------------------------------------------

// §2-9 の 44px。quality.config.json に measure.tapMinPx が無いので、これまでの値のまま。
const TAP_MIN_PX = 44;

// ---------------------------------------------------------------------------
// 位置指定が奪われていないか（このアプリ固有の検査。共通の scanPage は見ない）。
// 自分で足したクラス（.tap-44 など）が Tailwind の位置指定より後ろに並ぶと、
// position を奪って要素が思わぬ場所へ飛ぶ。
// 大きさも色も正常なので、数字の計測では絶対に気づけない。
// ⚠️ ページの中で走るので、この関数の外にあるものを参照しないこと（evaluate には本文しか届かない）。
// ---------------------------------------------------------------------------
function scanPositions() {
  const out = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const cls = (el.className || '').toString();
    for (const want of ['absolute', 'fixed', 'sticky']) {
      if (!new RegExp('(^|\\s)' + want + '(\\s|$)').test(cls)) continue;
      if (cs.position === want) continue;
      const key = cls.slice(0, 60);
      if (seen.has(key)) break;
      seen.add(key);
      out.push({
        expected: want, actual: cs.position,
        cls: cls.slice(0, 100),
        text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
      });
      break;
    }
  }
  return out;
}

// 1 画面ぶんを測り、これまでの報告の形（contrast / tap / position）へ写す。
// checked は「0 件」を信じないための数。何も見ていないのに 0 件、を見分ける。
async function measureScreen(page) {
  const r = await page.evaluate(scanPage, { tapMinPx: TAP_MIN_PX });
  const position = await page.evaluate(scanPositions);
  return {
    contrast: r.contrast.map((c) => ({
      text: c.text, color: c.color, bg: c.background, ratio: c.ratio, need: c.required,
      fontSize: c.fontSizePx, selector: c.selector,
    })),
    tap: r.taps.map((t) => ({ label: t.label, w: t.width, h: t.height, selector: t.selector })),
    position,
    checked: { ...r.checked, imageBackgrounds: r.skipped.imageBackgrounds, textChars: r.textChars },
  };
}

// ---------------------------------------------------------------------------
// 種データ。IndexedDB が空だと一覧・詳細・統計が「空状態」しか出ず、
// いちばん面積の広い画面を測れない。
// ---------------------------------------------------------------------------
const SEED = /* js */ `(async () => {
  // 1x1 の JPEG（data URL）。写真そのものは測定対象ではないので最小で足りる。
  const PIX = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GigaClosetDB', 2);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const names = ['白シャツ', '黒デニム', 'ネイビージャケット', 'グレーニット', '茶ブーツ'];
  const cats  = ['トップス', 'ボトムス', 'アウター', 'トップス', '靴'];
  const cols  = ['ホワイト', 'ブラック', 'ネイビー', 'グレー', 'ブラウン'];
  const now = Date.now();
  const put = (store, v) => new Promise((res) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(v);
    tx.oncomplete = res; tx.onerror = res;
  });
  for (let i = 0; i < names.length; i++) {
    await put('items', {
      id: 'seed-' + i, name: names[i], category: cats[i], color: cols[i],
      brand: 'テストブランド', memo: '実測用の見本データ',
      seasons: ['春', '秋'], imageUrl: PIX, images: [PIX],
      createdAt: now - i * 86400000, disposedAt: i === 4 ? now : null,
    });
  }
  for (let i = 0; i < 6; i++) {
    const d = new Date(now - i * 86400000);
    await put('wear_logs', { id: 'seedlog-' + i, itemId: 'seed-' + (i % 3),
      date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'),
      createdAt: now - i * 86400000 });
  }
  await put('coordinates', { id: 'seedcoord-0', itemIds: ['seed-0', 'seed-1'],
    rating: 4, reason: '見本', createdAt: now });
  db.close();
  return true;
})()`;

async function main() {
  const browser = await chromium.launch();
  const report = { url: URL_ARG, screens: [], errors: [], csp: [], failed: [], pwa: {}, overflow: {} };

  const ctx = await browser.newContext({
    viewport: { width: 1366, height: 768 },        // Chromebook（GIGA標準機）
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  let navigations = 0;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations++; });
  page.on('pageerror', (e) => report.errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => {
    const t = m.text();
    if (/Content Security Policy|Refused to/i.test(t)) report.csp.push(t.slice(0, 300));
    else if (m.type() === 'error') report.errors.push(t.slice(0, 300));
  });
  page.on('requestfailed', (r) => report.failed.push(r.url().slice(0, 160) + ' :: ' + (r.failure()?.errorText || '')));

  await page.goto(URL_ARG, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // §7-5：まっさらな状態で1回開き、画面遷移を数える。1回なら正常。
  report.pwa.firstVisitNavigations = navigations;
  report.pwa.swRegistered = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'no-api';
    const r = await navigator.serviceWorker.getRegistration();
    return r ? (r.active ? 'active' : r.installing ? 'installing' : 'waiting') : false;
  });

  // 空の状態のままでは「一覧・詳細・統計」が測れない。
  // §2-8 の通り案内・空状態も測りたいので、空で1周してから種を入れてもう1周する。
  await page.evaluate(SEED);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // 主要画面を歩く（§7-1 手順3「操作して測る」）
  const TABS = [
    ['クローゼット', null],
    ['コーデ', '[aria-label="コーデタブ"]'],
    ['カレンダー', '[aria-label="カレンダータブ"]'],
    ['ダッシュボード', '[aria-label="ダッシュボードタブ"]'],
    ['設定', '[aria-label="設定タブ"]'],
  ];

  for (const [name, sel] of TABS) {
    try {
      if (sel) {
        await page.locator(sel).first().click({ timeout: 5000 });
        await page.waitForTimeout(700);
      }
      report.screens.push({ name, ...await measureScreen(page) });
    } catch (e) {
      report.screens.push({ name, skipped: String(e).slice(0, 120) });
    }
  }

  // サブ画面（ヘッダーのボタン・設定からの遷移）。ここが漏れやすい。
  const SUBS = [
    ['アイテム追加', async () => {
      await page.locator('[aria-label="クローゼットタブ"]').click();
      await page.locator('[aria-label="アイテムを追加する"]').click();
    }],
    ['アイテム詳細', async () => {
      await page.locator('[aria-label="クローゼットタブ"]').click();
      await page.waitForTimeout(400);
      await page.locator('main .grid > *').first().click();
    }],
    ['廃棄済み', async () => {
      await page.locator('[aria-label="設定タブ"]').click();
      await page.waitForTimeout(400);
      await page.getByText('廃棄済みアイテム', { exact: false }).first().click();
    }],
    ['AI相談室', async () => {
      await page.locator('[aria-label="クローゼットタブ"]').click();
      await page.waitForTimeout(300);
      await page.locator('[aria-label="AI相談室を開く"]').click();
    }],
  ];

  for (const [name, go] of SUBS) {
    try {
      // 戻れるときは戻ってからにする（サブ画面の入れ子で迷子にならないように）
      const back = page.locator('[aria-label="戻る"]');
      if (await back.count()) { await back.first().click(); await page.waitForTimeout(400); }
      await go();
      await page.waitForTimeout(900);
      report.screens.push({ name, ...await measureScreen(page) });
    } catch (e) {
      report.screens.push({ name, skipped: String(e).slice(0, 160) });
    }
  }

  // 元の画面に戻してから幅の確認へ
  try {
    const back = page.locator('[aria-label="戻る"]');
    if (await back.count()) await back.first().click();
    await page.locator('[aria-label="クローゼットタブ"]').click();
    await page.waitForTimeout(400);
  } catch { /* 戻れなくても幅の測定はできる */ }

  // §2-1 設計の下限：320×568 で横スクロールが出ないこと
  for (const [w, h] of [[320, 568], [375, 667]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    // 原因の候補は「いちばん外側」だけが返る（横スクロールの箱の中や fixed は数えない）
    const { overflow: o } = await page.evaluate(scanPage, { tapMinPx: TAP_MIN_PX });
    report.overflow[`${w}x${h}`] = {
      scrollWidth: o.scrollWidth, clientWidth: o.clientWidth,
      overflow: o.scrollWidth > o.clientWidth + 1, offenders: o.offenders,
    };
  }

  await browser.close();

  const totals = report.screens.reduce((a, s) => {
    a.contrast += s.contrast?.length || 0;
    a.tap += s.tap?.length || 0;
    a.position += s.position?.length || 0;
    return a;
  }, { contrast: 0, tap: 0, position: 0 });
  report.totals = totals;

  mkdirSync('tools/out', { recursive: true });
  writeFileSync('tools/out/measure.json', JSON.stringify(report, null, 2));

  console.log('==== GIGA v5 実測 ====');
  console.log('URL:', URL_ARG);
  console.log('コントラスト基準未満:', totals.contrast, '件');
  console.log('タップ44px未満     :', totals.tap, '件');
  console.log('位置指定が奪われた :', totals.position, '件');
  console.log('JS エラー          :', report.errors.length, '件');
  console.log('CSP 違反           :', report.csp.length, '件');
  console.log('読み込み失敗       :', report.failed.length, '件');
  console.log('SW 登録            :', report.pwa.swRegistered);
  console.log('初回の画面遷移     :', report.pwa.firstVisitNavigations, '回（1回なら正常）');
  for (const [k, v] of Object.entries(report.overflow)) {
    console.log(`横スクロール ${k}   :`, v.overflow ? `あり (${v.scrollWidth}px)` : 'なし');
  }
  for (const s of report.screens) {
    if (s.skipped) { console.log(`\n[${s.name}] スキップ: ${s.skipped}`); continue; }
    // 何も見ていないのに 0 件、を見分けるため、確かめた数も出す
    const basis = `（文字 ${s.checked.texts}・押せるもの ${s.checked.taps} を確認）`;
    if (!s.contrast.length && !s.tap.length && !s.position.length) { console.log(`\n[${s.name}] 0件${basis}`); continue; }
    console.log(`\n[${s.name}] contrast ${s.contrast.length} / tap ${s.tap.length} / position ${s.position.length}${basis}`);
    for (const p of s.position.slice(0, 8)) console.log(`   position: ${p.expected} のはずが ${p.actual} "${p.text}" ${p.cls}`);
    for (const c of s.contrast.slice(0, 12)) console.log(`   比 ${c.ratio} (要 ${c.need}) ${c.color} on ${c.bg} "${c.text}" ${c.selector}`);
    for (const t of s.tap.slice(0, 12)) console.log(`   ${t.w}x${t.h} "${t.label}" ${t.selector}`);
  }
  console.log('\n→ tools/out/measure.json');
}

main().catch((e) => { console.error(e); process.exit(1); });
