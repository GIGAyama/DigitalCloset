/**
 * 天気予報の見せ方。クローゼットの一覧の上と、コーデのタブで使う。
 * ⚠️ 予報を出す所には、必ず Source（予報をくれている所への行き先）を添える。使わせてもらう条件（CC BY 4.0）になっている。
 */
import React from 'react';
import { Cloud, CloudFog, CloudLightning, CloudOff, CloudRain, CloudSnow, CloudSun, Loader2, MapPin, RefreshCw, Sun } from 'lucide-react';
import { ago, ymd } from '../lib/date.js';
import { Button, cx } from '../ui/index.jsx';
import { SOURCE } from './forecast.js';

const LOOKS = {
  sun: [Sun, 'text-amber-600'], partly: [CloudSun, 'text-amber-600'], cloud: [Cloud, 'text-gray-600'], fog: [CloudFog, 'text-gray-600'],
  rain: [CloudRain, 'text-blue-700'], thunder: [CloudLightning, 'text-blue-700'], snow: [CloudSnow, 'text-blue-700'],
};
export function WeatherIcon({ kind, size = 24, className }) {
  const [Icon, color] = LOOKS[kind];
  return <Icon size={size} className={cx('shrink-0', color, className)} aria-hidden="true" />;
}

/** 「晴れ時々くもり・11時ごろから雨か雪」。1 行に入らなければ、まず「・」で分ける。言葉の切れ目だけに任せると、「雪」の 1 文字が次の行に残る。 */
export const Sky = ({ text }) => text.match(/[^・]+・?/g).map((x) => <span key={x} className="inline-block">{x}</span>);

const degree = (n) => `${n < 0 ? '−' : ''}${Math.abs(n)}℃`;
const spoken = (n) => `${n < 0 ? '氷点下' : ''}${Math.abs(n)}度`;
/** 最高・最低気温と降水確率。絵と色だけにせず、言葉を添える。 */
export function Temps({ day, className }) {
  return (
    <span className={className}>
      <span className="sr-only">最高{spoken(day.max)}、最低{spoken(day.min)}{day.chance !== null && `、${day.drop}の確率${day.chance}パーセント`}</span>
      <span aria-hidden="true" className="flex flex-wrap gap-x-2">
        <span className="whitespace-nowrap">最高<b className="text-red-700 ml-0.5">{degree(day.max)}</b></span>
        <span className="whitespace-nowrap">最低<b className="text-blue-700 ml-0.5">{degree(day.min)}</b></span>
        {day.chance !== null && <span className="whitespace-nowrap">{day.drop}<b className="ml-0.5">{day.chance}%</b></span>}
      </span>
    </span>
  );
}

export const Source = ({ className }) => (
  <a href={SOURCE} target="_blank" rel="noopener noreferrer" className={cx('tap-44 text-xs text-gray-600 underline underline-offset-2 hover:text-gray-900', className)}>
    <span className="sr-only">天気予報の出どころ </span>Open-Meteo.com<span className="sr-only">（新しいタブで開きます）</span>
  </a>
);

/** 取れなかったわけ。学校の回線では、知らない宛先が止められていることが多い。 */
const WHY = {
  offline: 'いまは、インターネットにつながっていません。',
  crowded: 'サービスが混み合っています。時間をおくと、また取れます。',
  blocked: '学校や職場の回線では、止められていることがあります。',
};
/** 「きのう21時」のように、予報を取ってきた時刻。 */
export const timeOf = (at) => { const d = new Date(at); const day = ymd(d); return `${day === ymd() ? '' : ago(day, ymd())}${d.getHours()}時`; };

// 氷点下の雪は、傘が無くてもぬれにくい。
const advice = (day) => [
  day.rain && (day.max > 0 || !day.snow) && '傘を忘れずに。',
  day.snow && `足元に${day.max > 0 ? 'も' : ''}気をつけてください。`,
  day.maybe && (day.drop === '雪' ? '雪が降るかもしれません。' : '折りたたみ傘があると安心です。'),
  day.windy && '風が強くなりそうです。',
].filter(Boolean).join('');

/**
 * コーデのタブと設定に置く、天気の欄。
 *   day … 「きょう」か「あした」 / weather … useWeather() の返り値 / onPlace … 都市を選ぶ窓を開く
 */
export function WeatherBox({ day, weather, onPlace, className }) {
  const { place, status, day: sky, at, failed, busy, retry } = weather;
  const box = cx('rounded-2xl border border-gray-100 bg-white shadow-sm px-4 py-3 short:px-3', className);
  if (!place) {
    return (
      <div className={cx(box, 'flex flex-wrap items-center gap-x-3 gap-y-2')}>
        <CloudSun size={28} className="shrink-0 text-amber-600 max-[279px]:hidden short:hidden" aria-hidden="true" />
        <p className="flex-1 basis-40 text-sm text-gray-700 leading-relaxed"><b className="block text-gray-900">天気予報に合わせて選べます</b>都市を選ぶと、その日の気温と雨に合う服にします。</p>
        <Button size="sm" kind="blue" icon={MapPin} data-nav="place" onClick={onPlace}>都市を選ぶ</Button>
      </div>
    );
  }
  const waiting = status === 'loading';
  const tip = sky && advice(sky);
  // 待っている間も、出たあとも、取れなかったときも、下のボタンは同じ所に置く。高さも、なるべく変えない。
  return (
    <div className={box}>
      <div className="flex items-center gap-3 min-h-[2.75rem]">
        {sky ? <WeatherIcon kind={sky.kind} size={36} className="short:hidden" /> : waiting ? <Loader2 size={28} className="shrink-0 mx-1 animate-spin text-gray-500 short:hidden" aria-hidden="true" /> : <CloudOff size={32} className="shrink-0 text-gray-600 short:hidden" aria-hidden="true" />}
        {sky ? (
          <div className="min-w-0">
            <p className="font-bold text-gray-900 leading-snug"><span className="sr-only">{day}の{place.name}は、</span><Sky text={sky.text} /></p>
            <Temps day={sky} className="block text-sm text-gray-700 mt-0.5" />
          </div>
        ) : <p role="status" className="text-sm text-gray-700 leading-relaxed">{waiting ? '天気予報を見ています…' : <><b className="block text-gray-900">天気予報を取れませんでした</b>{WHY[failed]}いまの季節に合わせて選びます。</>}</p>}
      </div>
      {tip && <p className="text-sm text-gray-700 leading-relaxed mt-1.5">{tip}</p>}
      {sky && failed && <p role="status" className="text-xs text-gray-700 leading-relaxed mt-1.5">新しい予報を取れなかったので、{timeOf(at)}の予報です。</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2">
        <Button size="sm" kind="line" icon={MapPin} data-nav="place" aria-label={`${place.name}。都市を変える`} onClick={onPlace}>{place.name}</Button>
        {failed && <Button size="sm" kind="line" icon={RefreshCw} busy={busy} onClick={retry}>もう一度</Button>}
        {sky && <Source className="ml-auto" />}
      </div>
    </div>
  );
}
