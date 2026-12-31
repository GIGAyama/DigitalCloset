#!/usr/bin/env node
/**
 * GIGA Standard v5 §2-13 CSP が本当に効いているかを確かめる。
 *
 * 「CSP違反 0件でした」だけでは、効いているのか何も見ていないのか区別できない。
 * わざと止まるはずのものを走らせて、実際に止まることを見る。
 *
 * 併せて、CSP を入れたせいで動かなくなっていないかも見る。
 * 入れた直後にアプリが起動しなくなる事故がいちばん多い（§2-13）。
 */
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, normalize, extname } from 'node:path';
import { reply } from './fake-forecast.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  const require = createRequire(import.meta.url);
  const root = require('node:child_process').execSync('npm root -g', { encoding: 'utf8' }).trim();
  ({ chromium } = await import(`${root}/playwright/index.mjs`));
}

// 本番と同じ「ドメイン直下」で配る。独自ドメイン digitalcloset.giga-school.com では
// アプリがドメイン直下に置かれるので、旧構成の '/DigitalCloset/' の下で配ると、
// 本番では 404 になるパスが測定環境でだけ通り、壊れていても「合格」と出る。
const BASE = '/';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
};

const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith(BASE)) { res.writeHead(404).end(); return; }
  p = p.slice(BASE.length) || 'index.html';
  const file = join('dist', normalize(p).replace(/^(\.\.[/\\])+/, ''));
  try {
    const t = statSync(file).isDirectory() ? join(file, 'index.html') : file;
    res.writeHead(200, { 'Content-Type': MIME[extname(t)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(t));
  } catch { res.writeHead(404).end('not found'); }
});
const URL_BASE = await new Promise((r) => server.listen(0, '127.0.0.1',
  () => r(`http://127.0.0.1:${server.address().port}${BASE}`)));

