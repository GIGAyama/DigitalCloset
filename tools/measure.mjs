#!/usr/bin/env node
/**
 * GIGA Standard v5 §7 実測ツール
 *
 * 「読むだけでは分からない」ものを実ブラウザで測る。
 *   - コントラスト比（§2-8）            ┐
 *   - タップ領域 44px（§2-9）            ├ 艦隊共通の scanPage（.claude/skills/giga-measure）
 *   - 横へのはみ出し（§2-1）            ┘
 *   - 位置指定が奪われていないか、貼りつく帯がずれて中身に重なっていないか（このアプリ固有）
 *   - JS エラー / CSP 違反 / 読み込み失敗（§2-13）
 *   - Service Worker の登録・初回リロード（§3-6, §7-5）
 *
 * すべての画面を、3 つの大きさで開いて測る。1 件でも見つかれば、終わりの番号は 1 になる。
 *
 * 使い方: node tools/measure.mjs [--url http://localhost:4173/]
 * （先に npm run build と npx vite preview で dist/ を 4173 番に出しておく）
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { scanPage } from '../.claude/skills/giga-measure/scripts/inpage.mjs';
import { PLACE, reply } from './fake-forecast.mjs';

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
      // 「広い画面では貼りつけない」（xl:static）のように、幅ごとにわざと変えているものは、奪われたのではない
      if (new RegExp('(^|\\s)[^\\s]+:!?' + cs.position + '(\\s|$)').test(cls)) continue;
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

// ---------------------------------------------------------------------------
// 上に貼りつく帯が、まだ送っていないうちから、本来の場所より下へずれていないか。
// ずれると、下の写真やボタンに重なって隠す。色も大きさも正常なので、ほかの計測では見つからない
// （2026-12-31 に、パソコンの「コーデを作る」で実際に起きた）。
// 貼りつけるのを一度やめて、場所が変わらなければ正常。
// ⚠️ ページの中で走るので、この関数の外にあるものを参照しないこと。
// ---------------------------------------------------------------------------
function scanShifts() {
  const out = [];
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'sticky' || cs.top === 'auto') continue;
    let box = el.parentElement;
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (!box || box.scrollTop > 0) continue;
    const at = el.getBoundingClientRect().top;
    const before = el.getAttribute('style');
    for (const [k, v] of [['position', 'relative'], ['top', '0'], ['bottom', 'auto']]) el.style.setProperty(k, v, 'important');
    const moved = Math.round(at - el.getBoundingClientRect().top);
    if (before === null) el.removeAttribute('style'); else el.setAttribute('style', before);
    if (Math.abs(moved) > 1) {
      out.push({
        expected: '元の場所', actual: `${moved}px ずれた所`,
        cls: String(el.className).slice(0, 100),
        text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
      });
    }
  }
  return out;
}

// 1 画面ぶんを測り、これまでの報告の形（contrast / tap / position）へ写す。
// checked は「0 件」を信じないための数。何も見ていないのに 0 件、を見分ける。
async function measureScreen(page) {
  const r = await page.evaluate(scanPage, { tapMinPx: TAP_MIN_PX });
  const position = [...await page.evaluate(scanPositions), ...await page.evaluate(scanShifts)];
  return {
    contrast: r.contrast.map((c) => ({
      text: c.text, color: c.color, bg: c.background, ratio: c.ratio, need: c.required,
      fontSize: c.fontSizePx, selector: c.selector,
    })),
    tap: r.taps.map((t) => ({ label: t.label, w: t.width, h: t.height, selector: t.selector })),
    // 原因の候補は「いちばん外側」だけが返る（横に送る箱の中や、画面に固定したものは数えない）
    wide: r.overflow.scrollWidth > r.overflow.clientWidth + 1 ? [r.overflow] : [],
    position,
    checked: { ...r.checked, imageBackgrounds: r.skipped.imageBackgrounds, textChars: r.textChars },
  };
}

// ---------------------------------------------------------------------------
// 見本データ。何も入っていないと、一覧・詳細・集計が「まだありません」しか出ず、
// いちばん面積の広い画面を測れない。画面ごとの分かれ道（読みとり待ち・着る予定・
// 考え中のもの・値段の無い服）も、ここに 1 つずつ入れておく。
// ⚠️ ページの中で走るので、この関数の外にあるものを参照しないこと。
// ---------------------------------------------------------------------------
async function seed() {
  const DAY = 86400000;
  const now = Date.now();
  const day = (n) => { const d = new Date(now + n * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // 写真の代わりの、色を塗っただけの四角。写真の上に重ねた文字やボタンを、明るい写真でも暗い写真でも測る。
  const photo = (color) => {
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 80, 80);
    return c.toDataURL('image/jpeg', 0.7);
  };
  const rows = [
    ['白いオックスフォードシャツ', 'トップス', 'ホワイト', '#f5f5f5', 5990], ['黒いデニムパンツ', 'ボトムス', 'ブラック', '#1b1b1d', 7990],
    ['ネイビーのテーラードジャケット', 'アウター', 'ネイビー', '#1f2a44', 19800], ['グレーのニット', 'トップス', 'グレー', '#8f949b', null],
    ['ブラウンのブーツ', '靴', 'ブラウン', '#6b4a2f', 12800], ['ベージュのスラックス', 'ボトムス', 'ベージュ', '#d8c7a6', 6990],
    ['赤いカーディガン', 'トップス', 'レッド', '#b3202c', 4990], ['読みとり待ちの服', '', '', '#7aa35a', null], ['確かめ待ちの服', 'トップス', 'グリーン', '#2f6b46', null],
  ];
  const items = rows.map(([name, category, color, paint, price], i) => ({
    id: `seed-${i}`, name, category, color, price, imageUrl: photo(paint), brand: i % 2 ? '' : 'テストブランド', size: i % 3 ? '' : 'M', material: i ? '' : '綿100%',
    memo: i ? '' : '実測用の見本データ', coordinate: i ? '' : 'グレーやネイビーと合わせやすい色です。', advice: i ? '' : 'ネットに入れて洗います。', seasons: ['春', '夏', '秋', '冬'].slice(i % 2), purchaseYear: i === 3 ? '' : '2024',
    favorite: i === 0, place: i === 5 ? '洗濯中' : '', wornBefore: i === 0 ? 20 : 0, createdAt: now - (200 + i) * DAY, updatedAt: now - i * DAY,
    disposedAt: i === 4 ? now - 20 * DAY : null, disposedHow: i === 4 ? '譲った' : '', todo: i === 7 ? 'read' : i === 8 ? 'check' : '',
  }));
  const wearLogs = [0, -1, -2, -9, -40, -70, 1].map((n, i) => ({ id: `seedlog-${i}`, itemId: `seed-${i % 3}`, date: day(n), createdAt: now }));
  const coords = [{ id: 'seedcoord-0', itemIds: ['seed-0', 'seed-1', 'seed-2'], rating: 4, name: '仕事の日', reason: '見本', memo: '', createdAt: now - 3 * DAY }];
  const notes = [{ date: day(0), events: ['懇談会'], feel: 'ok', memo: '見本のひとこと', updatedAt: now }];
  const wishes = [
    { id: 'seedwish-0', imageUrl: photo('#30405c'), name: 'ウールのコート', price: 24800, note: '', answer: '', state: 'thinking', createdAt: now - 9 * DAY, askAt: now - DAY, closedAt: 0, updatedAt: now },
    { id: 'seedwish-1', imageUrl: photo('#e9e3d8'), name: 'トートバッグ', price: 9900, note: '', answer: '', state: 'skipped', createdAt: now - 30 * DAY, askAt: 0, closedAt: now - 20 * DAY, updatedAt: now },
  ];
  const photos = [{ id: 'seedphoto-0', itemId: 'seed-0', imageUrl: photo('#dddddd'), createdAt: now }];
  const put = async (name, stores) => {
    const db = await new Promise((ok, ng) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
    const tx = db.transaction(Object.keys(stores), 'readwrite');
    for (const [store, list] of Object.entries(stores)) list.forEach((v) => tx.objectStore(store).put(v));
    await new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); });
    db.close();
  };
  await put('GigaClosetDB', { items, wear_logs: wearLogs, coordinates: coords });
  await put('GigaClosetMore', { item_photos: photos, day_notes: notes, wishes });
}

/** きょうとあしたの記録を消して、着る服がまだ決まっていない日にする。記録があると、その日のおすすめは出ない。 */
async function undress() {
  const db = await new Promise((ok, ng) => { const r = indexedDB.open('GigaClosetDB'); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
  const tx = db.transaction('wear_logs', 'readwrite');
  for (const id of ['seedlog-0', 'seedlog-6']) tx.objectStore('wear_logs').delete(id);
  await new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); });
  db.close();
}

