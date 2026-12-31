import React from 'react';
import { Chips } from './index.jsx';

// [AI に渡すことば, 見せる文字]。ことばの読み取りは ai/style.js の readRequest が行う。
const SCENES = [['', 'おまかせ'], ['仕事', '仕事・きちんと'], ['動く日', '動く日'], ['休日', '休日・ふだん'], ['デート', 'お出かけ'], ['式典', '式典']];
const WEATHERS = [['', '季節どおり'], ['暑い', '暑い'], ['寒い', '寒い'], ['雪', 'とても寒い'], ['雨', '雨']];

export const NO_SITUATION = { scene: '', weather: '' };
/** 選んだ札の文字。['仕事・きちんと', '寒い']。何も選んでいなければ空の並び。 */
export const situationNames = ({ scene, weather }) => [scene && SCENES.find(([v]) => v === scene)?.[1], weather && WEATHERS.find(([v]) => v === weather)?.[1]].filter(Boolean);
/** 選んだものを、AI に渡す 1 つの文にする。 */
export const requestText = ({ scene, weather }, text = '') => [scene, weather, text.trim()].filter(Boolean).join('、');

/** 場面と、暑さ寒さを選ぶ。予報とちがうと感じたときや、予報を使わないときに、1 回押すだけで伝わるように。forecast … 天気予報に合わせているか */
export function Situation({ value, onChange, forecast = false }) {
  return (
    <div className="space-y-2.5">
      <Chips label="どんな日ですか" options={SCENES} value={value.scene} onChange={(scene) => onChange({ ...value, scene })} />
      <Chips label="暑さ・寒さ" options={forecast ? [['', '予報どおり'], ...WEATHERS.slice(1)] : WEATHERS} value={value.weather} onChange={(weather) => onChange({ ...value, weather })} />
    </div>
  );
}
