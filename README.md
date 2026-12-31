# デジタルワードローブ

手持ちの服を写真で登録し、コーデ・着用記録・使用頻度をまとめて見渡せる、
あなただけのクローゼット帳です。

- 公開先: `https://digitalcloset.giga-school.com/`
- 使い方は **[MANUAL.md](./MANUAL.md)**
- 品質の実測値は **[AUDIT.md](./AUDIT.md)**
- 導入したときの記録は **[ROLLOUT.md](./ROLLOUT.md)**

---

## できること

服を1着ずつ写真で登録すると、「何を持っているか」「いつ着たか」「何と合わせたか」が
ひとつづきの記録になります。画面は下のタブ（広い画面では左）で5つに分かれています。

| 画面 | できること |
|---|---|
| **クローゼット** | 服の一覧。ふだんの言葉での検索（「黒いニット」「ユニクロ」「ズボン」）、カテゴリ・色・季節・購入年・ブランド・置き場所・お気に入り・しばらく着ていない服でのしぼりこみ、8通りの並べかえ、何着もまとめての操作（きょう着た・しまう・季節・手放す） |
| **コーデ** | きょうのおすすめ（場面と暑さ寒さに合わせて、手持ちから1組）、去年の今ごろの服、自分で作ったコーデ（★・名前・メモ）、AIスタイリスト |
| **カレンダー** | その日に着た服を、何着でもまとめて記録する。先の日付は「着る予定」。行事・暑さ寒さ・ひとこと、同じ行事で前に着た服、日ごとの一覧 |
| **ダッシュボード** | 持っている数と使った金額、1回あたりの金額、しばらく着ていない服、月ごとの着た回数、カテゴリ・色・季節の割合、買った年ごとの金額 |
| **設定** | ホーム画面への追加、書き出しと読みこみ、カテゴリと色の候補、AIの準備、考え中の服、手放した服、値段などをまとめて入れる |

服の詳細（一覧の写真を押す）では、「きょう着た」の記録、着た回数・最後に着た日・**1回あたりの金額**、
置き場所（洗濯中・しまってある など）、素材・合わせ方・お手入れ、着た記録、その服を使ったコーデが見られます。

服は「手放す」にしても消えません。「手放した服」に移るだけで、いつでも戻せます。
記録ごと消したときも、直後なら「元に戻す」で戻せます。

**購入年には、登録した年がはじめから入ります**（あとから変えられ、空にもできます）。
書いてある値を、AI が書きかえることはありません。

### AI を使う機能

**だれでも、キーの入力も登録もなしに、無料で、何回でも使えます。**
AI は使っている端末の中で動き、写真も質問も外へ出ません。サーバーも API も使いません。

- **写真を見る部分** … 画像を見分ける小さな AI（TinyCLIP を 4 ビットに縮めたもの、約 31MB）を、
  ブラウザの WebAssembly で動かす。GPU は要らない
- **文字を読む部分** … 商品ページの画面写真や品質表示の文字を読む AI（PP-OCRv6 を縮めたもの、約 6MB）。
  読んだ文字を、決まりごとでブランド・値段・組成・商品名に分ける
- **答えを作る部分** … 見た結果と手持ちの服から、色の相性・季節・場面の決まりごとで組み立てる。
  **文章を自由に作る LLM ではない。**決まりごとに無い質問には、答えられないと返す

正答率・作り直し方・LLM を使わない理由は **[docs/ai-model.md](./docs/ai-model.md)**。

| 機能 | どこから | 何をするか |
|---|---|---|
| 写真の読み取り | 「＋」で写真を選ぶとすぐ／編集の「AIで読みとる」 | 名前・カテゴリ・色・季節・合わせやすい色・お手入れを入れる。商品ページの画面写真や品質表示なら、**ブランド・値段・組成・商品名**も文字から読み、服の写真の所だけを切り抜く。**自分で書いた欄は変えない**（ちがう答えは「AIの案」として見せる）。4 枚までまとめて見る |
| まとめて登録 | 「＋」で写真を何枚も選ぶ | 先に全部を登録し、裏で1着ずつ読む。終わったら、並べて確かめる |
| きょうのおすすめ・AIスタイリスト | コーデ／服の写真の ✨ | **手持ちの服だけ**で、場面・暑さ寒さ・主役の服に合うコーデを作る。最近着た服と、★の低い組み合わせは避ける |
| 相談 | 右上の吹き出し →「相談する」 | コーデの提案・枚数や金額・着た記録・似た服・足りない服・手入れに答える |
| 買うか迷う | 同 →「買うか迷う」 | 写真か商品ページから、似た手持ち・合わせられる服・1回あたりの見込みを出す。1週間おいて、もう一度聞ける |
| 写真をまねする | 同 →「写真をまねする」 | コーデの写真を、手持ちの服で再現する |
| 鏡の写真から記録 | カレンダー →「鏡の写真から」 | 着ている写真に近い服を、手持ちから探して記録する。写真は残さない |

