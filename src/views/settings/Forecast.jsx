import React, { useState } from 'react';
import { CloudSun } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { Card, Heading } from '../../ui/index.jsx';
import { usePlaceDialog } from '../../weather/PlaceDialog.jsx';
import { WeatherBox } from '../../weather/Weather.jsx';
import { SOURCE } from '../../weather/forecast.js';
import { useWeather } from '../../weather/store.js';
import { keep, recall } from '../closet/memory.js';

const Out = ({ to, children }) => <a href={to} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-gray-900">{children}<span className="sr-only">（新しいタブで開きます）</span></a>;
const CC = () => <Out to="https://creativecommons.org/licenses/by/4.0/deed.ja">CC BY 4.0</Out>;

/** その日のおすすめの設定。天気予報の都市と、一覧の上に出すかどうか。外へ送るものと、もとにしたデータの名前も、ここに書く。 */
export function Forecast() {
  const { today } = useCloset();
  const weather = useWeather(today);
  const [dialog, askPlace] = usePlaceDialog();
  const [on, setOn] = useState(() => recall('picks') !== 'off');
  const flip = (e) => {
    const next = e.target.checked;
    setOn(next);
    keep('picks', next ? '' : 'off');
    if (next) keep('picks_closed', '');   // きょう閉じたあとでも、すぐに出す
  };
  return (
    <Card>
      <Heading icon={CloudSun}>きょうのおすすめ</Heading>
      <WeatherBox day="きょう" weather={weather} onPlace={askPlace} className="!border-gray-200 !shadow-none" />
      <label className="flex items-start gap-3 mt-4 min-h-[44px] cursor-pointer">
        <input type="checkbox" checked={on} onChange={flip} className="shrink-0 w-6 h-6 accent-blue-700" />
        <span className="text-sm text-gray-700 leading-relaxed"><b className="block text-gray-900">クローゼットの一覧の上にも出す</b>出さないときも、「コーデ」で見られます。</span>
      </label>
      <p className="text-xs text-gray-600 mt-3 leading-relaxed">天気予報を取るために送るのは、選んだ都市の位置だけです。服や写真、記録は送りません。都市を選ばなければ、何も送りません。</p>
      <p className="text-xs text-gray-600 mt-2 leading-relaxed">予報は <Out to={SOURCE}>Open-Meteo.com</Out>（<CC />）のものを、短くまとめています。都市の位置は、国土交通省「位置参照情報」と <Out to="https://www.geonames.org/">GeoNames</Out>（<CC />）をもとにしています。</p>
      {dialog}
    </Card>
  );
}
