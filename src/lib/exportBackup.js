/**
 * 書き出しのファイルを作って、端末に渡す。
 */
import { readAll, readAllPhotos } from '../db.js';
import { ymd } from './date.js';
import { makeBackup } from './makeBackup.js';
import { storedOption } from './options.js';

const LAST = 'giga_closet_last_backup';
/** 前に書き出した日（2026-12-31 の形）。まだなら空文字。 */
export const lastBackup = () => { try { return localStorage.getItem(LAST) || ''; } catch { return ''; } };
export const markBackup = () => { try { localStorage.setItem(LAST, ymd()); } catch { /* 覚えておけなくても、書き出しはできている */ } };

/**
 * ぜんぶ入りのファイルを作る。端末に書いてあるものをそのまま読むので、画面がこわれていても使える。
 * asText … 「共有」で渡すとき。共有のメニューは .json を受けつけないので、文字のファイル（.txt）にする。
 */
export const buildBackup = async ({ asText = false } = {}) => {
  const [{ items, wearLogs, coords, notes, wishes, gone }, photos] = await Promise.all([readAll(), readAllPhotos()]);
  const text = makeBackup({ items, wearLogs, coords, notes, wishes, photos, gone, categories: storedOption('categories') || [], colors: storedOption('colors') || [] });
  return new File([text], `digital_wardrobe_backup_${ymd()}.${asText ? 'txt' : 'json'}`, { type: asText ? 'text/plain' : 'application/json' });
};

export const download = (file) => {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに消すと、保存が始まる前にファイルが無くなる端末がある。
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const exportBackup = async () => { const file = await buildBackup(); download(file); markBackup(); return file; };
/** ファイルの大きさ（「6.2MB」）。 */
export const fileSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`);