// ---------------------------------------------------------------------------
// 測る画面。[画面の題, 行き先]。行き先は、履歴に入れる形（src/nav.jsx の route）で書く。
//
// ⚠️ ボタンの文字をたどって開かないこと。文字を直しただけで開けなくなり、
//    「測っていない画面」が、報告の上では「0 件」と同じ顔をして並ぶ。
//    ここでは、開いたあとに画面の題（main の aria-label）も見て、ちがえば「測れなかった」とする。
// ---------------------------------------------------------------------------
const SCREENS = [
  ['デジタルワードローブ', { tab: 'closet' }],
  ['コーデ', { tab: 'coord' }],
  ['カレンダー', { tab: 'calendar' }],
  ['ダッシュボード', { tab: 'stats' }],
  ['設定', { tab: 'settings' }],
  ['アイテムの詳細', { view: 'detail', id: 'seed-0' }],
  ['アイテムの詳細', { view: 'detail', id: 'seed-4' }, '手放した服'],
  ['アイテムの編集', { view: 'edit', id: 'seed-0' }],
  ['アイテムを追加', { view: 'add' }],
  ['コーデを作る', { tab: 'coord', view: 'coordEdit' }],
  ['コーデを直す', { tab: 'coord', view: 'coordEdit', id: 'seedcoord-0' }],
  ['AIスタイリスト', { tab: 'coord', view: 'stylist', base: 'seed-0' }],
  ['AI相談室', { view: 'chat' }],
  ['手放した服', { tab: 'settings', view: 'disposed' }],
  ['考え中の服', { tab: 'settings', view: 'wishes' }],
  ['登録した服を確かめる', { view: 'check' }],
  ['まとめて入れる', { tab: 'stats', view: 'fill' }],
];
// 着る服がまだ決まっていない日に、おすすめの出る画面。[画面の題, 行き先, 出ているはずのもの]
// あとから出てくるものなので、出たことを確かめてから測る。出なければ「測れなかった」になる。
const PICKS = [
  ['デジタルワードローブ', { tab: 'closet' }, '[data-nav="pick-0"]'],
  ['コーデ', { tab: 'coord' }, '[role="group"][aria-label^="案1"]'],
];
// 320×568 は設計の下限、375×667 はいちばん多い形、1366×768 は学校の Chromebook。
const SIZES = [[1366, 768], [375, 667], [320, 568]];
const FORECAST = /^https:\/\/api\.open-meteo\.com\//;

