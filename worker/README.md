# AI の中継（Cloudflare Workers AI）

デジタルワードローブの AI の機能を、利用者のキーなしで動かすための小さな中継です。
画面（GitHub Pages）→ この Worker → Workers AI の順に呼びます。

- モデル: `@cf/google/gemma-4-26b-a4b-it`（無料プランで使え、写真を読めるもの）
- API キーは **どこにも要りません**（Worker を持つアカウントの枠で動きます）
- 届いた写真・質問・服の一覧は、保存も記録もしません

## 公開のしかた（はじめの 1 回だけ）

1. <https://dash.cloudflare.com/> にログインする（無料。支払い方法の登録は要らない）
2. **Workers & Pages** → **Create application** → **GitHub** → `DigitalCloset` を選ぶ
3. 次のように入れて **Save and Deploy**

   | 欄 | 入れるもの |
   |---|---|
   | プロジェクト名 | `digital-closet-ai`（`wrangler.jsonc` の `name` と同じでないと失敗する） |
   | Build command | 空のまま |
   | Deploy command | `npx wrangler deploy` |
   | Root directory | `worker` |

4. 出てきた `https://digital-closet-ai.◯◯.workers.dev` を、リポジトリ直下の
   `ai.config.json` の `endpoint` に書いて `main` へ入れる

以後は `main` に入るたびに自動で公開し直されます。
**Settings → Builds** の Build watch paths を `worker/*` にすると、画面だけ直したときは動きません。

## 費用

⚠️ **Workers Free（無料プラン）のまま使ってください。**
無料プランでは 1 日 10,000 Neurons を使いきるとエラーで止まり、請求は起きません。
Workers Paid（月 5 ドル〜）にすると、超えた分が**自動で課金されます**。

10,000 Neurons は、**全利用者を合わせて 1 日およそ 300〜600 回**です
（単価表からの計算で、実測ではありません。写真 1 枚の読み取りが約 15、
服 100 着での相談が約 30）。毎日、日本時間の朝 9 時に戻ります。
残りは Cloudflare の画面の **AI → Workers AI** で見られます。

## 使いすぎを防ぐしくみ

- 受けるのは `src/tasks.js` の 5 つの用途だけ。自由な指示文は受けない
- `digitalcloset.giga-school.com` の画面からだけ受ける
  （ブラウザの外からは偽れるので、これだけには頼らない）
- 1 つの IP から 1 分 15 回まで（`wrangler.jsonc` の `ratelimits`）
- 考える過程の出力を止め、返事の長さにも上限を付けている

## モデルを替えるとき

`wrangler.jsonc` の `MODEL` を書き替えます。廃止になったモデルはエラーを返すので、
[Workers AI の更新情報](https://developers.cloudflare.com/changelog/product/workers-ai/)を見てください。
写真を読めること（Vision）と、無料プランで使えることの両方を確かめます。

## 確かめる

```bash
npm test                                                   # 受けこたえの検査（モデルは呼ばない）
npx wrangler deploy --dry-run -c worker/wrangler.jsonc     # 設定の検査（公開はしない）
```

手元の画面からつなぐときは、`ALLOWED_ORIGINS` に手元の場所を足した中継を用意し、
`AI_ENDPOINT=http://localhost:8787/ npm run build` のように宛先を上書きします。