読み取りも提案も、保存するかどうかは使う人が決めます。

---

## どういう作りか

GIGA Standard v5 の **B型**（Vite + React、静的サイト）です。
データを預かるサーバーを持ちません。**データはすべて使っている端末の中だけ**にあります。

| もの | 置き場所 | 外に出るか |
|---|---|---|
| 服の写真・登録内容・コーデ・着た記録 | IndexedDB `GigaClosetDB`（`items`・`wear_logs`・`coordinates`） | 出ない |
| 2枚目からの写真・その日の行事とひとこと・考え中の服・消したものの印 | IndexedDB `GigaClosetMore`（`item_photos`・`day_notes`・`wishes`・`deleted`） | 出ない |
| カテゴリと色の候補・前に書き出した日 | `localStorage`（`giga_closet_…`） | 出ない |
| 書きかけの入力 | `sessionStorage`（`giga_closet_draft_…`）。閉じると消える | 出ない |
| 写真を見た結果の控え（作り直せるもの） | IndexedDB `GigaClosetAI` | 出ない。書き出しにも含めない |
| AI の部品（約 50MB） | Cache Storage（`digital-closet-ai`） | はじめて写真の AI を使うときに、自分のサイトから読む |

写真は取り込んだ時点で**長辺 800px・JPEG 品質 0.7 に縮めて** data URL で持ちます。
元の大きさのままは保存しません。

### 構成

```
index.html                  CSP・PWA の <head>・install-hook の読み込み
privacy.html terms.html     プライバシーポリシーと利用規約
src/
  main.jsx                  入口。Service Worker の登録もここ（React の外側）
  App.jsx                   画面の枠（題・タブ・更新の案内）と、画面の切り替え
  nav.jsx                   画面の行き来。端末の「戻る」と、戻ったときの位置・フォーカス
  closet.jsx                服・記録・コーデと、それを変える操作。どの画面からも useCloset() で使う
  db.js                     IndexedDB の読み書き。まとめて書く・元に戻す
  reading.jsx               まとめて登録した服を、裏で 1 着ずつ AI に読ませる
  views/                    画面。1 画面に 1 ファイル（大きいものは同じ名前のフォルダーに分ける）
  ui/                       画面で使う部品（ボタン・窓・写真・入力欄・知らせ）
  lib/                      計算（日付・絞り込み・集計・書き出し）。画面に触らないのでそのままテストできる
  ai.js                     AI の機能の呼び出し口
  ai/
    vision.js               写真を見る AI の窓口（切り出し・進みぐあい・手持ちの控え）
    vision.worker.js        写真を見る AI の本体（Worker の中で動く）
    crop.js page.js text.js 商品ページの画面写真から、写真の所と文字を取り出す
    color.js                色を決める
    catalog.js              服の種類ごとの知識（呼び名・季節・手入れ）
    style.js                コーデを組み立てて、理由を書く
    chat.js                 相談の答え
    advice.js               ストッパー・逆引き・登録内容の文を作る
    similarity.js           似た服を探す
    labels.json model.json  種類の見分けに使う数値と、重みのファイルの印
  pwa.js                    Service Worker の登録と更新の案内
  index.css                 Part I §2 の土台（dvh / safe-area / tap-44 ほか）
public/
  manifest.webmanifest      アイコン・近道（長押し）・ほかのアプリからの共有の受け口
  sw.js                     Service Worker（版と先読み一覧はビルド時に埋まる）
  offline.html              圏外のときに出す画面。外部資産にも JS にも頼らない
  install-hook.js           beforeinstallprompt の捕捉（インラインにしない）
  icons/                    192 / 512 / maskable ×2 / apple-touch-icon
  ai/                       AI の重みとライセンス
tools/
  src-icon.png              アイコンの原本。全サイズはここ1枚から作られる
  build-icons.mjs           アイコン生成＋セーフゾーンの画素計測
  build-sw.mjs              sw.js の APP_VERSION と先読み一覧を実バイトから埋める
  measure.mjs               実ブラウザで全画面のコントラスト・タップ領域・はみ出しを測る
  measure-pwa.mjs           PWA の挙動を測る（サーバーを止めて圏外を作る）
  measure-csp.mjs           CSP が本当に効いているかを確かめる
  ai-model/                 AI の重みと labels.json を作り直す（Python）
test/                       計算と、AI の答え方と、重みのファイルの確かめ
scripts/
  check-project.mjs         品質ゲート（CI と同じもの）
  lib/giga-v5-checks.mjs    Part I の静的検査
  lib/local-checks.mjs      このリポジトリだけの検査
  verify-gate.mjs           検査そのものをわざと壊して確かめる
.github/
  workflows/ci.yml          lint → test → build → check → verify-gate（push と pull_request）
  workflows/deploy.yml      main への push で dist/ を GitHub Pages へ出す
quality.config.json         上限値と「このアプリでは対象外」の理由
MANUAL.md                   使い方（利用者向け）
AUDIT.md                    実測値
ROLLOUT.md                  導入したときの記録
```

