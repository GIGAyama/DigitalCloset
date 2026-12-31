import React from 'react';
import { AlertCircle, Download, RefreshCw } from 'lucide-react';
// はじめから読んでおく。困ったときに、あとから読みこめるとは限らない。
import { exportBackup } from '../lib/exportBackup.js';

/**
 * 思わぬ不具合で画面が真っ白になるのを防ぐ。
 * 服の写真と記録はこの端末にしか無いので、ここからでも書き出せるようにしておく。
 */
export class ErrorBoundary extends React.Component {
  state = { error: null, note: '' };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error) { console.error(error); }

  save = async () => {
    try {
      await exportBackup();
      this.setState({ note: '書き出しました。ファイルは、大事に取っておいてください。' });
    } catch { this.setState({ note: '書き出せませんでした。画面を開き直してから、もう一度お試しください。' }); }
  };

  render() {
    const { error, note } = this.state;
    if (!error) return this.props.children;
    const look = 'w-full min-h-[48px] px-4 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2';
    return (
      <div role="alert" className="max-w-sm mx-auto px-6 py-16 text-center">
        <AlertCircle size={44} className="mx-auto mb-4 text-red-700" aria-hidden="true" />
        <p className="text-lg font-bold text-gray-900">この画面を表示できませんでした</p>
        <p className="text-sm text-gray-700 mt-2 mb-6 leading-relaxed">登録した服と記録は、端末に残っています。画面を開き直してください。</p>
        <div className="space-y-2.5">
          <button type="button" onClick={() => location.reload()} className={`${look} bg-gray-900 text-white`}><RefreshCw size={18} aria-hidden="true" />開き直す</button>
          <button type="button" onClick={this.save} className={`${look} bg-gray-100 text-gray-800`}><Download size={18} aria-hidden="true" />念のため、記録を書き出す</button>
        </div>
        {note && <p role="status" className="text-sm text-gray-800 mt-4">{note}</p>}
        <p className="text-xs text-gray-600 mt-6 break-words">{String(error.message || error).slice(0, 200)}</p>
      </div>
    );
  }
}