const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass }); console.log(`${pass ? '✅' : '❌'} ${name} … ${detail}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();

const violations = [];
const errors = [];
page.on('console', (m) => {
  const t = m.text();
  if (/Content Security Policy|Refused to/i.test(t)) violations.push(t);
  else if (m.type() === 'error') errors.push(t);
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL_BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

// --- 1. CSP がそもそも配られているか ---------------------------------------
const meta = await page.evaluate(() =>
  document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || null);
ok('CSP が配られている', !!meta && /script-src 'self'/.test(meta),
  meta ? "script-src 'self' を含む" : 'meta が無い');

// --- 2. frame-ancestors を meta に書いていないか（書いても無視され警告が出るだけ）
ok('frame-ancestors を meta に書いていない', !!meta && !/frame-ancestors/.test(meta),
  meta && /frame-ancestors/.test(meta) ? 'meta に書かれている（無視される）' : '書かれていない');

// --- 3. 'unsafe-inline' を script-src に足していないか ---------------------
const scriptSrc = (meta || '').match(/script-src([^;]*)/)?.[1] || '';
ok("script-src に 'unsafe-inline' が無い", !/unsafe-inline/.test(scriptSrc),
  scriptSrc.trim() || '(無し)');

// --- 4. 普通に起動しているか（CSP を入れて壊していないか）------------------
const booted = await page.evaluate(() =>
  !!document.querySelector('#root')?.children.length
  && document.body.innerText.includes('クローゼット'));
ok('CSP を入れた状態でアプリが起動する', booted && errors.length === 0,
  booted ? `画面が出ている / JS エラー ${errors.length} 件` : '起動していない');
ok('読み込み時の CSP 違反が 0 件', violations.length === 0,
  violations.length ? violations[0].slice(0, 120) : '0 件');

// --- 5. わざと止まるはずのものを走らせる -----------------------------------
// インラインの <script> は script-src 'self' では実行されない。
// これが動いてしまうなら、CSP は配られているだけで効いていない。
const inlineRan = await page.evaluate(() => {
  window.__cspInlineRan = false;
  const s = document.createElement('script');
  s.textContent = 'window.__cspInlineRan = true;';
  document.head.appendChild(s);
  return window.__cspInlineRan;
});
ok('インラインの <script> が止まる', inlineRan === false,
  inlineRan ? '動いてしまった（CSP が効いていない）' : '実行されなかった');

// 許していない外部から script を読ませる
const externalBlocked = await page.evaluate(() => new Promise((resolve) => {
  const s = document.createElement('script');
  // giga-lint-ignore-next-line — ここは「外部 CDN を読ませようとして、
  // CSP に止められること」を確かめる計測そのもの。止まらなければこの検査が落ちる。
  // この道具は開発時にしか動かず、配信物には入らない。
  s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js';
  s.onload = () => resolve(false);
  s.onerror = () => resolve(true);
  document.head.appendChild(s);
  setTimeout(() => resolve(true), 4000);
}));
ok('許していない CDN からの script が止まる', externalBlocked === true,
  externalBlocked ? '読み込まれなかった' : '読み込まれてしまった');

// --- 6. 許していない宛先へは出ないこと ---------------------------------------
// AI は端末の中で動くので、許している外の宛先は、天気予報の api.open-meteo.com だけ。
// 前の版で使っていた宛先へ送ろうとして、止まることを見る。
const strayBlocked = await page.evaluate(() =>
  fetch('https://generativelanguage.googleapis.com/').then(() => false, () => true));
ok('外の宛先への通信が止まる',
  strayBlocked && violations.some((v) => /generativelanguage/.test(v)),
  strayBlocked ? '送られなかった' : '送られてしまった');

// --- 7. 天気予報に送るのは、都市の位置だけ ------------------------------------
// CSP は宛先しか見ない。許した宛先へ何が出ていくかは、都市を選ぶところまで動かして、ここで見る。
// まっさらな状態から始め、外への通信をぜんぶ控える。本物へは送らず、作りものの予報を返す。
const fresh = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
const sent = [];
await fresh.route((url) => url.origin !== new URL(URL_BASE).origin, async (route) => {
  const req = route.request();
  sent.push({ url: new URL(req.url()), method: req.method(), body: req.postData(), headers: await req.allHeaders() });
  await route.fulfill(reply());
});
const app = await fresh.newPage();
await app.goto(URL_BASE, { waitUntil: 'networkidle' });
await app.getByRole('button', { name: '設定タブ' }).click();
await app.getByRole('button', { name: '都市を選ぶ' }).click();
await app.getByLabel('都道府県').selectOption('東京都');
await app.getByLabel('市区町村').selectOption('新宿区');
await app.waitForTimeout(1500);
ok('都市を選ぶまで、外へは何も送らない', sent.length === 0, sent.length ? sent[0].url.href.slice(0, 120) : '0 件');

await app.getByRole('button', { name: 'この都市にする' }).click();
const shown = await app.getByText('最高').first().waitFor({ timeout: 8000 }).then(() => true, () => false);
await app.waitForTimeout(1500);
const FIXED = ['daily', 'forecast_days', 'hourly', 'timezone', 'wind_speed_unit'];   // どの端末でも同じ値
const stray = sent.flatMap(({ url, method, body, headers }) => [
  url.origin !== 'https://api.open-meteo.com' && `宛先 ${url.origin}`,
  method !== 'GET' && method, body && '本文',
  ...['cookie', 'referer', 'authorization'].filter((h) => headers[h]),
  ...[...url.searchParams.keys()].filter((k) => ![...FIXED, 'latitude', 'longitude'].includes(k)),
  ...['latitude', 'longitude'].filter((k) => !/^-?\d+(\.\d{1,2})?$/.test(url.searchParams.get(k) || '')).map((k) => `${k} が細かすぎる`),
].filter(Boolean));
ok('天気予報へ送るのは、都市の位置だけ', sent.length === 1 && stray.length === 0,
  stray.length || sent.length !== 1 ? `${sent.length} 件 ${stray.join('・')}` : `1 件。緯度 ${sent[0].url.searchParams.get('latitude')}・経度 ${sent[0].url.searchParams.get('longitude')} と、決まった条件だけ`);
ok('受け取った予報が画面に出る', shown, shown ? '最高・最低気温が出た' : '出なかった（CSP で止まっていないか）');

await browser.close();
await new Promise((r) => server.close(r));

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 項目が通りました。`);
process.exit(failed.length ? 1 : 0);