はじめに読むのは、クローゼットの一覧と枠だけです。ほかの画面は、開くときに読みます
（手があいたら裏で読んでおくので、押してから待つことはほとんどありません）。

### 原本と生成物

| ファイル | 編集してよいか |
|---|---|
| `src/**` `index.html` `public/sw.js` `public/manifest.webmanifest` `tools/**` | **ここを直す** |
| `public/icons/**` `public/favicon.png` | **手で編集しない**（`npm run icons` の生成物） |
| `public/ai/*.onnx` `src/ai/labels.json` | **手で編集しない**（`tools/ai-model/` の生成物。作り方は `docs/ai-model.md`） |
| `dist/**` | **手で編集しない**（`npm run build` の生成物） |

**アイコンの原本は `tools/src-icon.png` の1枚だけ**です。
ここを差し替えて `npm run icons` を走らせると、全サイズが作り直されます。

---

## 開発

```bash
npm ci
npm run dev        # 開発サーバー（Service Worker は登録しない）
npm run build      # dist/ を作り、sw.js の版と先読み一覧を埋める
npm run preview    # dist/ を配って確かめる
npm run icons      # tools/src-icon.png から全サイズを作り直す
```

### 出す前に通すもの

```bash
npm run lint           # 読みこみ忘れた名前・React の決まり
npm test               # 計算と、AI の答え方と、重みのファイル
npm run build
npm run check          # 品質ゲート（CI と同じもの）
npm run verify-gate    # 検査そのものが働いていることを確かめる
```

### 実ブラウザで測る（読むだけでは分からないもの）

`playwright` が要ります（`npm i -g playwright` でも `npm i -D playwright` でも動きます）。

```bash
npm run preview &                       # 別の端末で
npm run measure                         # 既定の宛先は http://localhost:4173/
npm run measure -- --url http://127.0.0.1:4173/   # 宛先を変えるとき
npm run measure:pwa                     # サーバーは自分で起こすので preview は不要
npm run measure:csp                     # 同上
```

- `measure` … すべての画面を、3 つの大きさ（1366×768・375×667・320×568）で開いて、
  **コントラスト比**・**タップ領域 44px**・**横へのはみ出し**を測る。
  画面を足したら、`tools/measure.mjs` の `SCREENS` にも足す。足し忘れた画面は測られない
- `measure:pwa` … 登録・初回リロード・更新・他アプリのキャッシュ・圏外を測る。
  **圏外はサーバーを止めて作る。**`setOffline` はページ側にしか効かず、
  Service Worker は本物のサーバーへ取りに行ってしまうため
- `measure:csp` … インラインの `<script>` と許していない CDN が
  **実際に止まること**を見る

---

## リリース手順

1. `src/**` を直す
2. `npm run build`
   - `sw.js` の `APP_VERSION` は**中身から自動で作られる**ので、手で上げる必要はない。
     中身が1バイトでも変われば必ず変わり、変わらなければ変わらない
