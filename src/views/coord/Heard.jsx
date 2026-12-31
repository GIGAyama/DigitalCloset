import React from 'react';
import { Info } from 'lucide-react';
import { useCloset } from '../../closet.jsx';
import { heard, unmet } from '../../lib/coords.js';

export const Note = ({ children }) => <p className="flex gap-2 text-sm text-gray-800 leading-relaxed px-1"><Info size={18} className="shrink-0 mt-0.5 text-blue-700" aria-hidden="true" /><span className="min-w-0">{children}</span></p>;

/** ことばの要望を、どう読みとったか。使いたいと書いた服が案に無いときは、そのことも書く。 */
export function Heard({ text, outfits }) {
  const { active, byId } = useCloset();
  const got = heard(text);
  if (!got.length) return <Note>「{text}」からは、何も読みとれませんでした。色・服の種類・場面・気温で書くと伝わります。</Note>;
  const { none, out } = unmet(text, outfits, active, byId);
  return (
    <Note>
      「{got.join('・')}」と読みとって選びました。
      {none.length > 0 && <b>{none.join('・')}は、手元に見つかりませんでした。</b>}
      {out.length > 0 && <><b>{out.join('・')}は、案に入りませんでした。</b>必ず使いたい服は、「主役の服」に選んでください。</>}
    </Note>
  );
}
