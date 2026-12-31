/**
 * 買うかどうか考え中のもの。AI相談室の「買うか迷う」の答えから入れるか、自分で足す。
 *
 *   { id, imageUrl, name, brand, price, note, answer, state, createdAt, askAt, closedAt, updatedAt }
 *   state … 'thinking' 考え中 / 'bought' 買った / 'skipped' 見送った
 *   askAt … 「まだほしいですか？」と聞く日時
 */
import { toPrice } from './items.js';

/** 考える日数。ほしい気持ちは、少しおくと落ち着くことが多い。 */
export const WAIT_DAYS = 7;
const DAY = 86400000;
const STATES = ['thinking', 'bought', 'skipped'];
const text = (v) => (v === null || v === undefined ? '' : String(v));

export const tidyWish = (raw) => ({
  id: raw.id, imageUrl: text(raw.imageUrl), name: text(raw.name) || '気になる服', brand: text(raw.brand), price: toPrice(raw.price), note: text(raw.note), answer: text(raw.answer),
  state: STATES.includes(raw.state) ? raw.state : 'thinking',
  createdAt: Number(raw.createdAt) || 0, askAt: Number(raw.askAt) || 0, closedAt: Number(raw.closedAt) || 0, updatedAt: Number(raw.updatedAt) || 0,
});

export const askLater = (now = Date.now()) => now + WAIT_DAYS * DAY;
/** 考える日数がすぎて、答えを決めてもらうもの。 */
export const isDue = (w, now = Date.now()) => w.state === 'thinking' && w.askAt <= now;
/** 見送った数と、使わずにすんだ金額。 */
export const saved = (wishes) => { const list = wishes.filter((w) => w.state === 'skipped'); return { count: list.length, total: list.reduce((n, w) => n + (w.price || 0), 0) }; };
