#!/usr/bin/env node
/**
 * 品質ゲートそのものを検査する（GIGA Standard v5 §P4）。
 *
 * 「0件でした」だけでは、検査が動いているのか何も見ていないのか区別できない。
 * わざと壊した複製を作り、狙った検査が「ちゃんと落ちる」ことを確かめる。
 *
 * この確認をしたおかげで、実際に検査側の不具合が見つかっている:
 *   - D14（拡大禁止）が index.html の「user-scalable=no と書かない」という
 *     注意書きに反応して落ちていた。判定前に HTML コメントを落として直した。
 *   - E5（キャッシュ全削除）を「消す式」の正規表現で追うと
 *     (k) => caches.delete(k) を見落とす。「startsWith で絞る式が在るか」を見る形に直した。
 *
 *   npm run verify-gate
 */
import { mkdtempSync, cpSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = process.cwd();
const TMP = mkdtempSync(join(tmpdir(), 'giga-gate-'));

// 検査に要るものだけ複製する。node_modules と .git は要らない。
// CNAME も写すこと。E1_MANIFEST_PATHS は「CNAME があるか」で正しい値が変わるため、
// 写し忘れると独自ドメイン側の判定がまるごと検査されない。
for (const p of ['index.html', 'src', 'public', 'scripts', 'tools', 'LICENSE', 'CNAME',
  '.gitignore', '.github', 'quality.config.json', 'README.md', 'MANUAL.md', 'AUDIT.md']) {
  if (existsSync(join(ROOT, p))) cpSync(join(ROOT, p), join(TMP, p), { recursive: true });
}

const { runGigaChecks } = await import(`file://${join(TMP, 'scripts/lib/giga-v5-checks.mjs')}`);
const { runLocalChecks } = await import(`file://${join(TMP, 'scripts/lib/local-checks.mjs')}`);

// 正本は (root, config) を、ローカルは (cfg) を取る。呼び分けたうえで
// 1つの一覧にまとめる。id だけ見れば済むよう ok/skipped もそろえる。
const runAll = (dir, cfg) => [
  ...runGigaChecks(dir, cfg.standard).map((r) => ({ id: r.id, ok: r.ok || !!r.skipped })),
  ...runLocalChecks(cfg).map((r) => ({ id: r.id, ok: r.ok })),
];
const cfg = JSON.parse(readFileSync(join(ROOT, 'quality.config.json'), 'utf8'));

/**
 * 壊し方の一覧。
 * expect には「その壊し方で落ちてほしい検査の id」を書く。
 */
const CASES = [
  { id: 'A_LICENSE', file: 'LICENSE', how: 'LICENSE を消す', mutate: null },
  { id: 'A_DEPENDABOT', file: '.github/dependabot.yml', how: 'dependabot.yml を消す', mutate: null },
  { id: 'A_CI_ON_PR', file: '.github/workflows/ci.yml', how: 'CI から pull_request を外す',
    mutate: (s) => s.replace(/^\s*pull_request:\s*$/m, '') },
  { id: 'A_DOCS', file: 'MANUAL.md', how: 'MANUAL.md を消す', mutate: null },

  { id: 'B_CSP', file: 'index.html', how: 'CSP の meta を丸ごと外す',
    mutate: (s) => s.replace(/<meta http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '') },
  { id: 'B_CSP', file: 'index.html', how: "script-src に 'unsafe-inline' を足す",
    mutate: (s) => s.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';") },
  { id: 'B_CSP', file: 'index.html', how: 'frame-ancestors を meta に書く',
    mutate: (s) => s.replace("script-src 'self';", "frame-ancestors 'none';\n    script-src 'self';") },
  { id: 'B_NO_SECRETS', file: 'src/db.js', how: 'API キーらしき文字列を直書きする',
    mutate: (s) => s.replace('const MAIN = {', "const LEAKED = 'AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r';\nconst MAIN = {") },
  { id: 'B_NO_CDN_CODE', file: 'index.html', how: 'ブラウザ内 Babel を CDN から読ませる',
    mutate: (s) => s.replace('</head>', '  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>\n</head>') },
  { id: 'C_NO_POSTMESSAGE_STAR', file: 'src/App.jsx', how: "postMessage の宛先を '*' にする",
    mutate: (s) => s.replace('export default function App', "function leak(w){ w.postMessage({a:1}, '*'); }\nexport default function App") },

  { id: 'C_PAGEHIDE', file: 'src/ui/useDraft.js', how: 'pagehide の登録を外す',
    mutate: (s) => s.replace("window.addEventListener('pagehide', flush);", '') },
  { id: 'C_NO_LS_CLEAR', file: 'src/closet.jsx', how: 'localStorage.clear() を使う',
    mutate: (s) => s.replace('const showToast =', 'const wipe = () => { localStorage.clear(); };\n  const showToast =') },

  { id: 'D_VIEWPORT', file: 'index.html', how: 'viewport から viewport-fit=cover を外す',
    mutate: (s) => s.replace(', viewport-fit=cover', '') },
  { id: 'D_VIEWPORT', file: 'index.html', how: '拡大を禁止する（注意書きではなく実際の指定として）',
    mutate: (s) => s.replace('content="width=device-width, initial-scale=1.0, viewport-fit=cover"',
      'content="width=device-width, initial-scale=1.0, user-scalable=no, viewport-fit=cover"') },
  // ⚠️ 正本は「前後250文字に 100dvh があれば、古いブラウザ向けのひかえ」と見る。
  //    dvh のすぐ隣に 100vh を足す壊し方では落ちない（それは正しい書き方だから）。
  //    ひかえの無い 100vh を、dvh から離れた場所に足す。
  { id: 'D_DVH', file: 'src/index.css', how: 'ひかえ無しの 100vh を離れた場所に足す',
    mutate: (s) => s + '\n.__probe { height: 100vh; }\n' },
  { id: 'D_SAFE_AREA', file: 'src/index.css', how: 'safe-area-inset をすべて外す',
    mutate: (s) => s.replace(/env\(safe-area-inset-[a-z]+, 0px\)/g, '0px') },
  { id: 'D_FLUID_TYPE', file: 'src/index.css', how: 'clamp() をやめて固定 px にする',
    mutate: (s) => s.replace(/clamp\([^)]*\)/g, '16px') },
  { id: 'F_IMG_DIMENSIONS', file: 'src/ui/index.jsx', how: '<img> から width/height を外す',
    mutate: (s) => s.replace('width={width} height={height} loading="lazy"', 'loading="lazy"') },
  { id: 'D_REDUCED_MOTION', file: 'src/index.css', how: 'reduced-motion を .01ms ではなく 0 にする',
    mutate: (s) => s.replace('animation-duration: .01ms !important;', 'animation-duration: 0s !important;') },
  { id: 'D_FORCED_COLORS', file: 'src/index.css', how: 'forced-colors 対応を消す',
    mutate: (s) => s.replace('@media (forced-colors: active)', '@media (min-width: 99999px)') },
  { id: 'D9_TAP_HELPER', file: 'src/index.css', how: '.tap-44 の当たり判定を消す',
    mutate: (s) => s.replace('min-width: 44px; min-height: 44px;', 'min-width: 20px; min-height: 20px;') },

  // "./" は独自ドメインでの正しい値なので、もう壊れた形ではない。
  // いまの壊れ方は、サブドメイン直下で配信するのにリポジトリ名の絶対パスが残っていること。
  { id: 'E_MANIFEST_ID', file: 'public/manifest.webmanifest', how: 'id/scope/start_url をリポジトリ名の絶対パスに戻す',
    mutate: (s) => s.replace(/"\.\/"/g, '"/DigitalCloset/"') },
  { id: 'E_ICONS', file: 'index.html', how: '透明を含む icon-192 を apple-touch-icon に流用する',
    mutate: (s) => s.replace('icons/apple-touch-icon.png', 'icons/icon-192.png') },
  // 正本の E_INSTALL_HOOK は「<head> で合図を受けているか」を見る。
  // ファイルを消しても index.html は変わらないので、読み込みの行を外す。
  // ファイルそのものの有無は E3b_INSTALL_HOOK_FILE（ローカル）が見る。
  { id: 'E_INSTALL_HOOK', file: 'index.html', how: 'install-hook.js の読み込みを外す',
    mutate: (s) => s.replace(/\s*<script src="\.\/install-hook\.js"><\/script>/, '') },
  { id: 'E3b_INSTALL_HOOK_FILE', file: 'public/install-hook.js', how: 'install-hook.js を消す', mutate: null },
  { id: 'E_SW_CACHE_SCOPE', file: 'public/sw.js',
    how: 'caches.keys() を全部消す形にする（アロー関数で書いて正規表現から隠す）',
    mutate: (s) => s.replace(
      /const keys = await caches\.keys\(\);[\s\S]*?\.map\(\(k\) => caches\.delete\(k\)\)\);/,
      'const keys = await caches.keys();\n  await Promise.all(keys.map((k) => caches.delete(k)));') },
  { id: 'E_SW_NO_LOCALSTORAGE', file: 'public/sw.js', how: 'sw.js から localStorage を触る',
    mutate: (s) => s.replace("if (e.data && e.data.type === 'SKIP_WAITING')",
      "self.localStorage;\n  if (e.data && e.data.type === 'SKIP_WAITING')") },
  { id: 'E_SW_NO_SKIP_WAITING_ON_INSTALL', file: 'public/sw.js', how: 'install の中で skipWaiting() する',
    mutate: (s) => s.replace('  // ここでは skipWaiting しない。', '  self.skipWaiting();\n  // ここでは skipWaiting しない。') },
  { id: 'E_SW_REGISTER_READYSTATE', file: 'src/pwa.js', how: 'readyState の分岐を外して load だけ待つ',
    mutate: (s) => s.replace(/if \(document\.readyState === 'complete'\) start\(\);\s*\n\s*else /, '') },
  // ⚠️ 正本は「reload の手前に return があるか」も見はりと数える。
  //    reloading だけ残す壊し方では return が残るので落ちない。丸ごと外す。
  { id: 'E_SW_UPDATE_PROMPT', file: 'src/pwa.js', how: 'controllerchange を見はり無しで受ける',
    mutate: (s) => s.replace('if (!userAskedUpdate || reloading) return;\n    reloading = true;', '') },
  { id: 'E_OFFLINE_HTML', file: 'public/offline.html', how: 'offline.html に JavaScript を足す',
    mutate: (s) => s.replace('</body>', '<script>console.log(1)</script>\n</body>') },
  { id: 'E_404_LINKS', file: 'public/404.html', how: '404.html の行き先を「./」にする',
    mutate: (s) => s.replace('href="/"', 'href="./"') },
  { id: 'E_SW_VERSION_GENERATED', file: 'public/sw.js', how: 'APP_VERSION を手書きに戻す',
    mutate: (s) => s.replace("const APP_VERSION = 'dev'; /* __APP_VERSION__ */", "const APP_VERSION = 'v1';") },

  { id: 'F2_MODAL_A11Y', file: 'src/ui/index.jsx', how: 'モーダルから Esc の処理を外す',
    mutate: (s) => s.replace("if (e.key === 'Escape')", 'if (false)') },
  { id: 'F2_MODAL_A11Y', file: 'src/ui/index.jsx', how: 'モーダルから aria-modal を外す',
    mutate: (s) => s.replace("'aria-modal': 'true', ", '') },
  { id: 'D_RT_COLOR', file: 'src/index.css', how: 'rt の色を決め打ちする',
    mutate: (s) => s + '\nrt { color: #666; }\n' },
  { id: 'F_IMG_SIZE', file: 'public/favicon.png', how: 'favicon を 30KB 超にする',
    mutate: () => Buffer.alloc(40 * 1024, 1), binary: true },
];

