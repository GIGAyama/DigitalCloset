/**
 * 書き出すファイルの中身を作る。形の説明と、読みこむ側は backup.js にある。
 *
 * ⚠️ 分けてあるのは、起動のときに読むのをこれだけにするため。画面がこわれたとき（ErrorBoundary）にも書き出せるよう、
 *    作る側は、はじめから読んでおく。読みこむ側は、使うときに読めばよい。
 */
export const makeBackup = (data, at = new Date()) => {
  // ここに在るものの「消した印」は書かない（ほかの端末で消した写真が、この端末にはまだ在るときに残る）。
  // 書くと、新しい端末へ移したときに「前に消したもの」に数えて、入れずに終わる。
  const here = new Set([data.items, data.wearLogs, data.coords, data.wishes, data.photos].flatMap((l) => l || []).map((x) => x.id));
  return JSON.stringify({
    app: 'digital-wardrobe', version: 3, exportedAt: at.toISOString(),
    counts: { items: data.items.length, wearLogs: data.wearLogs.length, coords: data.coords.length },
    ...data, gone: (data.gone || []).filter((g) => !here.has(g.id)),
  });
};
