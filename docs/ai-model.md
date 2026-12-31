# 端末の中で動く AI について

## 何を動かしているか

| もの | 大きさ | 出どころ | ライセンス |
|---|---|---|---|
| `public/ai/closet-vision-*.onnx` | 30.6MB | [TinyCLIP](https://github.com/wkcn/TinyCLIP) ViT-40M/32（LAION-400M）の画像側だけを取り出し、4 ビットに縮めたもの | MIT |
| `public/ai/text-find-*.onnx`・`text-read-*.onnx` | 0.6MB・5.7MB | [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) の PP-OCRv6（文字を探す tiny・文字を読む small）の重みを 8 ビットに縮めたもの | Apache-2.0 |
| `src/ai/characters.json` | 112KB | PP-OCRv6 が読める文字の一覧 | Apache-2.0 |
| `ort-wasm-simd-threaded.wasm` | 14.8MB | [onnxruntime-web](https://github.com/microsoft/onnxruntime)（npm から。ビルドのときに `dist/ai/` へ入る） | MIT |
| `src/ai/labels.json` | 50KB | TinyCLIP の言葉側で作った数値を、[clothing-dataset](https://github.com/alexeygrigorev/clothing-dataset) の写真で調整したもの | 写真は用途自由（商用も可） |

写真の真ん中を 224×224 に切り出して 512 個の数値にし、服の種類・柄・素材・色の言葉と照らし合わせる。
色はそのうえで画素も数えて決める（`src/ai/color.js`）。

## 正答率（2026-12-31 に測定）

- **服の種類（16 種類）：約 89〜90%**。トップス・ボトムス・靴などの大きな分け方なら約 95%。
  写真 5,027 枚・344 人ぶんを、送った人ごとに 5 つに分けて測った（同じ人の写真は、学ぶ側と測る側の両方に入れない）
- 4 ビットに縮めた影響：別の 372 枚・10 種類で、縮める前 95.7% → 縮めた後 95.4%
- **色：70 枚を目で数えて、はっきり外れたのは 4〜5 枚**。暗い所で撮った白、水色とグレー、こげ茶と黒をまちがえやすい
- 正解の写真が無く、測っていないもの：バッグ・小物・柄・素材・細かい種類（ニットと長袖カットソーの区別など）

## 写真の文字を読む（商品ページ・品質表示）

文字のある所を探す → 1 行ずつ読む（`src/ai/text.js`）→ ブランド・値段・組成・商品名に分ける（`src/ai/page.js`）。
**書いてあることだけを使い、見つからないものは入れない。**

- 確かめたもの（2026-12-31）：実物の商品ページ 1 枚と、作り物のページ 9 枚
  （セール価格・おすすめ商品つき・黒い背景・英語の組成・縦長の画面・傾いた品質表示など）で、書いてある項目が正しく入った。
  ふつうの服の写真 40 枚で、ブランドや値段を誤って入れたものは 0 枚
- **枚数が少ないので、正答率とは言えない。**実物の品質表示（布のしわ・小さい字）では測っていない
- tiny の「読む」モデルは、ひらがなとカタカナが入っていないので使えない
- 組成は「綿 60%」の順か「60% cotton」の順かを先に決める。混ぜて読むと「毛 80% ナイロン 20%」を「ナイロン 80%」と取りちがえる

## 見立ての候補と、選び直し

1 番目の答えだけを入れると、まちがえたときに、名前・カテゴリ・季節・合わせ方をぜんぶ手で直すことになる。
そこで種類と色の候補を 3 つずつ出し、**1 回押せば、ほかの欄もいっしょに直る**ようにした（`src/ai.js` の `remake`）。

- 372 枚で、種類の正解は 1 番目の候補で 96%、3 番目までで 99.5%。まちがい 15 枚のうち 12 枚は、
  自信が 0.7 に満たない 80 枚に集まっていた。この写真は調整にも使ったものなので、
  **初めて見る写真での正答率は、上の「約 89〜90%」のほうが近い**
- 自信が足りないときは「はっきり分かりませんでした」と出し、候補から選んでもらう
- **書いてあるものは変えない。**読みなおしてちがう答えが出たときは、案として欄の下に出し、押したときだけ入れる

## 商品ページから、服の写真だけを切り抜く

画面写真をそのまま登録すると、一覧では文字ばかりで、何の服か分からない。
読んだ文字の場所を手がかりに、値段の近くにあるいちばん大きい写真を探して、正方形に切り抜く（`src/ai/crop.js`）。

- 確かめたもの（2026-12-31）：画面写真 23 枚（実物 1 枚と、作り物 22 枚）。商品の写真があった 19 枚はすべて切り抜けて、
  写真の無い 4 枚（組成の表など）では切り抜かなかった
- うまくいかないこともあるので、「画面のまま」「自分で切り抜く」も選べる

## 手持ちの服の控え

登録のときに見た結果は、端末の中（`GigaClosetAI`）に控える。「買うか迷う」と「写真をまねする」は、この控えとくらべる。
控えが無いと、はじめて使うときに手持ちの写真をすべて見直すことになり、56 着で約 17 秒かかった（作業用のパソコン）。

## なぜ LLM（Gemma など）ではないのか

- 写真を読める Gemma でいちばん小さいものでも約 2.4GB あり、GitHub Pages の上限 1GB に入らない
- iPhone では読みこみ中にページが落ちる報告がある。学校の回線で 1 人 2.4GB は配れない
- 外のサーバーで動かすと、無料の枠を全員で分け合うことになり、回数の上限ができる

「だれでも・無料で・何回でも」を先に置いて、見る部分だけを AI にし、答えは決まりごとで作っている。

## 作り直すとき

```bash
python3 -m venv venv && venv/bin/pip install torch open_clip_torch onnx onnxruntime onnxscript pillow
git clone --depth 1 https://github.com/wkcn/TinyCLIP
git clone --depth 1 https://github.com/alexeygrigorev/clothing-dataset
# 重みは TinyCLIP の README の「TinyCLIP ViT-40M/32 Text-19M」から
mkdir work
venv/bin/python tools/ai-model/build.py export work TinyCLIP TinyCLIP-ViT-40M-32-Text-19M-LAION400M.pt
venv/bin/python tools/ai-model/build.py look   work clothing-dataset
venv/bin/python tools/ai-model/build.py fit    work TinyCLIP      # 正答率が出る
```

1. `work/closet-vision-*.onnx` を `public/ai/` へ置き、古いものを消す
2. `work/labels.json` を `src/ai/` へ置く
3. `src/ai/model.json` の `file`・`bytes`・`sha256` を書き替える（`npm test` が突き合わせる）

⚠️ 部品の版が違うと、中の名前が変わってファイルの印（sha256）は一致しない。正答率で確かめること。

文字を読む AI は、PyPI の `onnxocr` 4.0.0 に入っている `ppocrv6/tiny/det/det.onnx` と `ppocrv6/small/rec/rec.onnx` を縮めた。

```bash
venv/bin/python tools/ai-model/shrink.py det.onnx text-find.onnx
venv/bin/python tools/ai-model/shrink.py rec.onnx text-read.onnx
```

文字の一覧（`src/ai/characters.json`）は、同じ所の `ppocrv6_dict.txt` を 1 行 1 文字の配列にしたもの。モデルと必ず組で替える。

種類を増やすときは `tools/ai-model/labels.py` と `src/ai/catalog.js` の両方に足す（片方だけだと `npm test` が落ちる）。
