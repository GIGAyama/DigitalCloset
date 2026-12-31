import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [
    // ⚠️ theme.screens に足さないこと。形のちがう画面幅が混ざると、min-[400px]: のような書き方が使えなくなる。
    plugin(({ addVariant }) => {
      // 横向きのスマホ。高さが無いので、写真と入力を左右に並べるときに使う。
      addVariant('short', '@media (orientation: landscape) and (max-height: 480px) and (min-width: 560px)');
      // マウスのある端末。「ここに落とす」のような、指ではできない操作の案内を出す。
      addVariant('mouse', '@media (hover: hover) and (pointer: fine)');
    }),
  ],
}
