import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

// AI の中継の URL。画面のコードと CSP の connect-src の両方に要るので、
// 1 か所（ai.config.json）から作る。片方だけ直すと、黙って通信が止まる。
// 環境変数 AI_ENDPOINT は手元で試すときの上書き用。
const AI_ENDPOINT = process.env.AI_ENDPOINT
  ?? JSON.parse(readFileSync(new URL('./ai.config.json', import.meta.url), 'utf8')).endpoint

const aiEndpoint = {
  name: 'ai-endpoint',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replaceAll('__AI_ORIGIN__', AI_ENDPOINT ? new URL(AI_ENDPOINT).origin : ''),
  },
}

// ⚠️ 入口の HTML はここに並べたものだけが dist/ に出る。
//    privacy.html と terms.html を書き落とすと、置いてあるのに配信物へ入らず、
//    公開先（https://digitalcloset.giga-school.com/privacy.html）で 404 になる。
//    アプリ本体からリンクされていないので、消えても画面では気づけない。
//    ページを増やしたら、必ずここにも足すこと。
export default defineConfig({
  plugins: [react(), aiEndpoint],
  define: { __AI_ENDPOINT__: JSON.stringify(AI_ENDPOINT) },
  base: './',
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy.html', import.meta.url)),
        terms: fileURLToPath(new URL('./terms.html', import.meta.url)),
      },
    },
  },
})