/** 画面へ直接行く。いまの履歴に行き先を書いて、読みこみ直す。 */
async function openScreen(page, title, route) {
  await page.evaluate((r) => history.replaceState({ closet: { i: 1, layer: 0, home: 0, route: { tab: 'closet', view: 'main', ...r } } }, ''), route);
  await page.reload();
  await page.waitForFunction((t) => { const m = document.querySelector('main'); return m?.getAttribute('aria-label') === t && !m.querySelector('.animate-spin'); }, title, { timeout: 8000 });
  // 出てくる動きが終わるのを待つ。途中だと、うすい色で測ってしまう。
  // 決まった時間だけ待つと、端末がいそがしいときに足りない。回り続けるもの（読みこみ中の輪）は待たない。
  await page.waitForTimeout(200);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  await page.waitForTimeout(100);
}

/** ある 1 つの大きさで、ぜんぶの画面を測る。入れ物（保存場所）も分けるので、同時に走らせてよい。 */
async function walk(browser, [width, height], report) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  // 天気予報は、本物へは取りに行かない。
  let blocked = false;
  await ctx.route(FORECAST, (route) => (blocked ? route.abort() : route.fulfill(reply())));
  let loads = 0;
  // framenavigated は数えない。履歴の書きかえ（画面の行き来）でも起きるので、読みこみ直しと見分けられない。
  page.on('load', () => { loads++; });
  page.on('pageerror', (e) => report.errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => {
    const t = m.text();
    if (/Content Security Policy|Refused to/i.test(t)) report.csp.push(t.slice(0, 300));
    else if (blocked && FORECAST.test(m.location().url)) return;   // わざと止めている
    else if (m.type() === 'error') report.errors.push(t.slice(0, 300));
  });
  page.on('requestfailed', (r) => { if (!blocked || !FORECAST.test(r.url())) report.failed.push(r.url().slice(0, 160) + ' :: ' + (r.failure()?.errorText || '')); });

  await page.goto(URL_ARG, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  // §7-5：まっさらな状態で1回開き、読みこみの回数を数える。1回なら正常。
  const pwa = { firstVisitLoads: loads, swRegistered: await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'no-api';
    const r = await navigator.serviceWorker.getRegistration();
    return r ? (r.active ? 'active' : r.installing ? 'installing' : 'waiting') : false;
  }) };

  const screens = [];
  // look … 画面を開いたあと、測る前にすること（窓を開く、出てくるものを待つ）
  const measure = async (title, route, note, look) => {
    const name = `${title}${note ? `（${note}）` : ''} ${width}×${height}`;
    try {
      await openScreen(page, title, route);
      await look?.();
      screens.push({ name, ...await measureScreen(page) });
    } catch (e) {
      screens.push({ name, skipped: String(e).slice(0, 160) });
    }
  };
  // はじめて開いたとき（何も入っていない）の一覧も測ってから、見本を入れる。
  await measure('デジタルワードローブ', { tab: 'closet' }, 'まだ何も無いとき');
  await page.evaluate(seed);
  for (const [title, route, note] of SCREENS) await measure(title, route, note);

  await page.evaluate(undress);
  const picks = async (note) => { for (const [title, route, has] of PICKS) await measure(title, route, note, () => page.locator(has).waitFor({ timeout: 8000 })); };
  const remember = (name, value) => page.evaluate(([k, v]) => { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); }, [`giga_closet_${name}`, value]);
  await picks('おすすめ・都市を選ぶ前');
  await remember('place', PLACE);
  await picks('おすすめ・天気予報つき');
  await measure('設定', { tab: 'settings' }, '都市を選ぶ窓', async () => {
    await page.locator('[data-nav="place"]').click();
    await page.locator('[role="dialog"] option', { hasText: PLACE.name }).waitFor({ state: 'attached', timeout: 8000 });
    await page.waitForTimeout(400);
  });
  // 学校や職場の回線では、知らない宛先が止められていることが多い。
  blocked = true;
  await remember('forecast', null);
  await picks('おすすめ・予報を取れないとき');
  await ctx.close();
  return { pwa, screens };
}

