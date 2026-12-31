import React from 'react';
import { yearOf } from '../lib/date.js';
import { Select } from './index.jsx';

const YEARS = 30;

/** 購入年を選ぶ欄。何着もの服に、まとめて同じ年を入れるときに使う。value は '2026' の形。「分からない」は空文字。 */
export function YearSelect({ value, onChange }) {
  const years = Array.from({ length: YEARS }, (_, n) => String(Number(yearOf()) - n));
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {years.map((y) => <option key={y} value={y}>{y}年</option>)}
      {value && !years.includes(value) && <option value={value}>{value}年</option>}
      <option value="">分からない</option>
    </Select>
  );
}
