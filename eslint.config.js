/**
 * 書きまちがいを見つける検査（npm run lint）。
 * 見た目のそろえ方（空白や引用符）は決めていない。動きを壊すものだけを見る。
 *
 * とくに no-undef。画面をファイルに分けたので、読みこみ忘れた部品の名前は、
 * その画面を開くまで気づけない（組み立ては通ってしまう）。
 */
import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const shared = { 'no-unused-vars': ['error', { args: 'none', varsIgnorePattern: '^React$', caughtErrors: 'none' }] };

export default [
  { ignores: ['dist/', 'tools/out/', 'tools/ai-model/', '.claude/', '.agents/', 'public/giga-app-links.js', 'scripts/lib/giga-v5-checks.mjs'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser } },
    plugins: { 'react-hooks': hooks },
    rules: { ...shared, 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  { files: ['src/**/*.worker.js'], languageOptions: { globals: { ...globals.worker } } },
  { files: ['public/sw.js'], languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker } }, rules: shared },
  { files: ['public/install-hook.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser } }, rules: shared },
  { files: ['*.js', 'scripts/**/*.mjs', 'tools/**/*.mjs', 'test/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } }, rules: shared },
];
