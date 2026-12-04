import { useEffect, useState } from 'react';

/**
 * Runs `load` every `intervalMs` while the page is visible, and straight away when the user comes back
 * to the tab. Returns a cleanup function. Polling pauses in background tabs to save battery and data.
 */
export function startLiveUpdates(load, intervalMs) {
  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') load();
  }, intervalMs);
  function onVisible() {
    if (document.visibilityState === 'visible') load();
  }
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onVisible);
  };
}

function ago(ms) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 20) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? '1 min ago' : `${minutes} min ago`;
}

/** "● Updated just now" — turns amber when the last good update is older than `staleAfterMs`. */
export function UpdatedAt({ time, staleAfterMs = 60000 }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);
  if (!time) return null;
  const age = Math.max(0, now - time);
  const stale = age > staleAfterMs;
  return (
    <span className={`live-status${stale ? ' is-stale' : ''}`}
      title={stale ? 'Could not refresh recently. It will keep trying.' : 'This page updates automatically.'}>
      <span className="live-dot" aria-hidden="true" />
      Updated {ago(age)}
    </span>
  );
}
