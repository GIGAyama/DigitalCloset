import React from 'react';

/**
 * 日本語の文を、ことばの途中で折り返さない。| の所だけで折り返す。
 *   <Words>写真がまだありません。|なくても登録できます。</Words>
 */
export const Words = ({ children }) => children.split('|').map((w) => <span key={w} className="inline-block">{w}</span>);
