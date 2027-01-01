import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { wearDay } from '../src/ai/ask.js';
import { answer, dayToWear } from '../src/ai/chat.js';
import { suggest, readRequest, withWeather } from '../src/ai/style.js';
import { dayWeather, forecastUrl, readForecast } from '../src/weather/forecast.js';
import { PREFS, citiesOf } from '../src/weather/places.js';
import { ymd } from '../src/lib/date.js';
import { tidyItem } from '../src/lib/items.js';

/** Open-Meteo の返事をまねる。wet … { 時刻（0〜23）: 1 時間の降水量 mm } を、毎日くり返す */
const fake = ({ start = '2026-04-10', days = 7, max = 19, min = 9, wet = {}, chance = 80, code = 61, sky = 1, cm = 0, wind = 3, drop = {} } = {}) => {
  const hourly = { time: [], temperature_2m: [], precipitation_probability: [], precipitation: [], snowfall: [], weather_code: [], wind_speed_10m: [] };
  const daily = { time: [], temperature_2m_max: [], temperature_2m_min: [] };
  for (let d = 0; d < days; d += 1) {
    const day = new Date(Date.parse(`${start}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
    daily.time.push(day); daily.temperature_2m_max.push(max); daily.temperature_2m_min.push(min);
    for (let h = 0; h < 24; h += 1) {
      const on = h in wet;
      hourly.time.push(`${day}T${String(h).padStart(2, '0')}:00`);
      hourly.temperature_2m.push(min + (max - min) * Math.max(0, Math.sin(((h - 5) / 19) * Math.PI)));
      hourly.precipitation_probability.push(on ? chance : 10); hourly.precipitation.push(on ? wet[h] : 0); hourly.snowfall.push(on ? cm : 0);
      hourly.weather_code.push(on ? code : sky); hourly.wind_speed_10m.push(wind);
    }
  }
  return { latitude: 35.7, longitude: 139.7, utc_offset_seconds: 32400, timezone: 'Asia/Tokyo', hourly: { ...hourly, ...drop.hourly }, daily: { ...daily, ...drop.daily } };
};
const from = (a, b, mm = 1) => Object.fromEntries(Array.from({ length: b - a + 1 }, (_, n) => [a + n, mm]));
const dayOf = (opt = {}, hour = 0) => dayWeather(Object.values(readForecast(fake(opt)))[0], hour);

test('都市は 47 都道府県の全市区町村。日本の中の位置で、同じ都道府県に同じ名前は無い', () => {
  assert.equal(PREFS.length, 47);
  const all = PREFS.flatMap((pref) => citiesOf(pref).flatMap(({ kind, list }) => list.map((c) => ({ ...c, pref, kind }))));
  assert.equal(all.length, 1741);
  for (const c of all) {
    assert.ok(c.lat > 24 && c.lat < 45.6 && c.lng > 122.9 && c.lng < 145.9, `${c.pref}${c.name} ${c.lat},${c.lng}`);
    assert.match(c.name, c.kind === '区' ? /区$/ : c.kind === '市' ? /市$/ : /[町村]$/);
  }
  for (const pref of PREFS) { const names = all.filter((c) => c.pref === pref).map((c) => c.name); assert.equal(new Set(names).size, names.length, pref); }
  const near = { 北海道札幌市: [43.06, 141.35], 東京都新宿区: [35.69, 139.7], 東京都八丈町: [33.11, 139.79], 愛知県名古屋市: [35.18, 136.91], 大阪府大阪市: [34.69, 135.5], 広島県広島市: [34.39, 132.46], 福岡県福岡市: [33.59, 130.4], 沖縄県那覇市: [26.21, 127.68], 沖縄県与那国町: [24.47, 123.0] };
  for (const [name, [lat, lng]] of Object.entries(near)) {
    const c = all.find((x) => x.pref + x.name === name);
    assert.ok(c && Math.hypot(c.lat - lat, (c.lng - lng) * 0.82) < 0.06, `${name} ${c?.lat},${c?.lng}`);
  }
});

test('予報の取りよせ先には、位置のほか、何も付けない', () => {
  const url = new URL(forecastUrl({ pref: '東京都', name: '新宿区', lat: 35.69, lng: 139.7 }));
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['daily', 'forecast_days', 'hourly', 'latitude', 'longitude', 'timezone', 'wind_speed_unit']);
  assert.deepEqual(['latitude', 'longitude'].map((k) => url.searchParams.get(k)), ['35.69', '139.7']);
  assert.doesNotMatch(decodeURIComponent(url.href), /新宿|東京都/);
});

test('予報を読む。欠けている値は気にせず、形がちがうものは断る', () => {
  const days = readForecast(fake());
  assert.equal(Object.keys(days).length, 7);
  assert.equal(days['2026-04-10'].t.length, 24);
  // 降水確率の無い予報・気温の出ていない先の日
  const none = readForecast(fake({ wet: from(10, 14), drop: { hourly: { precipitation_probability: undefined } } }));
  assert.deepEqual([dayWeather(none['2026-04-10']).rain, dayWeather(none['2026-04-10']).chance], [true, null]);
  const base = fake();
  base.hourly.temperature_2m.fill(null, 24 * 5);
  base.daily.temperature_2m_max[1] = null;
  const some = readForecast(base);
  assert.deepEqual(Object.keys(some).length, 5);
  assert.equal(Math.round(some['2026-04-11'].max), 19, '1 日のまとめが無ければ、1 時間ごとの値から出す');
  for (const bad of [null, {}, 'x', { hourly: {}, daily: {} }, { error: true, reason: 'x' }, { hourly: { time: [] }, daily: { time: [] } }]) assert.throws(() => readForecast(bad));
});

test('1 日のまとめ（出かけている間の雨・雪・風と、空もよう）', () => {
  const say = (opt, hour) => dayOf(opt, hour).text;
  assert.equal(say({}), '晴れ');
  assert.equal(say({ sky: 2 }), '晴れ時々くもり');
  assert.equal(say({ sky: 3 }), 'くもり');
  assert.equal(say({ sky: 45 }), '霧');
  assert.equal(say({ sky: 3, wet: from(0, 23) }), '雨');
  assert.equal(say({ sky: 3, wet: from(16, 23) }), 'くもり・15時ごろから雨');
  assert.equal(say({ wet: from(5, 11) }), '11時ごろまで雨');
  assert.equal(say({ wet: from(13, 15) }), '晴れ・12〜15時ごろ雨');
  assert.equal(say({ sky: 3, wet: { 9: 1, 14: 1, 19: 1 } }), 'くもり・時々雨');
  assert.equal(say({ wet: from(16, 18), code: 95 }), '晴れ・15〜18時ごろ雷雨');
  assert.equal(say({ max: 1, min: -6, wet: from(0, 23), code: 73, cm: 1 }), '雪');
  // 夜中の雨、もうやんだ雨、雨とも言えないほどの雨は、数えない。
  assert.equal(dayOf({ wet: from(0, 5) }).rain, false);
  assert.equal(dayOf({ wet: from(23, 23) }).rain, false);
  assert.equal(dayOf({ wet: from(5, 11) }, 12).rain, false);
  assert.equal(dayOf({ wet: { 10: 0.1 }, chance: 40 }).rain, false);
  assert.equal(dayOf({ wet: from(5, 23) }, 22).rain, true, '夜おそくに開いても、残りの 3 時間を見る');
  assert.deepEqual([dayOf({ wet: from(10, 18, 0), chance: 50 }).rain, dayOf({ wet: from(10, 18, 0), chance: 50 }).maybe], [false, true]);
  assert.equal(dayOf({ wet: from(10, 18, 0), chance: 70 }).rain, true);
  assert.deepEqual([dayOf({ wet: from(16, 18) }).shower, dayOf({ wet: from(9, 18) }).shower, dayOf({ wet: from(16, 18, 5) }).shower], [true, false, false]);
  assert.deepEqual([dayOf({ wind: 9 }).windy, dayOf().windy], [true, false]);
  const cold = dayOf({ max: 8.4, min: -3.6 });
  assert.deepEqual([cold.max, cold.min], [8, -4]);
  assert.ok(cold.low > cold.min, '朝 5 時の冷えこみは、出かける間の気温に入れない');
});

// Open-Meteo.com（CC BY 4.0）から 2027-01-01 に受け取った、本物の 1 日。0 時からの 24 時間。
// 作りものの予報では、きれいな天気しか試せない。寒気が入った日・雨と雪の境目・氷点下の町・「晴れなのに 60%」は、ここで見張る。
const REAL = {
  東京: { max: 14.9, min: 1.1,
    t: '3.7 4.2 4.6 5.3 5.2 4.9 4.8 4.4 4.9 6.8 10.1 12.3 14.8 14.1 13 8.7 6.8 5.3 4.4 3.8 3.1 2.4 1.9 1.5',
    chance: '96 70 35 10 5 9 12 8 1 0 7 18 29 42 54 57 42 18 0 0 0 0 0 0',
    mm: '0.1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0',
    code: '51 1 2 3 2 1 1 0 0 0 0 0 0 0 1 1 0 0 0 0 0 0 0 0' },
  福岡: { max: 9.8, min: 1.5,
    t: '9.8 9.3 9.6 9.3 7.4 6.2 4.9 3.6 2.4 1.5 1.6 1.7 1.8 1.9 2 2 2 1.8 1.9 2.2 2.4 2.6 2.7 2.8',
    chance: '71 84 94 100 99 93 88 89 90 84 62 33 10 2 0 0 0 0 0 0 0 0 0 0',
    mm: '0 0.2 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0',
    code: '3 51 3 2 2 3 3 3 3 3 1 1 1 2 2 1 1 1 1 1 2 2 2 2' },
  金沢: { max: 5, min: 1.1,
    t: '3 2.4 2.8 2.3 1.5 1.4 1.3 1.4 2 2.7 4 4.2 3.5 3.2 3.9 4.8 4.6 4.2 3.8 3.7 3.7 3.7 3.5 3.3',
    chance: '96 96 97 98 99 100 100 98 94 92 92 93 94 96 98 100 100 100 100 100 100 100 100 100',
    mm: '0.2 0.75 0.45 0.65 0.6 0.4 0.2 0.5 0.4 0.2 0.3 0.7 0.7 1.9 1.2 1.3 1 1 1 0.8 0.8 0.8 0.8 0.8',
    cm: '0 0.05 0.04 0.32 0.28 0.14 0.07 0.35 0.07 0 0 0 0 0.42 0.07 0.21 0 0 0 0 0 0 0 0',
    code: '51 53 53 53 85 85 71 85 85 51 51 53 53 85 85 85 55 55 55 53 53 53 53 53' },
  鳥取: { max: 6, min: 0.1,
    t: '2.2 2.4 2.8 3 2.6 2 1.8 2.5 3.6 4.5 4.8 4.9 5 5.2 5.4 5.2 4.5 3.5 2.7 2.5 1.9 1.4 1.3 1.3',
    chance: '24 21 19 18 18 19 20 20 19 20 23 28 35 45 57 65 66 63 61 62 64 65 66 66',
    mm: '0.2 0.1 0.1 0.1 0 0 0 0 0 0 0.1 0.1 0.1 0.3 0.3 0.3 0.5 0.5 0.5 0.2 0.2 0.2 0.4 0.4',
    cm: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.14 0.14 0.14 0.07 0.07 0.07 0.28 0.28',
    code: '51 51 51 51 2 2 45 1 0 0 51 51 51 51 51 51 85 85 85 71 71 71 85 85' },
  長野: { max: 0.9, min: -3,
    t: '-0.9 -1.2 -1.3 -1.8 -2.3 -2.2 -2.6 -2.7 -2.4 -1.7 -1 -0.4 0.3 0.8 0.8 0.3 -0.5 -1.2 -1.6 -1.9 -2.1 -2.3 -2.4 -2.8',
    chance: '100 100 100 100 100 100 100 98 95 90 84 76 69 63 57 51 45 39 33 28 23 20 18 17',
    mm: '0.5 0.3 0.5 0.2 0.1 0.2 0.1 0.1 0.2 0.2 0.2 0.2 0.1 0.1 0.1 0.1 0.1 0.1 0 0.1 0 0 0 0',
    cm: '0.35 0.21 0.35 0.14 0.07 0.14 0.07 0.07 0.14 0.14 0.14 0.14 0 0 0 0 0.07 0.07 0 0.07 0 0 0 0',
    code: '73 73 73 71 71 71 71 71 71 71 71 71 51 51 51 51 71 71 3 71 3 2 1 1' },
  札幌: { max: 0.9, min: -6.9,
    t: '0.7 0.6 0.2 0.2 0.2 0.5 0.8 0.7 0.8 0.7 0.2 -0.3 -0.8 -1.2 -1.7 -2.1 -3.9 -5.4 -6 -6.4 -6.8 -6.7 -6.3 -6.6',
    chance: '100 100 100 100 100 100 100 100 100 100 100 100 100 78 50 33 41 62 78 81 79 78 79 81',
    mm: '0.8 0.6 1.3 1.9 2.1 2.4 1.4 0.8 0.4 0.5 0.4 0.3 0.2 0.1 0 0 0 0 0 0 0 0 0 0',
    cm: '0 0.07 0.63 1.19 1.4 1.61 0.91 0.49 0.28 0.35 0.28 0.21 0.14 0.14 0 0 0 0 0 0 0 0 0 0',
    code: '53 71 73 75 75 75 75 73 73 73 73 73 71 71 2 3 1 1 1 1 2 3 3 3' },
  札幌の晴れ: { max: -6.5, min: -19.5,
    t: '-15.6 -16.5 -17.5 -18.3 -18.8 -19.1 -19 -18.6 -17.7 -16.3 -14 -11.1 -8.9 -8 -7.8 -7.7 -7.7 -7.9 -8.3 -9 -9.8 -10.7 -11.9 -13.2',
    chance: '4 4 4 4 3 2 2 2 3 4 7 11 14 15 15 14 10 5 2 1 3 4 6 8',
    code: '0 1 1 1 1 1 1 1 1 2 2 1 1 1 1 1 1 1 1 1 1 1 1 2' },
};
const real = (name, hour) => dayWeather(Object.fromEntries(['max', 'min', 't', 'chance', 'mm', 'cm', 'code', 'wind'].map((k) => [k, k === 'max' || k === 'min' ? REAL[name][k] : REAL[name][k]?.split(' ').map(Number) || Array(24).fill(0)])), hour);

test('本物の予報を読む（寒気が入った日・雨と雪の境目・氷点下の町・晴れなのに 60%）', () => {
  const look = (name, ...keys) => keys.map((k) => real(name)[k]);
  // 夜中の 0 時が 9.8 度、昼は 3.6 度の日。出かけるころの気温で選ぶ。1〜2 度で降るものは、予報が雨と言っても、雪がまじる。
  assert.deepEqual(look('福岡', 'max', 'low', 'text', 'drop', 'kind'), [4, 2, '10時ごろまで雨か雪', '雨', 'rain']);
  // 少しだけ雪のまじる雨の日、だんだん雪になる日、0〜1 度の霧雨をはさむ雪の日
  assert.deepEqual(look('金沢', 'text', 'rain', 'snow', 'mixed'), ['雨', true, false, false]);
  assert.deepEqual(look('鳥取', 'text', 'rain', 'snow', 'mixed'), ['晴れ時々くもり・11時ごろから雨か雪', true, true, true]);
  assert.deepEqual(look('長野', 'text', 'mixed', 'drop', 'kind'), ['17時ごろまで雪', false, '雪', 'snow']);
  // 降る量の出ていない夜も、氷点下なら雪。晴れの日の降水確率も、雪の確率になる。
  assert.deepEqual([...look('札幌', 'text', 'kind'), real('札幌', 18).text], ['雪', 'snow', '雪']);
  assert.deepEqual([...look('札幌の晴れ', 'text', 'drop', 'chance'), ...look('東京', 'drop')], ['晴れ', '雪', 20, '雨']);
  // 57% は、10 きざみでは 60%。60% と見せる日は、雨の日として選ぶ。
  assert.deepEqual(look('東京', 'chance', 'rain', 'shower', 'text'), [60, true, true, '晴れ・14〜15時ごろ雨']);
  assert.equal(real('東京', 15).rain, false, 'やんだあと');
});

let n = 0;
const it = (name, category, color, seasons = '春夏秋冬', more = {}) => { n += 1; return tidyItem({ id: `w${n}`, name, category, color, seasons: [...seasons], createdAt: Date.UTC(2026, 0, 1), ...more }); };
const CLOSET = [
  it('白いTシャツ', 'トップス', 'ホワイト', '春夏秋'), it('紺のポロシャツ', 'トップス', 'ネイビー', '春夏'), it('水色のシャツ', 'トップス', 'ブルー', '春夏秋'), it('グレーのニット', 'トップス', 'グレー', '秋冬'), it('黒のスウェット', 'トップス', 'ブラック', '春秋冬'),
  it('デニムパンツ', 'ボトムス', 'ブルー'), it('黒のスラックス', 'ボトムス', 'ブラック'), it('ベージュのチノパン', 'ボトムス', 'ベージュ', '春夏秋'),
  it('紺のテーラードジャケット', 'アウター', 'ネイビー', '春秋冬'), it('ベージュのトレンチコート', 'アウター', 'ベージュ', '春秋'), it('黒のダウンジャケット', 'アウター', 'ブラック', '冬'),
  it('白のスニーカー', '靴', 'ホワイト'), it('黒の革靴', '靴', 'ブラック'), it('レインブーツ', '靴', 'ネイビー', '秋冬'),
];
const nameOf = new Map(CLOSET.map((i) => [i.id, i.name]));
/** その日の天気で選んだ案の、服の名前の並び。 */
const picks = (date, opt, { request = '', items = CLOSET, ...more } = {}) => {
  const [y, m, d] = date.split('-').map(Number);
  const list = suggest({ request, weather: dayOf({ start: date, ...opt }), items, today: date, now: new Date(y, m - 1, d, 7), count: 3, ...more });
  return Object.assign(list.map((o) => o.itemIds.map((id) => nameOf.get(id) || id).join('＋')), { reasons: list.map((o) => o.reason) });
};

test('予報に合わせて 3 案を選ぶ（暑い日・寒い日・雨の日・昼と夜の差が大きい日）', () => {
  const all = (list, re) => assert.ok(list.length === 3 && list.every((x) => re.test(x)), list.join(' / '));
  const none = (list, re) => assert.ok(list.length === 3 && !list.some((x) => re.test(x)), list.join(' / '));
  const summer = picks('2026-08-05', { max: 34, min: 26 });
  none(summer, /ニット|スウェット|ジャケット|コート|レインブーツ/);
  const winter = picks('2026-01-15', { max: 8, min: 0 });
  all(winter, /ダウン|テーラード/);
  none(winter, /Tシャツ|ポロ|レインブーツ/);
  assert.match(winter.reasons[0], /朝と夜は\d度くらい/);
  // 梅雨でも、レインブーツ（秋冬の靴に入れてある）をはく。ぬらしたくない白のスニーカーと革靴は選ばない。
  const rain = picks('2026-06-20', { max: 23, min: 18, sky: 3, wet: from(8, 22) });
  all(rain, /レインブーツ/);
  assert.match(rain.reasons[0], /雨の日なので、靴は「レインブーツ」にしました/);
  assert.ok(!rain.reasons.slice(1).some((x) => /レインブーツ/.test(x)), '同じ注意は、くり返さない');
  // 雨用の靴が無ければ、靴は入れずに伝えるか、ぬらさないように言う。
  const none1 = picks('2026-06-20', { max: 23, min: 18, sky: 3, wet: from(8, 22) }, { items: CLOSET.filter((i) => i.name !== 'レインブーツ') });
  assert.match(none1.reasons[0], /雨にぬれてもよいもの|雨でぬらさないように/);
  // にわか雨の日に、長靴までは要らない。
  none(picks('2026-08-06', { max: 33, min: 25, wet: from(16, 18), code: 95 }), /レインブーツ/);
  none(picks('2026-01-15', { max: 14, min: 3, wet: from(15, 15, 0), chance: 57 }), /レインブーツ/);
  const gap = picks('2026-10-20', { max: 21, min: 9 });
  assert.ok(gap.some((x) => /ジャケット|コート/.test(x)), gap.join(' / '));
  assert.ok(gap.reasons.some((x) => /で調節できます/.test(x)), gap.reasons.join(' / '));
  none(picks('2026-10-04', { max: 17, min: 13 }), /ダウン/);
  // 雪の日
  const snow = picks('2026-01-20', { max: 1, min: -7, code: 73, cm: 1, wet: from(0, 23) });
  all(snow, /ダウン.*レインブーツ/);
  assert.match(snow.reasons.join(''), /雪の日なので/);
  assert.match(snow.reasons.join(''), /氷点下/);
  assert.match(picks('2026-01-20', { max: 1, min: -7, code: 73, cm: 1, wet: from(0, 23) }, { request: '寒い日' }).reasons.join(''), /雪の日なので/, '寒さを自分で選んでも、雪は雪');
  // 雨のほうが多い雪の日と、コート 1 枚では足りない寒さの日
  assert.match(picks('2026-01-20', { max: 4, min: 1, code: 85, cm: 0.2, wet: from(0, 23) }).reasons.join(''), /雨や雪の日なので/);
  assert.match(picks('2026-01-20', { max: -6, min: -18 }).reasons[0], /氷点下\d+度くらいです。「.+」の下にも、暖かいものを重ねてください/);
});

test('暑さ寒さを自分で選んだら、予報の気温よりも先にする。雨は、予報からも足す', () => {
  const now = new Date(2026, 3, 10);
  const day = dayOf({ max: 20, min: 12, wet: from(8, 20) });
  const plain = withWeather(readRequest('仕事', now), day, now);
  assert.deepEqual([plain.temp, plain.season, plain.rain, plain.occasion], [20, '春', true, 'formal']);
  const chilly = withWeather(readRequest('寒い日の仕事', now), day, now);
  assert.deepEqual([chilly.temp, chilly.low, chilly.cold, chilly.rain], [null, undefined, true, true]);
  assert.equal(withWeather(readRequest('30度', now), day, now).season, '夏');
  const asked = readRequest('', now);
  assert.equal(withWeather(asked, null, now), asked, '予報が無ければ、そのまま');
  // 風の強い日は、寒いほうへ。1 月の 15 度は、まだ冬の服。
  assert.equal(withWeather(asked, dayOf({ max: 13, min: 8, wind: 10 }), now).season, '冬');
  assert.equal(withWeather(asked, dayOf({ max: 15, min: 9 }), new Date(2026, 0, 15)).season, '冬');
});

test('前に見せた組を外しても、いつも 3 案そろえる。服が多くても、いつかはどの服も出てくる', () => {
  const few = CLOSET.filter((i) => ['白いTシャツ', '水色のシャツ', 'デニムパンツ', '黒のスラックス', '白のスニーカー'].includes(i.name));
  const first = suggest({ items: few, weather: dayOf({ max: 24, min: 17 }), today: '2026-05-10', now: new Date(2026, 4, 10), count: 3 });
  const next = suggest({ items: few, weather: dayOf({ max: 24, min: 17 }), today: '2026-05-11', now: new Date(2026, 4, 11), count: 3, past: first.map((o) => o.itemIds) });
  assert.equal(next.length, 3);
  assert.equal(new Set(next.map((o) => o.itemIds.slice(0, 2).join())).size, 3, '同じ組を 2 度並べない');

  const colors = ['ホワイト', 'ブラック', 'グレー', 'ネイビー', 'ブルー', 'ベージュ'];
  const many = [...Array.from({ length: 30 }, (_, k) => it(`${colors[k % 6]}のシャツ${k}`, 'トップス', colors[k % 6], '春秋')), ...Array.from({ length: 8 }, (_, k) => it(`${colors[k % 6]}のパンツ${k}`, 'ボトムス', colors[k % 6], '春秋')), ...Array.from({ length: 9 }, (_, k) => it(`スニーカー${k}`, '靴', colors[k % 3], '春秋'))];
  const out = new Set();
  let past = [];
  for (let d = 1; d <= 30; d += 1) {
    const today = `2026-04-${String(d).padStart(2, '0')}`;
    const list = suggest({ items: many, weather: dayOf({ max: 19, min: 12 }), today, now: new Date(2026, 3, d), count: 3, past: past.slice(-9) });
    assert.equal(list.length, 3);
    list.forEach((o) => { past = [...past, o.itemIds]; o.itemIds.forEach((id) => out.add(id)); });
  }
  const missing = many.filter((i) => !out.has(i.id)).map((i) => i.name);
  assert.ok(missing.length <= 4, `1 か月で一度も出てこない服: ${missing.join('、')}`);
});

test('都市を選ぶまでは、外へ何も送らない。選んだら 1 回だけ取りに行き、しばらくは控えを使う', async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  const calls = [];
  let reply = async () => ({ ok: true, json: async () => fake({ start: ymd() }) });
  globalThis.fetch = (url, opt) => { calls.push({ url: String(url), opt }); return reply(); };
  const warn = console.warn;
  const clock = Date.now;
  console.warn = () => {};
  try {
    const { loadForecast, setPlace, weatherNow } = await import('../src/weather/store.js');
    await loadForecast(); await loadForecast(true);
    assert.equal(calls.length, 0, '都市を選んでいない');

    const tokyo = { pref: '東京都', name: '新宿区', lat: 35.69, lng: 139.7 };
    await setPlace(tokyo);
    assert.equal(calls.length, 1);
    assert.deepEqual([calls[0].opt.credentials, calls[0].opt.referrerPolicy, calls[0].opt.method, calls[0].opt.body], ['omit', 'no-referrer', undefined, undefined]);
    assert.ok(weatherNow().forecast.days[ymd()]);
    assert.equal(JSON.parse(kept.get('giga_closet_place')).name, '新宿区');
    await loadForecast();
    assert.equal(calls.length, 1, '3 時間は、控えを使う');
    await loadForecast(true);
    assert.equal(calls.length, 2, '押して頼めば、すぐ取りに行く');

    // 待っている間に都市を変えたら、前の都市の返事は使わない。
    let free;
    reply = () => new Promise((done) => { free = () => done({ ok: true, json: async () => fake({ start: ymd(), max: 5 }) }); });
    const old = loadForecast(true);
    const release = free;
    reply = async () => ({ ok: true, json: async () => fake({ start: ymd(), max: 30 }) });
    await setPlace({ pref: '沖縄県', name: '那覇市', lat: 26.21, lng: 127.68 });
    release(); await old;
    assert.equal(weatherNow().forecast.days[ymd()].max, 30);

    // うまくいかなくても、前の予報は残す。続けては取りに行かない。
    reply = async () => ({ ok: false, status: 503 });
    await loadForecast(true);
    assert.deepEqual([weatherNow().failed, weatherNow().forecast.days[ymd()].max], ['blocked', 30]);
    const before = calls.length;
    await setPlace(tokyo);
    assert.deepEqual([weatherNow().forecast, weatherNow().failed, calls.length], [null, 'blocked', before + 1], '都市を変えたら、前の都市の予報は使わない');
    await loadForecast();
    assert.equal(calls.length, before + 1);
    const later = (minutes) => { Date.now = () => clock() + minutes * 60_000; return loadForecast(); };
    await later(4);
    assert.equal(calls.length, before + 1, '5 分は、ひとりでには取り直さない');
    // 回数の上限で断られたら、向こうの言う時刻まで待つ。
    reply = async () => ({ ok: false, status: 429, headers: new Headers({ 'retry-after': '7200' }) });
    await later(6);
    assert.deepEqual([calls.length, weatherNow().failed], [before + 2, 'crowded']);
    await later(6 + 119);
    assert.equal(calls.length, before + 2, '2 時間は、ひとりでには取り直さない');
    reply = async () => ({ ok: false, status: 429, headers: new Headers() });
    await later(6 + 121);
    assert.equal(calls.length, before + 3);
    await later(6 + 121 + 6);
    assert.equal(calls.length, before + 4, '待つ長さが書いてなければ、5 分');
    Date.now = clock;

    await setPlace(null);
    assert.deepEqual([kept.size, weatherNow().place, weatherNow().forecast], [0, null, null], 'やめたら、都市も予報も消す');
    await loadForecast(true);
    assert.equal(calls.length, before + 4);
  } finally {
    console.warn = warn;
    Date.now = clock;
    delete globalThis.localStorage;
  }
});

test('返事の来ないまま止まったら、もう 1 本だけ頼む。つながらなかったときも、2 本まで', async () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const warn = console.warn;
  console.warn = () => {};
  const signals = [];
  const stuck = (signal) => new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); });
  const good = async () => ({ ok: true, json: async () => fake({ start: ymd() }) });
  const bad = async () => { throw new TypeError('Failed to fetch'); };
  let replies = [];
  globalThis.fetch = (url, { signal }) => { signals.push(signal); return replies.shift()(signal); };
  const town = (n) => ({ pref: '東京都', name: `町${n}`, lat: 35 + n / 100, lng: 139 });
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { setPlace, weatherNow } = await import('../src/weather/store.js');
    replies = [stuck, good];
    let done = setPlace(town(1));
    mock.timers.tick(2400);
    await Promise.resolve();
    assert.equal(signals.length, 1, 'すぐには頼まない');
    mock.timers.tick(200);
    await done;
    assert.deepEqual([signals.length, weatherNow().failed, Boolean(weatherNow().forecast)], [2, '', true]);
    assert.ok(signals[0].aborted, '止まっていたほうは、やめる');

    replies = [bad, good];
    await setPlace(town(2));
    assert.deepEqual([signals.length, Boolean(weatherNow().forecast)], [4, true], 'つながらなければ、すぐにもう 1 本');
    replies = [bad, bad];
    await setPlace(town(3));
    assert.deepEqual([signals.length, weatherNow().failed, weatherNow().busy], [6, 'blocked', false], '2 本ともだめなら、あきらめる');

    // 待っている間に都市を変えたら、前の都市の分は、もう頼まない。
    replies = [stuck, good];
    done = setPlace(town(4));
    await setPlace(town(5));
    mock.timers.tick(20_000);
    await done;
    assert.deepEqual([signals.length, weatherNow().forecast.lat], [8, 35.05]);
    await setPlace(null);
  } finally {
    mock.timers.reset();
    console.warn = warn;
    delete globalThis.localStorage;
  }
});

test('相談でも、日にちの書いてある質問には、その日の予報を使う', () => {
  const today = '2026-04-10';   // 金曜日
  const now = new Date(2026, 3, 10, 7);
  assert.deepEqual(['きょうのコーデは？', 'あしたの仕事の服', '明後日は何を着る？', '土曜日のデートの服', '金曜日のコーデ', '来週の月曜日の服', '仕事の日のコーデは？', '土曜日に着た服は？'].map((t) => wearDay(t, today)),
    ['2026-04-10', '2026-04-11', '2026-04-12', '2026-04-11', '2026-04-10', '2026-04-13', '', '']);
  const day = (text, history = []) => dayToWear({ text, history, today, now });
  assert.deepEqual([day('傘はいる？'), day('あしたは雨が降る？'), day('雨が降る日のコーデは？'), day('よく着る服は？')], [today, '2026-04-11', '', '']);

  const weather = dayOf({ start: today, max: 20, min: 12, sky: 3, wet: from(8, 20) });
  const sky = { date: today, name: '札幌市', day: weather };
  const ask = (text, more = {}) => answer({ text, items: CLOSET, today, now, sky, ...more });
  const first = ask('きょうのコーデは？');
  assert.match(first.text, /きょうの札幌市は「.*雨.*」、最高20度・最低12度の予報です。/);
  assert.equal(first.forecast, true);
  assert.ok(first.groups.length === 2 && first.groups.every((g) => g.itemIds.map((id) => nameOf.get(id)).join().includes('レインブーツ')), '雨の日の靴を選ぶ');
  // 「ほかには？」は、もとの質問の日の予報のまま。「寒い日なら？」は、きょうのことではない。
  const history = [{ role: 'user', text: 'きょうのコーデは？' }, { role: 'model', text: first.text, groups: first.groups }];
  assert.deepEqual([day('ほかには？', history), day('寒い日なら？', history)], [today, today]);
  assert.equal(ask('ほかには？', { history }).forecast, true);
  const cold = ask('寒い日なら？', { history });
  assert.ok(!cold.forecast && !/札幌市/.test(cold.text) && cold.groups.length > 0, cold.text);

  assert.match(ask('きょうの天気は？').text, /札幌市は「.*」[^]*傘を持って/);
  assert.match(ask('きょうの天気は？', { sky: { ...sky, day: dayOf({ start: today }) } }).text, /傘は、いらなさそうです/);
  const snowy = (max, min) => ask('傘は要る？', { sky: { ...sky, day: dayOf({ start: today, max, min, code: 73, cm: 1, wet: from(0, 23) }) } }).text;
  assert.match(snowy(3, 0), /傘を持って、すべりにくい靴で/);
  assert.match(snowy(-2, -6), /最高氷点下2度・最低氷点下6度[^]*すべりにくい靴が安心/);
  const none = ask('きょうの天気は？', { sky: null });
  assert.ok(none.unsure && !none.forecast && /都市を選んで/.test(none.text), none.text);
  assert.ok(!ask('きょうのコーデは？', { sky: null }).forecast);
});
