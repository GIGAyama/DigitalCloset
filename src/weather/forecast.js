/**
 * 天気予報の取りよせ先と、読みとり。画面にも、端末の控えにも触らないので、そのまま確かめられる。
 *
 * 予報は Open-Meteo.com（CC BY 4.0）。登録もキーも要らない。
 * ⚠️ 送るのは、選んだ都市の緯度と経度（0.01 度＝約 1km まで）だけ。服・写真・記録は、決して足さない。
 */
const FROM = 'https://api.open-meteo.com/v1/forecast';
export const SOURCE = 'https://open-meteo.com/';
const DAYS = 7;
// 1 時間ごとに見るもの。1 日のまとめ（daily）だけだと、夜中に少し降るだけの日も「雨の日」になる。
const HOURLY = { t: 'temperature_2m', chance: 'precipitation_probability', mm: 'precipitation', cm: 'snowfall', code: 'weather_code', wind: 'wind_speed_10m' };

export const forecastUrl = ({ lat, lng }) => `${FROM}?${new URLSearchParams({
  latitude: lat, longitude: lng, hourly: Object.values(HOURLY).join(), daily: 'temperature_2m_max,temperature_2m_min', wind_speed_unit: 'ms', timezone: 'Asia/Tokyo', forecast_days: DAYS,
})}`;

const number = (v) => (Number.isFinite(v) ? v : null);
const known = (list) => list.filter((v) => v !== null);

/**
 * 返ってきたものから、使うところだけを取り出す。日付 → { max, min, t, chance, mm, cm, code, wind }（max と min のほかは、0 時からの 24 個）。
 * 形がちがう・中身が無いときは、例外を投げる。先の日で、まだ気温の出ていない日は入れない。
 */
export const readForecast = (json) => {
  const { hourly, daily } = json || {};
  if (!Array.isArray(hourly?.time) || !Array.isArray(daily?.time)) throw new Error('予報の形がちがいます');
  const days = {};
  daily.time.forEach((date, n) => {
    const at = /^\d{4}-\d\d-\d\d$/.test(date) ? hourly.time.indexOf(`${date}T00:00`) : -1;
    if (at < 0) return;
    const day = Object.fromEntries(Object.entries(HOURLY).map(([key, name]) => [key, Array.from({ length: 24 }, (_, h) => number(hourly[name]?.[at + h]))]));
    const temps = known(day.t);
    if (temps.length < 12) return;
    days[date] = { max: number(daily.temperature_2m_max?.[n]) ?? Math.max(...temps), min: number(daily.temperature_2m_min?.[n]) ?? Math.min(...temps), ...day };
  });
  if (!Object.keys(days).length) throw new Error('予報の中身がありません');
  return days;
};

// 家を出てから帰るまで、と見る時間。朝 5 時の冷えこみや夜中の雨は、着る服には関わらない。
const START = 7;
const END = 21;
const WINDY = 8;   // 秒速。傘がさしにくく、体が冷えやすくなるくらい
const SNOW = [71, 73, 75, 77, 85, 86];
const FOG = [45, 48];

/**
 * 1 日ぶんを、服を選ぶのに使う形にまとめる。
 *   max・min … その日の最高・最低気温 / low … 出かけている間（7〜21 時）で、いちばん低い気温
 *   rain・snow … 出かけている間に降るか（snow のときは rain も true） / shower … 降るのは少しの間だけか
 *   maybe … 降るかもしれないか / chance … 降水確率（10 きざみ。分からなければ null）
 *   windy … 風が強いか / kind … 絵の種類 / text … 「くもり・15時ごろから雨」
 * hour … いまの時刻（きょうの分だけ渡す）。もうやんだ雨は、数えない。
 */
export const dayWeather = (day, hour = 0) => {
  const from = Math.min(Math.max(START, hour), END - 3);
  const hours = Array.from({ length: END - from }, (_, n) => from + 1 + n);
  const out = known(day.t.slice(START, END + 1));
  // 降水量と降水確率は「その時刻までの 1 時間」の値。15 時の雨は、14 時から降りはじめる。
  const wet = hours.filter((h) => { const [mm, chance] = [day.mm[h] ?? 0, day.chance[h]]; return mm >= 1 || (mm >= 0.1 && (chance ?? 100) >= 30) || (chance ?? 0) >= 60; });
  const sum = (list) => hours.reduce((n, h) => n + (list[h] ?? 0), 0);
  const chances = known(hours.map((h) => day.chance[h]));
  const chance = chances.length ? Math.round(Math.max(...chances) / 10) * 10 : null;
  const rain = wet.length > 0 && (sum(day.mm) >= 0.5 || (chance ?? 0) >= 60);
  const snow = rain && (sum(day.cm) >= 0.5 || wet.filter((h) => SNOW.includes(day.code[h])).length > wet.length / 2);
  const thunder = rain && !snow && wet.some((h) => day.code[h] >= 95);

  // 空もよう。降っていない時間の雲の多さを、ならして見る。
  const codes = known(hours.filter((h) => !wet.includes(h)).map((h) => day.code[h]));
  const dull = codes.map((c) => (c <= 0 ? 0 : c === 1 ? 0.2 : c === 2 ? 0.5 : 1));
  const cloudy = dull.length ? dull.reduce((a, b) => a + b, 0) / dull.length : 1;
  const foggy = codes.filter((c) => FOG.includes(c)).length > codes.length / 2;
  const [sky, word] = foggy ? ['fog', '霧'] : cloudy < 0.35 ? ['sun', '晴れ'] : cloudy < 0.7 ? ['partly', '晴れ時々くもり'] : ['cloud', 'くもり'];

  const fall = snow ? '雪' : thunder ? '雷雨' : '雨';
  const [first, last] = [wet[0] - 1, wet[wet.length - 1]];
  const early = first <= from;
  const late = last >= END - 1;
  const when = !rain ? word
    : wet.length < (last - first) / 2 ? `${word}・時々${fall}`
      : early && late ? fall
        : early ? `${last}時ごろまで${fall}`
          : late ? `${word}・${first}時ごろから${fall}` : `${word}・${first}〜${last}時ごろ${fall}`;
  return {
    max: Math.round(day.max), min: Math.round(day.min), low: Math.round(out.length ? Math.min(...out) : day.min),
    rain, snow, shower: rain && !snow && wet.length <= 4 && sum(day.mm) < 8, maybe: !rain && (chance ?? 0) >= 40, chance, windy: Math.max(0, ...known(hours.map((h) => day.wind[h]))) >= WINDY,
    kind: snow ? 'snow' : thunder ? 'thunder' : rain ? 'rain' : sky, text: when,
  };
};
