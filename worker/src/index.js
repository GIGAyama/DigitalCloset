/**
 * デジタルワードローブの AI の中継。
 *
 * 画面（GitHub Pages）はサーバーを持たないので、モデルを直接呼ぶには
 * 利用者にキーを入れてもらうしかなかった。ここが間に入ることで、
 * 誰でも準備なしに使えるようにしている。
 *
 * ⚠️ 自由な指示文は受けつけない。受けるのは tasks.js に並べた用途だけで、
 *    指示文はすべてこちらで組み立てる。何でも聞ける口にすると、
 *    この URL を見つけた人に 1 日ぶんの無料枠を使いきられる。
 * ⚠️ 届いた写真や服の一覧を、保存も記録（console.log）もしないこと。
 */
import { TASKS, InputError } from './tasks.js';

const MAX_BODY_BYTES = 4 * 1024 * 1024;

const json = (status, body, headers) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

/** Workers AI の例外を、画面が文に直せる合図へそろえる。 */
export const classifyAiError = (err) => {
  const s = String(err?.message || err);
  if (/\b3036\b|daily free allocation/i.test(s)) return [429, 'daily_limit'];
  if (/\b3040\b|capacity/i.test(s)) return [503, 'busy'];
  if (/\b300[78]\b|time(d )?out/i.test(s)) return [504, 'timeout'];
  return [502, 'ai_failed'];
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return json(403, { error: 'forbidden' });

    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    if (request.method !== 'POST') return json(405, { error: 'method' }, cors);

    // 本文を読む前に見る。読んでからでは、続けて送られたぶんの手間を防げない。
    const key = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.RATE_LIMITER.limit({ key });
    if (!success) return json(429, { error: 'too_fast' }, cors);

    if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) {
      return json(413, { error: 'too_large' }, cors);
    }
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' }, cors);

    let input;
    try { input = JSON.parse(text); } catch { return json(400, { error: 'bad_request' }, cors); }
    const task = Object.hasOwn(TASKS, String(input?.task)) ? TASKS[input.task] : null;
    if (!task) return json(400, { error: 'bad_request' }, cors);

    let plan;
    try {
      plan = task(input);
    } catch (err) {
      if (err instanceof InputError) return json(400, { error: err.code }, cors);
      throw err;
    }

    let content;
    try {
      const out = await env.AI.run(env.MODEL, {
        messages: plan.messages,
        max_completion_tokens: plan.maxTokens,
        temperature: plan.temperature,
        // 考える過程を出させない。無料枠は出力の長さで減り、待ち時間も延びる。
        chat_template_kwargs: { enable_thinking: false },
        ...(plan.schema && {
          response_format: { type: 'json_schema', json_schema: { name: 'result', schema: plan.schema, strict: true } },
        }),
      });
      content = out?.choices?.[0]?.message?.content;
    } catch (err) {
      const [status, code] = classifyAiError(err);
      return json(status, { error: code }, cors);
    }

    if (typeof content !== 'string' || !content.trim()) return json(502, { error: 'bad_output' }, cors);
    if (!plan.schema) return json(200, { result: content.trim() }, cors);

    // 形を指定しても、```json で囲んで返すことがある。外側の { } だけを読む。
    try {
      const body = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
      return json(200, { result: JSON.parse(body) }, cors);
    } catch {
      return json(502, { error: 'bad_output' }, cors);
    }
  },
};
