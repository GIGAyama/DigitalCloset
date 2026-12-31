import React from 'react';

const written = () => { const el = document.activeElement; return el?.closest('[data-form]') ? el : null; };

/**
 * 書いている欄の上に、案内や AI の見立てが出ても、その欄の見えている場所を動かさない。
 * ブラウザにも似たはたらきがあるが、iPhone には無く、いちばん上を見ているときはどの端末でも効かない。
 *
 * 画面が変わる直前の場所を知るには、クラスの getSnapshotBeforeUpdate が要る（同じことのできる hook は無い）。
 */
export class Steady extends React.Component {
  getSnapshotBeforeUpdate() {
    const el = written();
    return el && { el, top: el.getBoundingClientRect().top };
  }

  componentDidUpdate(_props, _state, before) {
    if (!before || before.el !== written()) return;
    const moved = before.el.getBoundingClientRect().top - before.top;
    if (moved) this.props.scroller.current.scrollTop += moved;
  }

  render() { return this.props.children; }
}
