/**
 * ほかのアプリの「共有」から届いた写真を受けとる。
 * Service Worker（public/sw.js）が端末の中の控えに置いたものを、1 度だけ取り出す。
 */
const BOX = 'digital-closet-share';   // public/sw.js の CACHE_SHARE と同じ名前

export const takeShared = async () => {
  if (!('caches' in window)) return [];
  try {
    const box = await caches.open(BOX);
    const files = await Promise.all((await box.keys()).map(async (key, n) => {
      const blob = await (await box.match(key)).blob();
      return new File([blob], `shared-${n + 1}`, { type: blob.type });
    }));
    await caches.delete(BOX);
    return files;
  } catch { return []; }
};
