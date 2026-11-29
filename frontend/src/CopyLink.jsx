import { useState } from 'react';

export default function CopyLink({ url, label = 'Copy link' }) {
  const [result, setResult] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  }

  return <div className="copy-link">
    <button type="button" className="secondary-button" onClick={copy}>{label}</button>
    {result === 'copied' && <span className="dish-feedback" role="status">Link copied.</span>}
    {result === 'manual' && <input className="share-input" aria-label={label} value={url}
      readOnly onFocus={(event) => event.target.select()} />}
  </div>;
}

export function foodLink(id) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('food', id);
  url.hash = 'community';
  return url.href;
}
