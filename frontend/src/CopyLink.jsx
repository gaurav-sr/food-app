import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { Button, Form } from 'react-bootstrap';

export default function CopyLink({ url, label = 'Copy link', size }) {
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
    <Button variant="outline-secondary" size={size} onClick={copy}>
      {result === 'copied' ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />} {label}
    </Button>
    {result === 'copied' && <span className="dish-feedback" role="status">Link copied.</span>}
    {result === 'manual' && <Form.Control className="share-input" size={size} aria-label={label} value={url}
      readOnly onFocus={(event) => event.target.select()} />}
  </div>;
}

export function foodLink(id) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('food', id);
  url.hash = 'community';
  return url.href;
}
