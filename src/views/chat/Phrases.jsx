import React from 'react';

/**
 * 文を、意味の切れ目だけで折り返す。「写真をまねす／る」のように、1 文字だけが次の行に落ちるのを防ぐ。
 *   list … ['写真を', ['まね', 'する']]。中の並びは、それでも入らないほど狭いときの切れ目
 */
export const Phrases = ({ list }) => list.map((part) => <span key={String(part)} className="inline-block">{Array.isArray(part) ? <Phrases list={part} /> : part}</span>);
