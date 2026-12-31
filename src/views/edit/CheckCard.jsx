import React, { memo } from 'react';
import { Check, ChevronDown, CircleHelp, Plus, Trash2, ZoomIn } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { NO_NAME, SEASONS, autoName, formErrors, toPrice, yen } from '../../lib/items.js';
import { Button, Card, Chips, Field, Photo, SeasonToggle, Select, cx, inputClass } from '../../ui/index.jsx';
import { isDoubtful, valueOf } from './useCards.js';

const withNow = (list, now) => (now && !list.includes(now) ? [now, ...list] : list);

/**
 * 確かめ待ちの服 1 着。
 * on … { fold, edit, choose, paint, addOption（useCards.js）, ok, detail, remove, view }
 */
export const CheckCard = memo(function CheckCard({ item, card, on }) {
  const { categories, colors } = useCloset();
  const { id } = item;
  const value = valueOf(item, card);
  const guess = card?.guess;
  const auto = autoName(value);
  const name = value.name.trim() || auto;
  const errors = formErrors(value);
  const price = toPrice(value.price);
  const set = (key) => (v) => on.edit(id, { [key]: v });
  const row = (label, options, now, pick) => options.length > 1 && (
    <div className="flex flex-wrap items-start gap-1.5">
      <span className="shrink-0 w-7 pt-2 text-xs font-bold text-gray-700" aria-hidden="true">{label}</span>
      <Chips wrap label={`AIの見立て（${label}）。${name}`} options={options} value={now} onChange={pick} className="flex-1 min-w-[min(9rem,100%)] !gap-1.5 [&>button]:px-3 [&>button]:shrink [&>button]:whitespace-normal" />
    </div>
  );
  const types = guess && row('種類', guess.seen.types.map((t) => [t.key, t.name]), guess.type, (type) => on.choose(id, { type }));
  const tones = guess && row('色', guess.seen.colors.map((c) => [c, c]), guess.color, (color) => on.choose(id, { color }));
  const more = guess ? [['colors', '色', guess.add.color, colors], ['categories', 'カテゴリ', guess.add.category, categories]].filter(([, , add, list]) => add && !list.includes(add)) : [];
  const doubt = isDoubtful(card);
  // 選んだら、次にすることに変える。どの文も 1 行に収まる長さにして、下のボタンを動かさない。
  const ask = types || tones ? ['はっきり分かりませんでした。', '近いものを選んでください'] : [value.category && value.color ? '「これでよい」を押してください' : 'カテゴリと色を選んでください'];
  return (
    // 横向きのスマホでは、左に登録する中身、右に AI の見立てとボタンを並べる。縦につなぐと、「これでよい」までが遠い。
    <Card as="li" data-check={id} aria-label={name} className="scroll-my-4 grid grid-cols-1 gap-3 short:grid-cols-2 short:gap-4 short:p-4">
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => on.view(item)} aria-label={`${name}の写真を大きく見る`} className="relative shrink-0 w-[6.5rem] short:w-20 h-[6.5rem] rounded-2xl overflow-hidden border border-gray-200 active:scale-[0.98] transition">
            <Photo src={item.imageUrl} className="w-full h-full" />
            <span className="absolute right-1 bottom-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center"><ZoomIn size={14} aria-hidden="true" /></span>
          </button>
          <div className="flex-1 min-w-[min(7rem,100%)] space-y-2">
            <Select data-kind="categories" aria-label={`カテゴリ。${name}`} value={value.category || ''} onChange={(e) => set('category')(e.target.value)}>
              <option value="">カテゴリを選ぶ</option>
              {withNow(categories, value.category).map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
            <Select data-kind="colors" aria-label={`色。${name}`} value={value.color || ''} onChange={(e) => on.paint(id, e.target.value)}>
              <option value="">色を選ぶ</option>
              {withNow(colors, value.color).map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          </div>
        </div>
        <input aria-label="名前" value={value.name} onChange={(e) => set('name')(e.target.value)} placeholder={auto === NO_NAME ? '名前（例: 白いTシャツ）' : auto} enterKeyHint="done" className={inputClass} />
        <details open={Boolean(card?.open)} onToggle={(e) => on.fold(id, e.currentTarget.open)} className="group rounded-xl border border-gray-200 bg-gray-50">
          <summary className="min-h-[44px] px-3.5 py-2 flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
            <span className="sr-only">季節・値段・購入年を直す：</span>
            <span className="flex-1 min-w-0">{[value.seasons.join('・') || '季節なし', price === null ? '値段なし' : yen(price), value.purchaseYear ? `${value.purchaseYear}年` : '購入年なし'].join('　')}</span>
            <ChevronDown size={16} className="shrink-0 transition group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-3.5 pb-3.5 space-y-3">
            <SeasonToggle value={value.seasons} onChange={(v) => set('seasons')(SEASONS.filter((s) => v.includes(s)))} />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(6rem,100%),1fr))] gap-2">
              <Field label="価格（円）" error={errors.price}><input inputMode="numeric" data-field="price" aria-invalid={Boolean(errors.price)} value={value.price ?? ''} onChange={(e) => set('price')(e.target.value)} placeholder="例: 3990" className={cx(inputClass, 'bg-white')} /></Field>
              <Field label="購入年" error={errors.purchaseYear}><input inputMode="numeric" maxLength={8} data-field="purchaseYear" aria-invalid={Boolean(errors.purchaseYear)} value={value.purchaseYear} onChange={(e) => set('purchaseYear')(e.target.value)} placeholder="不明" className={cx(inputClass, 'bg-white')} /></Field>
            </div>
          </div>
        </details>
      </div>
      <div className="space-y-3 min-w-0">
        {(types || tones || more.length > 0 || doubt) && (
          <div className={cx('space-y-2', doubt && 'rounded-2xl border border-blue-200 bg-blue-50 p-3 short:p-2.5')}>
            {doubt && (
              <p className="flex items-start gap-1.5 text-xs font-bold text-blue-900 leading-relaxed">
                <CircleHelp size={16} className="shrink-0 mt-px" aria-hidden="true" />
                <span className="min-w-0">{ask.map((t) => <span key={t} className="inline-block max-w-full">{t}</span>)}</span>
              </p>
            )}
            {types}
            {tones}
            {more.map(([kind, label, add]) => <Button key={kind} size="sm" kind="line" icon={Plus} onClick={() => on.addOption(id, kind, add)}>「{add}」を{label}の候補に足す</Button>)}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {/* Enter を押したままにしても、次の服まで済ませない。押すたびに、次の服の同じボタンへ移るので。 */}
          <Button kind="blue" icon={Check} data-ok aria-label={`これでよい。${name}`} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={() => on.ok(item)} className="flex-1 min-w-[min(8rem,100%)] short:min-w-0 short:flex-auto short:!px-2.5 max-[280px]:!px-2">これでよい</Button>
          <Button kind="line" data-nav={`detail-${id}`} aria-label={`くわしく直す。${name}`} onClick={() => on.detail(item)} className="flex-1 min-w-[min(7rem,100%)] short:min-w-0 short:flex-auto short:!px-2.5 max-[280px]:!px-2">くわしく直す</Button>
        </div>
        <Button size="sm" icon={Trash2} aria-label={`この服は登録しない。${name}`} onClick={() => on.remove(item)}>この服は登録しない</Button>
      </div>
    </Card>
  );
});