3. `npm run check` と `npm run verify-gate` を通す
4. 表示や PWA を触ったなら `npm run measure` / `measure:pwa` / `measure:csp` を走らせ、
   結果を AUDIT.md に反映する
5. `main` に入ると GitHub Actions が `dist/` を GitHub Pages へ出す

---

## 気をつけること

### 同一オリジンを共有している

旧配信元の `gigayama.github.io` は数十個のアプリが**同じオリジンを共有**していました。同居する配置に戻したときのため:

- `manifest` の `id` / `scope` / `start_url` は
  **`/DigitalCloset/` の絶対パス**にしてあります。省略すると別アプリと取り違えられます
- `sw.js` は `caches.keys()` を全消ししません。
  `digital-closet-` で始まるキャッシュだけを消します。
  全消しすると**他のアプリがオフラインで起動しなくなります**
- `localStorage.clear()` は使いません。自アプリの接頭辞のキーだけを扱います

### CSP を触るとき

`index.html` の CSP は `script-src 'self'` です。
**`'unsafe-inline'` を足して解決してはいけません。**それでは入れた意味がほとんど無くなります。
インラインの `<script>` と `onclick=` は使えないので、外部ファイルと `addEventListener` にします。

`connect-src` は `'self'` だけです。AI も端末の中で動くので、外の宛先は 1 つもありません。
別の宛先へ問い合わせる機能を足すときは、ここも足さないと**黙って止まります**。

`frame-ancestors` は `<meta>` では無視されるので書いていません。
埋め込みを止めるには HTTP ヘッダーが要りますが、GitHub Pages では足せません。
独自ドメインや CDN を挟むときに設定してください。

### データベースの版を上げない

`GigaClosetDB` の版は **2 のまま**です。使っている人の端末にもう在るものなので、
版を上げると、圏外で前の版の画面が開いたときに中身を読めず、「全 0 件」に見えます。
あとから足した置き場所は、別のデータベース（`GigaClosetMore`）に入れています。

保存は、必ず `src/closet.jsx` の操作を通してください。書きこみが**終わったことを確かめてから**
画面を変えるので、「保存しました」と出たのに残っていない、ということが起きません。

### 画面を足すとき

1. `src/views/` に 1 ファイル作る（`export default`）。行き先に書いた項目が props で届く
2. `src/App.jsx` の `load` と `TITLES` に足す
3. `tools/measure.mjs` の `SCREENS` に足す

窓や大きい写真は `Dialog`・`PhotoViewer` を使うと、端末の「戻る」で閉じます。
戻ってきたときに残したい値は `useKept` に入れます（`src/nav.jsx`）。

### Service Worker の登録位置

登録は `src/main.jsx` の**一番外側**で行っています。
React の `useEffect` に移すと、effect が走る時点で `load` はもう終わっているため、
リスナーが二度と呼ばれず**黙って登録されなくなります**。
`src/pwa.js` の `readyState` の分岐を消さないでください。

新しい版は**押されるまで切り替わりません**（`sw.js` は `install` で `skipWaiting` しない）。
服の登録や AI との相談の途中で画面が入れ替わると、打ちかけの入力が消えるためです。

---

## 制限

- **1つの端末の中だけ**で完結します。端末をまたいだ同期はありません。
  機種を変えるときは設定画面の書き出し・読み込みを使ってください
- iOS Safari は、使っていない状態が7日続くと、**服の写真や記録もふくめて**消すことがあります（ITP。
  `localStorage` だけでなく IndexedDB も対象です）。ホーム画面に追加したアプリは対象外です。
  ただし、Safari で開いたときとホーム画面から開いたときは**保存場所が別**なので、
  追加する前に書き出して、追加したほうで読みこみます（設定の画面にも案内が出ます）
- 写真の AI は、はじめて使うときに約 50MB を読みます。40 人が同時に使いはじめると約 2GB です。
  一度読めば、アプリを更新しても読み直しません
- GitHub Pages の通信量の目安は月 100GB です。新しく AI を使う人が月に 2,000 人を超えるころに見直しが要ります
- 写真の AI は WebAssembly の SIMD に対応したブラウザが要ります（iOS は 16.4 から）。
  対応していない端末では、写真の AI だけが使えません

---

## ライセンス

MIT License / Copyright (c) 2026 GIGAyama
</content>
</invoke>
