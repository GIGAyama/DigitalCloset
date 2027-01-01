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
const FOG = [45, 48];

/**
 * 1 日ぶんを、服を選ぶのに使う形にまとめる。
 *   max・low … 出かけている間（7〜21 時）の、いちばん高い気温と低い気温 / min … その日の最低気温
 *   rain … 出かけている間に降るか / snow … 雪がまじるか（rain も true） / mixed … まじるが、雨のほうが多いか（snow も true）
 *   shower … 降るのは少しの間だけか / maybe … 降るかもしれないか
 *   chance … 降水確率（10 きざみ。分からなければ null） / drop … それは「雨」と「雪」のどちらの確率か
 *   windy … 風が強いか / kind … 絵の種類 / text … 「くもり・15時ごろから雨」
 * hour … いまの時刻（きょうの分だけ渡す）。もうやんだ雨は、数えない。
 *
 * ⚠️ 最高気温に、1 日のまとめ（daily）を使わない。寒気が入った日は、夜中の 0 時がいちばん暖かく、昼に合わない薄着を選んでしまう。
 */
export const dayWeather = (day, hour = 0) => {
  const from = Math.min(Math.max(START, hour), END - 3);
  const hours = Array.from({ length: END - from }, (_, n) => from + 1 + n);
  const out = known(day.t.slice(START, END + 1));
  // 降水量と降水確率は「その時刻までの 1 時間」の値。15 時の雨は、14 時から降りはじめる。
  // 確率は、10 きざみにして 60% と見せるもの（55% から）を、雨に数える。「晴れ」と「雨60%」が並ばないように。
  const wet = hours.filter((h) => { const [mm, chance] = [day.mm[h] ?? 0, day.chance[h]]; return mm >= 1 || (mm >= 0.1 && (chance ?? 100) >= 30) || (chance ?? 0) >= 55; });
  const sum = (list) => hours.reduce((n, h) => n + (list[h] ?? 0), 0);
  const chances = known(hours.map((h) => day.chance[h]));
  const chance = chances.length ? Math.round(Math.max(...chances) / 10) * 10 : null;
  const rain = wet.length > 0 && (sum(day.mm) >= 0.5 || (chance ?? 0) >= 60);

  // 降るもののうち、雪がどれだけか（0〜1）。雪 1cm は、とけると 1.4mm ほど。
  // ⚠️ 予報の雪の量だけに頼らない。近い日の分は、0 度あたりで雨と雪を分けただけの値らしく、1〜2 度で降るものがすべて雨になっている（AUDIT.md）。
  //    じっさいは 3 度くらいから雪がまじるので、気温からも見つもって、多いほうを取る。
  const white = (h) => {
    const [mm, cm] = [day.mm[h] ?? 0, day.cm[h] ?? 0];
    return Math.min(1, Math.max(0, cm > 0 ? (cm * 1.4) / mm : 0, (3 - (day.t[h] ?? 3)) / 3));
  };
  const weight = (h) => Math.max(day.mm[h] ?? 0, 0.1);
  const span = wet.length ? wet : hours;
  const share = span.reduce((n, h) => n + white(h) * weight(h), 0) / span.reduce((n, h) => n + weight(h), 0);
  const drop = share >= 0.75 ? '雪' : '雨';
  const snow = rain && share >= 0.15;
  const mixed = snow && drop === '雨';
  const thunder = rain && !snow && wet.some((h) => day.code[h] >= 95);

  // 空もよう。降っていない時間の雲の多さを、ならして見る。
  const codes = known(hours.filter((h) => !wet.includes(h)).map((h) => day.code[h]));
  const dull = codes.map((c) => (c <= 0 ? 0 : c === 1 ? 0.2 : c === 2 ? 0.5 : 1));
  const cloudy = dull.length ? dull.reduce((a, b) => a + b, 0) / dull.length : 1;
  const foggy = codes.filter((c) => FOG.includes(c)).length > codes.length / 2;
  const [sky, word] = foggy ? ['fog', '霧'] : cloudy < 0.35 ? ['sun', '晴れ'] : cloudy < 0.7 ? ['partly', '晴れ時々くもり'] : ['cloud', 'くもり'];

  const fall = mixed ? '雨か雪' : thunder ? '雷雨' : drop;
  const [first, last] = [wet[0] - 1, wet[wet.length - 1]];
  const early = first <= from;
  const late = last >= END - 1;
  const when = !rain ? word
    : wet.length < (last - first) / 2 ? `${word}・時々${fall}`
      : early && late ? fall
        : early ? `${last}時ごろまで${fall}`
          : late ? `${word}・${first}時ごろから${fall}` : `${word}・${first}〜${last}時ごろ${fall}`;
  return {
    max: Math.round(out.length ? Math.max(...out) : day.max), min: Math.round(day.min), low: Math.round(out.length ? Math.min(...out) : day.min),
    rain, snow, mixed, drop, shower: rain && !snow && wet.length <= 4 && sum(day.mm) < 8, maybe: !rain && (chance ?? 0) >= 40, chance, windy: Math.max(0, ...known(hours.map((h) => day.wind[h]))) >= WINDY,
    kind: !rain ? sky : thunder ? 'thunder' : drop === '雪' ? 'snow' : 'rain', text: when,
  };
};
