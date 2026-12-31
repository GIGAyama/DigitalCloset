/**
 * 写真を読みこんで、縮めたり切り抜いたりする。
 * ⚠️ ここの canvas は画像を作るためのもので、画面には描かない。
 *    だから devicePixelRatio の補正はしない（出来上がりの大きさは固定で決める）。
 */
export const MAX_SIDE = 800;
const QUALITY = 0.7;

/** File・Blob・data URL の写真を開く。 */
export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  const url = src instanceof Blob ? URL.createObjectURL(src) : src;
  const done = () => { if (src instanceof Blob) URL.revokeObjectURL(url); };
  img.onload = () => { done(); resolve(img); };
  img.onerror = () => { done(); reject(Object.assign(new Error('この写真は開けませんでした。JPEG か PNG の写真でお試しください'), { friendly: true, code: 'bad_image' })); };
  img.src = url;
});

/**
 * 写真を登録用に小さくする。
 * box … 切り抜く範囲。もとの写真に対する割合の [左, 上, 幅, 高さ]。
 * turn … 右へ 90 度ずつ回す回数。範囲は、回したあとの写真で数える。
 */
export const compressImage = async (src, { box = [0, 0, 1, 1], turn = 0, maxSide = MAX_SIDE, quality = QUALITY } = {}) => {
  const img = await loadImage(src);
  const side = turn % 2 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
  const cut = [side[0] * box[0], side[1] * box[1], side[0] * box[2], side[1] * box[3]];
  const k = Math.min(1, maxSide / Math.max(cut[2], cut[3]));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cut[2] * k));
  canvas.height = Math.max(1, Math.round(cut[3] * k));
  const ctx = canvas.getContext('2d');
  // 透明なところは、JPEG にすると黒くなる。先に白で塗っておく。
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(k, k);
  ctx.translate(-cut[0], -cut[1]);
  ctx.translate(side[0] / 2, side[1] / 2);
  ctx.rotate((turn % 4) * Math.PI / 2);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas.toDataURL('image/jpeg', quality);
};
