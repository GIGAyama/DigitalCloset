import React, { useId, useMemo } from 'react';
import { Check } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { ALL, NONE, countFilters, filterItems } from '../../lib/items.js';
import { choiceText, choicesOf, stayCount, stayText } from '../../lib/shelf.js';
import { Button, Chips, Dialog, Select, cx } from '../../ui/index.jsx';

const NAMES = { category: 'カテゴリ', color: '色', season: '季節', place: '置き場所', year: '購入年', brand: 'ブランド' };
/** 候補がこれより多いときは、ボタンを並べずに一覧から選ぶ形にする（ブランドの多い人）。 */
const MANY = 12;

function Group({ name, choices, value, onChange, children }) {
  const id = useId();
  const text = (c) => choiceText(name, c.value);
  return (
    <div role="group" aria-labelledby={id}>
      <h3 id={id} className="text-sm font-bold text-gray-900 mb-2">{NAMES[name]}</h3>
      {name === 'brand' && choices.length > MANY
        ? <Select aria-labelledby={id} value={value} onChange={(e) => onChange(e.target.value)}>{choices.map((c) => <option key={c.value} value={c.value}>{text(c)}（{c.count}着）</option>)}</Select>
        : <Chips wrap label={NAMES[name]} value={value} onChange={onChange} options={choices.map((c) => [c.value, <React.Fragment key={c.value}>{text(c)} <span className="font-medium">{c.count}<span className="sr-only">着</span></span></React.Fragment>])} />}
      {children}
    </div>
  );
}

const Switch = ({ on, onChange, title, text }) => (
  <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={cx('w-full min-h-[56px] flex items-center gap-3 px-4 py-2 rounded-2xl border text-left transition', on ? 'border-blue-700 bg-blue-50' : 'border-gray-300 bg-white hover:bg-gray-50')}>
    <span className={cx('shrink-0 w-6 h-6 rounded-md border-2 flex items-center justify-center', on ? 'bg-blue-700 border-blue-700 text-white' : 'border-gray-500')}>{on && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
    <span className="min-w-0"><span className="block text-sm font-bold text-gray-900">{title}</span>{text && <span className="block text-xs text-gray-600 leading-snug">{text}</span>}</span>
  </button>
);

/** しぼりこみの窓。選ぶとすぐに数が変わる。「決定」を押すまで分からない、ということが無いように。 */
export default function FilterSheet({ query, onChange, onClear, onClose }) {
  const { active, wears, today, categories, colors } = useCloset();
  const n = useMemo(() => filterItems(active, query, wears, today).length, [active, query, wears, today]);
  const stay = useMemo(() => stayCount(active, query, wears, today), [active, query, wears, today]);
  const groups = useMemo(() => {
    const order = { category: categories, color: colors };
    return Object.keys(NAMES).map((name) => {
      const list = choicesOf(name, active, query, wears, today, order[name]);
      // 「手元にある」は、いちばん多いので先に出す。
      return { name, choices: name === 'place' ? list.sort((a, b) => (b.value === ALL) - (a.value === ALL) || (b.value === NONE) - (a.value === NONE)) : list };
    });
  }, [active, query, wears, today, categories, colors]);
  // 候補が 1 つしか無いものは、選んでも何も変わらないので出さない。
  const [head, ...rest] = groups.filter(({ name, choices }) => choices.length > 2 || query[name] !== ALL);
  const group = ({ name, choices }) => (
    <Group key={name} name={name} choices={choices} value={query[name]} onChange={(value) => onChange({ [name]: value })}>
      {name === 'season' && stay > 0 && <div className="mt-3"><Switch on={query.onlySeason} onChange={(onlySeason) => onChange({ onlySeason })} title={`${stayText(query.season, today)}をのぞく（${stay}着）`} text="衣がえで、しまう服を選ぶときに" /></div>}
    </Group>
  );
  return (
    <Dialog open sheet title="しぼりこみ" onClose={onClose} footer={(
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        {countFilters(query) > 0 && <Button className="max-[279px]:w-full" onClick={(e) => { e.currentTarget.nextElementSibling.focus(); onClear(); }}>ぜんぶ外す</Button>}
        <Button kind="main" className="flex-1" onClick={onClose}>{n ? `${n}着を見る` : '合う服がありません'}</Button>
      </div>
    )}>
      <div className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-2">
          <Switch on={query.favorite} onChange={(favorite) => onChange({ favorite })} title="お気に入り" />
          <Switch on={query.idle} onChange={(idle) => onChange({ idle })} title="しばらく着ていない服" text="いまの季節の服で、3か月着ていないもの" />
        </div>
        {head && group(head)}
        <div className="grid gap-5 sm:grid-cols-2">{rest.map(group)}</div>
      </div>
    </Dialog>
  );
}
