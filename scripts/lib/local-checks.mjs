/**
 * このリポジトリだけの検査。
 *
 * 共通の検査は正本（GIGAyama.github.io/standards/lib/giga-v5-checks.mjs）が
 * 受け持つ。ここに残すのは、正本に対応するものが無いものだけである。
 *
 * 移行のとき（2026-08-22）に、フォーク 40 件を正本 38 件へ1つずつ突き合わせた。
 * 名前が変わっただけのものと、正本では1つにまとまったもの（B1b/B1c → B_CSP、
 * D14 → D_VIEWPORT、P_*_SIZE → F_IMG_SIZE、E2b → E_ICONS、
 * E7b → E_SW_UPDATE_PROMPT）を除くと、行き先が無いのは下の 2 件だけだった。
 * dist を見る 4 件は正本の守備範囲の外なので、あわせてここに置く。
 *
 * ⚠️ 検査そのものが壊れていないかは scripts/verify-gate.mjs が確かめる。
 *    「0件でした」だけでは、効いているのか何も見ていないのか区別できない。
 */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

/** 判定の前にコメントを落とす。
 *  「localStorage は操作しない」という注意書きに検査が反応する誤検知を防ぐ。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')          // ブロックコメント
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')      // 行コメント（URL の // は残す）
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ');     // JSX のコメント
}

const walk = (dir, out = []) => {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

/** 読めば分かるもの。正本に行き先が無かった 2 件。 */
export function runLocalChecks(cfg) {
  const out = [];
  const add = (id, ok, message) => out.push({ id, ok, message, severity: 'error' });

  const srcFiles = walk('src');
  const css = stripComments(
    srcFiles.filter((p) => extname(p) === '.css')
      .map((p) => readFileSync(p, 'utf8')).join('\n'));

  // 指の当たる面を 44px まで広げる下じき。見た目を変えずに当たり判定だけ
  // 広げたいので、要素そのものではなく疑似要素で用意する決まりにしている。
  add('D9_TAP_HELPER', /\.tap-44::after/.test(css) && /min-width:\s*44px/.test(css),
    'タップ領域を広げる .tap-44 が疑似要素で用意されていること');

  // モーダルは、開いている間ほかを触れなくし、Esc で閉じられること。
  // ファイルごとに見る。まとめて見ると、片方のモーダルから Esc の処理が消えても、
  // もう片方に残っている分で通ってしまう。
  const dialogs = srcFiles.filter((p) => ['.js', '.jsx'].includes(extname(p)))
    .map((p) => [p, stripComments(readFileSync(p, 'utf8'))]).filter(([, s]) => /\brole\s*[=:]\s*["']dialog["']/.test(s));
  const trapped = dialogs.filter(([, s]) => !/(?<!\[)aria-modal["']?\s*[=:]\s*["']true["']/.test(s) || !/['"]Escape['"]/.test(s)).map(([p]) => p);
  add('F2_MODAL_A11Y', dialogs.length > 0 && trapped.length === 0,
    `role="dialog" のある ${dialogs.length} つのファイルすべてに、aria-modal と Esc で閉じる処理が在ること${trapped.length ? `（欠け: ${trapped.join(', ')}）` : ''}`);

  // 正本の E_INSTALL_HOOK は「<head> で合図を受けているか」を見る。
  // 読み込んでいる先のファイルが在るかは見ていないので、ここで見る。
  // 消えていれば本番で 404 になり、インストールの合図を取りこぼす。
  const indexHtml = existsSync('index.html') ? readFileSync('index.html', 'utf8') : '';
  const hook = indexHtml.replace(/<!--[\s\S]*?-->/g, '')
    .match(/<script[^>]*src=["']([^"']*install-hook\.js)["']/);
  add('E3b_INSTALL_HOOK_FILE',
    !hook || existsSync(join('public', hook[1].replace(/^\.?\//, ''))),
    'index.html が読んでいる install-hook.js の実体が在ること');

  // 「見つかりません」のページは、/abc/def のような深い所でも出る。
  // 行き先を「./」と書くと、押しても同じページに戻るだけで、アプリへ帰れない。
  // （quality.config.json の htmlFiles には入れない。入れると、この中の <style> が
  //  本体の CSS に混ざり、本体から消しても通ってしまう検査が出る）
  const lost = existsSync('public/404.html') ? readFileSync('public/404.html', 'utf8').replace(/<!--[\s\S]*?-->/g, '') : '';
  const exits = [...lost.matchAll(/\bhref=["']([^"']*)["']/g)].map((m) => m[1]);
  add('E_404_LINKS', exits.length > 0 && exits.every((to) => /^\/(?!\/)/.test(to)) && !/<script|\son\w+=/i.test(lost),
    '404.html から「/」で始まる行き先でアプリへ戻れて、JavaScript に頼っていないこと');

  return out;
}

/**
 * はじめの表示までに読む JavaScript。index.html が呼ぶものと、そこから import でつながるもの。
 * 画面を開くときに読むもの（import() で分けたもの）は入らない。
 */
export function initialJs(dist) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const tags = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']|<link\b(?=[^>]*\brel=["']modulepreload["'])[^>]*\bhref=["']([^"']+)["']/g)];
  const todo = tags.map((m) => (m[1] || m[2]).replace(/^\.?\//, ''));
  const seen = new Set();
  while (todo.length) {
    const rel = todo.pop();
    if (seen.has(rel) || !existsSync(join(dist, rel))) continue;
    seen.add(rel);
    const dir = rel.split('/').slice(0, -1).join('/');
    for (const m of readFileSync(join(dist, rel), 'utf8').matchAll(/\bimport\s*(?:[^"'()]*?\bfrom\s*)?["']\.\/([^"']+\.js)["']/g)) todo.push(`${dir}/${m[1]}`);
  }
  return [...seen].sort();
}

/**
 * ビルドした結果を見るもの。正本は原文だけを見るので、ここは守備範囲の外。
 * dist が無ければ何も返さない（ビルド前でもゲートが動くように）。
 */
export function runBuildChecks(cfg) {
  const out = [];
  const add = (id, ok, message) => out.push({ id, ok, message, severity: 'error' });
  if (!existsSync('dist')) return out;

  // 画面ごとに分けてあるので、はじめに読むものだけを数える。全部の合計は P_TOTAL_ASSETS が見る。
  const first = initialJs('dist');
  const jsBytes = first.reduce((n, p) => n + statSync(join('dist', p)).size, 0);
  add('F5_INITIAL_JS', first.some((p) => p.startsWith('assets/')) && jsBytes <= cfg.limits.maxInitialJsBytes,
    `初回 JS が ${(cfg.limits.maxInitialJsBytes / 1024).toFixed(0)}KB 以下であること（実測 ${(jsBytes / 1024).toFixed(1)}KB／${first.length} 本）`);

  const size = (list) => list.reduce((n, p) => n + statSync(p).size, 0);
  const isAi = (p) => p.startsWith(join('dist', 'ai'));
  const ai = walk('dist').filter(isAi);
  add('P_AI_ASSETS', ai.length > 0 && size(ai) <= cfg.limits.maxAiAssetBytes,
    `AI の部品が ${(cfg.limits.maxAiAssetBytes / 1048576).toFixed(0)}MB 以下であること（実測 ${(size(ai) / 1048576).toFixed(1)}MB。はじめて使うときにだけ読む）`);

  const total = size(walk('dist').filter((p) => !isAi(p)));
  add('P_TOTAL_ASSETS', total <= cfg.limits.maxTotalAssetBytes,
    `AI の部品をのぞく総アセットが ${(cfg.limits.maxTotalAssetBytes / 1024).toFixed(0)}KB 以下であること（実測 ${(total / 1024).toFixed(1)}KB）`);

  // 直下に置いた HTML は、vite.config.js の rollupOptions.input に並べたものしか
  // dist/ に出ない。書き落とすと、ファイルはあるのに配信物へ入らず本番で 404 になる。
  // privacy.html と terms.html はアプリ本体からリンクしていないので、画面では気づけない。
  // 実際に 2026-08 の配信で両方が抜け落ちていた。ここで出口の側から数える。
  const rootPages = readdirSync('.').filter((n) => extname(n) === '.html');
  const missing = rootPages.filter((n) => !existsSync(join('dist', n)));
  add('E12_HTML_SHIPPED', missing.length === 0,
    `直下の HTML がすべて dist/ に出ていること（${rootPages.length} 件${missing.length ? `／欠け: ${missing.join(', ')}` : ''}）`);

  const sw = readFileSync('dist/sw.js', 'utf8');
  add('E11_VERSION_FILLED', !/APP_VERSION = 'dev'/.test(sw),
    'dist/sw.js の APP_VERSION がビルド時に埋まっていること');
  add('P_AI_NOT_PRECACHED', !/PRECACHE_URLS = .*(\.onnx|\.wasm)/.test(sw) && /AI_FILES = \["\.\/ai\//.test(sw),
    'AI の部品が先読みに入っておらず、控えの一覧（AI_FILES）には入っていること');
  add('E11_PRECACHE_FILLED', /PRECACHE_URLS = \["\.\/","\.\/assets\//.test(sw),
    'dist/sw.js の先読み一覧に実際のファイル名が入っていること');

  return out;
}