const originals = new Map();
const readTmp = (f) => readFileSync(join(TMP, f));
const restore = (f) => { if (originals.has(f)) writeFileSync(join(TMP, f), originals.get(f)); };

let pass = 0;
const problems = [];

console.log(`検査そのものを ${CASES.length} 通りの壊し方で確かめます。\n`);

for (const c of CASES) {
  const target = join(TMP, c.file);
  if (!originals.has(c.file) && existsSync(target)) originals.set(c.file, readTmp(c.file));

  // 壊す
  if (c.mutate === null) {
    rmSync(target, { recursive: true, force: true });
  } else if (c.binary) {
    writeFileSync(target, c.mutate());
  } else {
    const before = readFileSync(target, 'utf8');
    const after = c.mutate(before);
    if (after === before) {
      problems.push(`⚠️  ${c.id.padEnd(32)} 壊し方が当たっていない（元の文字列が見つからない）: ${c.how}`);
      restore(c.file);
      continue;
    }
    writeFileSync(target, after);
  }

  // 壊した状態で検査を走らせる
  process.chdir(TMP);
  const results = runAll('.', cfg);
  process.chdir(ROOT);

  const hit = results.find((r) => r.id === c.id);
  if (!hit) {
    problems.push(`❌ ${c.id.padEnd(32)} そんな id の検査が無い`);
  } else if (hit.ok) {
    problems.push(`❌ ${c.id.padEnd(32)} 壊したのに通ってしまう … ${c.how}`);
  } else {
    pass++;
    console.log(`  ✅ ${c.id.padEnd(32)} ${c.how} → ちゃんと落ちた`);
  }

  // 直す
  if (c.mutate === null || c.binary) {
    if (originals.has(c.file)) writeFileSync(target, originals.get(c.file));
  } else {
    restore(c.file);
  }
}

// 壊していない状態では全部通ること（直し忘れの検出も兼ねる）
process.chdir(TMP);
const clean = runAll('.', cfg).filter((r) => !r.ok);
process.chdir(ROOT);
if (clean.length) {
  problems.push(`❌ 壊していない状態で落ちている: ${clean.map((r) => r.id).join(', ')}`);
} else {
  console.log('\n  ✅ 壊していない状態では全項目が通る');
}

rmSync(TMP, { recursive: true, force: true });

console.log(`\n${pass}/${CASES.length} の壊し方で、狙った検査が落ちました。`);
if (problems.length) {
  console.log('\n' + problems.join('\n'));
  console.log('\n❌ 検査そのものに穴があります。');
  process.exit(1);
}
console.log('✅ 品質ゲートは実際に働いています。');
