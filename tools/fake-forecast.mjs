/**
 * 実ブラウザで測るときに、天気予報のサービスの代わりに返す、作りものの予報。
 * 本物を呼ぶと、結果が日ごとに変わる。測るたびに、よそのサービスへ手間をかけることにもなる。
 * 形は、本物の返事と同じ（読みとるのは src/weather/forecast.js）。毎日、午後から雨の寒い日。
 */
const DAYS = 8;   // 測る端末の時計が日本時間でないこともあるので、きのうの分から入れる
export const PLACE = { pref: '東京都', name: '新宿区', lat: 35.69, lng: 139.71 };

const fakeForecast = (now = Date.now()) => {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
  const days = Array.from({ length: DAYS }, (_, n) => date.format(now + (n - 1) * 86400000));
  const hourly = (value) => days.flatMap(() => Array.from({ length: 24 }, (_, h) => value(h)));
  const wet = (h) => h > 14 && h <= 20;
  return {
    hourly: {
      time: days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`)),
      temperature_2m: hourly((h) => 3 + Math.max(0, 7 - Math.abs(h - 13))), precipitation_probability: hourly((h) => (wet(h) ? 80 : 10)),
      precipitation: hourly((h) => (wet(h) ? 1.5 : 0)), snowfall: hourly(() => 0), weather_code: hourly((h) => (wet(h) ? 61 : 3)), wind_speed_10m: hourly(() => 3),
    },
    daily: { time: days, temperature_2m_max: days.map(() => 10), temperature_2m_min: days.map(() => 3) },
  };
};
/** route.fulfill() に渡す返事。 */
export const reply = () => ({ headers: { 'access-control-allow-origin': '*' }, json: fakeForecast() });
