/** 端末に残す、小さな値。使えない設定の端末では、覚えないだけにして、画面は動かす。 */
const PREFIX = 'giga_closet_';
export const recall = (name) => { try { return localStorage.getItem(PREFIX + name) || ''; } catch { return ''; } };
export const keep = (name, value) => { try { localStorage.setItem(PREFIX + name, value); } catch { /* 次に開いたときに、はじめの形に戻るだけ */ } };

/** 服の数の控え { n, date }。端末に服の記録を消されたことに、気づくために使う。 */
export const recallCount = () => {
  try {
    const { n, date } = JSON.parse(recall('count')) || {};
    return n > 0 && /^\d{4}-\d\d-\d\d$/.test(date) ? { n, date } : null;
  } catch { return null; }
};
export const keepCount = (n, date) => keep('count', JSON.stringify({ n, date }));
