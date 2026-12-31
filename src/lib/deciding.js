/**
 * 買うかどうかを決めるときの計算。AI相談室の「買うか迷う」と、考え中の服で使う。
 */
import { daysBetween, ymd } from './date.js';
import { toPrice } from './items.js';
import { WAIT_DAYS } from './wishes.js';

/** 文を、句点で 1 つずつに分ける。「」の中の句点では切らない（服の名前のことがある）。 */
export const sentences = (text) => (String(text || '').match(/(?:「[^」]*」|[^。\n])+。?/g) || []).map((s) => s.trim()).filter(Boolean);

const PER_WEAR = /^¥[\d,]+なら、30回着て1回あたり¥[\d,]+です。$/;
/**
 * askStopper の答えの文を、画面に並べる形に分ける。
 *   lead … はじめのひとこと / good … 買うメリット / bad … 買わないほうがいい理由 / facts … 値段とサイズの目安 / verdict … 結論
 * 1回あたりの金額は、手で書いた値段も使って画面で出すので、facts からのぞく。
 * 【】の見出しが無い文（自分で書いたメモなど）は、全部 lead に入る。
 */
export const readAnswer = (text) => {
  const parts = { lead: [], good: [], bad: [], facts: [], verdict: [] };
  const KEYS = { 買うメリット: 'good', 買わないほうがいい理由: 'bad', 値段とサイズの目安: 'facts', 結論: 'verdict' };
  let key = 'lead';
  for (const line of String(text || '').split('\n')) {
    const title = line.match(/^【(.+)】$/)?.[1];
    if (title) key = KEYS[title] || 'lead'; else parts[key].push(...sentences(line));
  }
  return { ...parts, facts: parts.facts.filter((s) => !PER_WEAR.test(s)) };
};

/** 答えの文に「よく似ています」と書かれた手持ちの服（3 着まで）。手放した服と、名前を変えた服は出ない。 */
export const alikeIn = (answer, active) => {
  const names = sentences(answer).filter((s) => /よく似ています/.test(s)).flatMap((s) => [...s.matchAll(/「([^」]+)」/g)].map((m) => m[1]));
  return [...new Set(names)].map((name) => active.find((i) => i.name === name)).filter(Boolean).slice(0, 3);
};

const MARKED = /[¥\\]\s*[\d,.]+\s*[万千]?[\d千]*|[\d,.]+\s*[万千][\d千]*\s*円?|[\d,.]+\s*円/;
const BARE = /^\s*(\d[\d,]{2,})(?=$|[\s、。])/;
/**
 * ひとことに書いてある値段。「12,800円」「1.5万円」と、数だけのもの。
 * 「2026 春の新作」の年と、「予算1万円」「1万円以下なら」のような目安の金額は、値段にしない。
 */
export const priceInNote = (note) => {
  const s = String(note || '').normalize('NFKC');
  const marked = s.match(MARKED);
  if (marked) return /予算[^、。\n]{0,4}$/.test(s.slice(0, marked.index)) || /^\s*(?:くらい|ぐらい|ほど)?(?:以下|以内|未満|まで)/.test(s.slice(marked.index + marked[0].length)) ? null : toPrice(marked[0]);
  const bare = s.match(BARE)?.[1];
  return /^20[12]\d$/.test(bare) ? null : toPrice(bare);
};
/** AI に渡すひとこと。AI は「¥12800」の形の値段だけを読むので、読める形を先頭に足す。 */
export const noteForAi = (note) => { const price = priceInNote(note); return price ? `¥${price} ${note}` : note; };

/**
 * 「1月7日に、まだほしいかを聞きます」の日が始まる時刻。
 * 入れた時刻からちょうど 7 日後にすると、その日の朝に開いても、まだ聞かれない。
 */
export const askDay = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + WAIT_DAYS).getTime();
/** 聞く日まで、あと何日か。 */
export const daysLeft = (askAt, today = ymd()) => daysBetween(today, ymd(new Date(askAt)));