async function main() {
  const browser = await chromium.launch();
  const report = { url: URL_ARG, screens: [], errors: [], csp: [], failed: [], pwa: {} };
  const walked = await Promise.all(SIZES.map((size) => walk(browser, size, report)));
  report.pwa = walked[0].pwa;
  report.screens = walked.flatMap((w) => w.screens);
  await browser.close();

  const sum = (k) => report.screens.reduce((n, x) => n + (x[k]?.length || 0), 0);
  const totals = { contrast: sum('contrast'), tap: sum('tap'), wide: sum('wide'), position: sum('position'), skipped: report.screens.filter((x) => x.skipped).length };
  report.totals = totals;

  mkdirSync('tools/out', { recursive: true });
  writeFileSync('tools/out/measure.json', JSON.stringify(report, null, 2));

  console.log('==== GIGA v5 実測 ====');
  console.log('URL:', URL_ARG);
  console.log('コントラスト基準未満:', totals.contrast, '件');
  console.log('タップ44px未満     :', totals.tap, '件');
  console.log('横へのはみ出し     :', totals.wide, '件');
  console.log('位置のまちがい     :', totals.position, '件');
  console.log('JS エラー          :', report.errors.length, '件');
  console.log('CSP 違反           :', report.csp.length, '件');
  console.log('読み込み失敗       :', report.failed.length, '件');
  console.log('SW 登録            :', report.pwa.swRegistered);
  console.log('初回の読みこみ     :', report.pwa.firstVisitLoads, '回（1回なら正常）');
  console.log('測れなかった画面   :', totals.skipped, '件（1 件でもあれば、合格ではない）');
  for (const s of report.screens) {
    if (s.skipped) { console.log(`\n[${s.name}] 測れなかった: ${s.skipped}`); continue; }
    // 何も見ていないのに 0 件、を見分けるため、確かめた数も出す
    const basis = `（文字 ${s.checked.texts}・押せるもの ${s.checked.taps} を確認）`;
    if (!s.contrast.length && !s.tap.length && !s.position.length && !s.wide.length) { console.log(`[${s.name}] 0件${basis}`); continue; }
    console.log(`\n[${s.name}] contrast ${s.contrast.length} / tap ${s.tap.length} / position ${s.position.length}${basis}`);
    for (const o of s.wide) console.log(`   横へのはみ出し ${o.scrollWidth} > ${o.clientWidth} ${JSON.stringify(o.offenders).slice(0, 200)}`);
    for (const p of s.position.slice(0, 8)) console.log(`   position: ${p.expected} のはずが ${p.actual} "${p.text}" ${p.cls}`);
    for (const c of s.contrast.slice(0, 12)) console.log(`   比 ${c.ratio} (要 ${c.need}) ${c.color} on ${c.bg} "${c.text}" ${c.selector}`);
    for (const t of s.tap.slice(0, 12)) console.log(`   ${t.w}x${t.h} "${t.label}" ${t.selector}`);
  }
  for (const e of [...report.errors, ...report.csp, ...report.failed].slice(0, 20)) console.log('   ', e);
  console.log('\n→ tools/out/measure.json');
  if (Object.values(totals).some(Boolean) || report.errors.length || report.csp.length || report.failed.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
