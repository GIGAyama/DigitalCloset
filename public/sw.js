/*
 * デジタルワードローブ Service Worker
 *
 * 【重要】activate では自アプリ以外のキャッシュを削除しない。
 *   旧配信元の gigayama.github.io は数十個のアプリが同一オリジンを共有していた。
 *   同居する配置に戻したときに他アプリを巻き込まないよう、
 *   CACHE_PREFIX で始まるキャッシュだけを掃除する。
 *   caches.keys() を全消しすると、他のアプリがオフラインで起動しなくなる。
 *
 * Service Worker は localStorage を一切操作しない（そもそも触れない）。
 *
 * ⚠️ このファイルの APP_VERSION と PRECACHE_URLS は
 *    tools/build-sw.mjs がビルド時に実バイトから書き換える。
 *    ここに書いてある値は開発中に読み込んだときの控えである。
 *    Vite の出力するファイル名にはハッシュが付くので、手で並べても必ず古くなる。
 */
const CACHE_PREFIX = 'digital-closet-';
const APP_VERSION = 'dev'; /* __APP_VERSION__ */
const CACHE_STATIC = CACHE_PREFIX + 'static-' + APP_VERSION;
const CACHE_RUNTIME = CACHE_PREFIX + 'runtime-' + APP_VERSION;

// AI の部品（約 50MB）だけは、アプリの版と切りはなして取っておく。
// 版ごとに捨てると、アプリを少し直すたびに全員が 50MB を読み直すことになる。
// 名前に中身の印が入っているので、替わったときは別の名前になる。
const CACHE_AI = CACHE_PREFIX + 'ai';
const AI_FILES = []; /* __AI_FILES__ */

// ほかのアプリの「共有」で届いた写真を、画面が受けとるまで置いておく所（src/lib/shared.js）。
const CACHE_SHARE = CACHE_PREFIX + 'share';

const PRECACHE_URLS = ['./', './index.html', './offline.html']; /* __PRECACHE_URLS__ */

/** 1 本を控える。とぎれやすい回線のために、しくじったら 2 回まで読み直す。 */
const keep = async (cache, u, again = 2) => {
  try {
    await cache.add(new Request(u, { cache: 'reload' }));
  } catch (err) {
    if (!again) throw err;
    await keep(cache, u, again - 1);
  }
};

self.addEventListener('install', (e) => e.waitUntil((async () => {
  // 1 本でも読めなければ、この版は入れない。前の版がそのまま残り、次に開いたときに、また試す。
  // 読めた分だけで入れてしまうと、切りかえで前の版の控えが消えたあと、圏外で画面が出なくなる。
  // ⚠️ しくじっても CACHE_STATIC は消さない。このファイルだけを直した版では、いま使っている控えと同じ名前になる。
  const cache = await caches.open(CACHE_STATIC);
  await Promise.all(PRECACHE_URLS.map((u) => keep(cache, u)));
  // AI を使っている端末には、AI を動かすプログラム（250KB ほど）の新しい版も入れておく。
  // 入れておかないと、更新したあと圏外では AI が動かなくなる。50MB のほうは、替わったときだけ使うときに読む。
  const ai = await caches.open(CACHE_AI);
  if ((await ai.keys()).length) {
    await Promise.all(AI_FILES.filter((f) => f.endsWith('.js'))
      .map(async (f) => (await ai.match(f)) || ai.add(f)))
      .catch((err) => console.warn('[sw] AI の更新を先に読めませんでした', err));
  }
  // ここでは skipWaiting しない。
  // 服の登録や AI との相談の途中で画面が入れ替わると、打ちかけの入力や
  // 選びかけのコーデが消える。画面側で押してもらってから切り替える。
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys
    .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_STATIC && k !== CACHE_RUNTIME && k !== CACHE_AI && k !== CACHE_SHARE)
    .map((k) => caches.delete(k)));            // ← 自アプリ分だけ削除
  // もう使わない AI の部品だけを片づける
  const ai = await caches.open(CACHE_AI);
  const wanted = AI_FILES.map((f) => new URL(f, self.registration.scope).href);
  await Promise.all((await ai.keys()).filter((r) => !wanted.includes(r.url)).map((r) => ai.delete(r)));
  await self.clients.claim();
})()));

/**
 * 「共有」で写真が届いた（manifest の share_target）。
 * 端末の中に置いてから、追加の画面を開く。写真はどこにも送らない。
 */
const receive = async (req) => {
  await caches.delete(CACHE_SHARE);
  try {
    const photos = (await req.formData()).getAll('photos').filter((f) => f instanceof File && /^image\//.test(f.type));
    const box = await caches.open(CACHE_SHARE);
    await Promise.all(photos.map((f, n) => box.put(new URL(`share/${n}`, self.registration.scope), new Response(f, { headers: { 'content-type': f.type } }))));
  } catch (err) {
    console.warn('[sw] 共有された写真を受けとれませんでした', err);
  }
  return Response.redirect(new URL('./?go=add&shared=1', self.registration.scope), 303);
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'POST' && url.href === new URL('share', self.registration.scope).href) {
    e.respondWith(receive(req));
    return;
  }
  if (req.method !== 'GET') return;

  // 外の宛先には関わらない。天気予報（api.open-meteo.com）は、画面のほうで取り、控えも時刻も画面のほうで見る
  if (url.origin !== location.origin) return;

  // 画面遷移は network-first。更新をすぐ届け、圏外なら手元の控えを出す。
  // 規約などのページは控えていないので、つながっていないことを伝える（アプリを出すと、押した先とちがう画面になる）
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        const home = new URL('./', self.registration.scope).pathname;
        return ([home, `${home}index.html`].includes(url.pathname) && await caches.match('./index.html'))
          || (await caches.match('./offline.html'))
          || Response.error();
      }
    })());
    return;
  }

  // 静的ファイルは cache-first（回線が細くても即表示）
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    // エラー応答や opaque を溜め込まない
    if (res && res.ok && res.type === 'basic') {
      const copy = res.clone();
      const isAi = url.pathname.startsWith(new URL('ai/', self.registration.scope).pathname);
      // 空きが足りずに控えられなくても、いまの画面は動く
      e.waitUntil(caches.open(isAi ? CACHE_AI : CACHE_RUNTIME).then((c) => c.put(req, copy)).catch(() => {}));
    }
    return res;
  }).catch(() => caches.match('./offline.html'))));
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
