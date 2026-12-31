/**
 * 続けて 2 回押したときの見はり（src/ui/press.js）の確かめ。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// 画面が無いので、使う分だけをまねる。
globalThis.Element = class { constructor(nav) { this.dataset = nav ? { nav } : {}; } closest() { return this; } };
const handlers = {};
globalThis.window = { addEventListener: (type, fn) => { handlers[type] = fn; }, removeEventListener: (type) => { delete handlers[type]; } };
const { shield, watchPresses } = await import('../src/ui/press.js');
watchPresses();

let now = 10_000;
/** wait ミリ秒あけて、el を (x, y) で押す。hold は、押してからはなすまで。受けつけたら true。 */
const press = (el, { wait = 0, hold = 60, x = 100, y = 100 } = {}) => {
  now += wait;
  handlers.pointerdown({ timeStamp: now, clientX: x, clientY: y });
  now += hold;
  return click(el);
};
const click = (el) => {
  let ok = true;
  handlers.click({ target: el, timeStamp: now, preventDefault: () => { ok = false; }, stopPropagation: () => {} });
  return ok;
};
const button = (nav) => new Element(nav);
const rest = () => { now += 5000; };

test('同じ場所のものが入れかわった直後は、2 回目を受けつけない。ゆっくり押す人の 2 回目も', () => {
  for (const hold of [60, 380]) {
    rest(); assert.ok(press(button(), { hold }));
    assert.ok(!press(button(), { wait: 150 }), `${hold} ミリ秒押した人`);
    assert.ok(!press(button(), { wait: 150 }), '3 回目も');
    assert.ok(press(button(), { wait: 450 }), '間があけば、受けつける');
  }
});

test('同じボタン・同じ役目のボタン・離れた所は、続けて押せる', () => {
  const plus = button();
  rest(); assert.ok(press(plus)); assert.ok(press(plus, { wait: 80 })); assert.ok(press(plus, { wait: 80 }));
  rest(); assert.ok(press(button('next'))); assert.ok(press(button('next'), { wait: 80 }), '画面ごと入れかわった「次の服」');
  assert.ok(!press(button('prev'), { wait: 80 }), '役目がちがえば、受けつけない');
  rest(); assert.ok(press(button())); assert.ok(press(button(), { wait: 80, x: 160 }), '離れた所');
});

test('shield のあとは、同じボタンでも、少しの間は受けつけない', (t) => {
  const el = button();
  rest(); assert.ok(press(el));
  t.mock.method(performance, 'now', () => now); shield();
  assert.ok(!press(el, { wait: 100 }));
  assert.ok(press(el, { wait: 100, x: 300 }), '離れた所は、受けつける');
  assert.ok(press(el, { wait: 500 }));
});

test('キーで押したものは、指で押したものと取りちがえない', () => {
  rest(); assert.ok(press(button()));
  now += 50; handlers.pointerdown({ timeStamp: now, clientX: 100, clientY: 100 });   // 押したまま外へずらして、はなした
  now += 50; handlers.keydown({ timeStamp: now });
  assert.ok(click(button()));
});
