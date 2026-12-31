import { useCloset } from '../../closet.jsx';
import { useToast } from '../../ui/toast.jsx';

/** 手放した服を、クローゼットに戻す。まちがえて押しても、手放した日と手放し方ごと「元に戻す」で返せる。 */
export const useRestore = () => {
  const { patchItems } = useCloset();
  const showToast = useToast();
  return async (item) => {
    const undo = await patchItems([{ id: item.id, disposedAt: null, disposedHow: '' }]);
    if (undo) showToast(`「${item.name}」を、クローゼットに戻しました`, 'success', { action: { label: '元に戻す', run: undo } });
    return undo;
  };
};
