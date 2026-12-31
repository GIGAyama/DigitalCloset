import React from 'react';
import { Plus, Shirt } from 'lucide-react';
import { useCloset } from '../closet.jsx';
import { useNav } from '../nav.jsx';
import { Button, Empty } from './index.jsx';

/**
 * 服が足りないときは、白い画面の代わりに、次にすることを出す。足りていれば children を出す。
 *   need … 要る数 / text … 登録すると何ができるか
 */
export function NeedItems({ need = 1, text, children }) {
  const { active } = useCloset();
  const { go } = useNav();
  if (active.length >= need) return children;
  return (
    <Empty icon={Shirt} title={active.length ? `あと${need - active.length}着、服を登録してください` : '先に、服を登録しましょう'} text={text}>
      <Button kind="main" icon={Plus} onClick={() => go({ view: 'add' })}>服を登録する</Button>
    </Empty>
  );
}
