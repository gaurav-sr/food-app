import { useEffect, useState } from 'react';
import { CircleCheck, CircleAlert, X } from 'lucide-react';

/*
 * Short notices that pop up at the bottom of the screen and fade out on their own.
 * Call notify('Link copied') from anywhere; <Toaster /> (rendered once in App) shows them.
 */
const listeners = new Set();
let nextId = 1;

export function notify(text, tone = 'success') {
  const toast = { id: nextId++, text, tone };
  listeners.forEach((listener) => listener(toast));
}

const LIFETIME_MS = 3500;

export function Toaster() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    function add(toast) {
      // Keep at most three on screen; the newest goes at the bottom.
      setToasts((current) => [...current.slice(-2), toast]);
      window.setTimeout(() => dismiss(toast.id), LIFETIME_MS);
    }
    listeners.add(add);
    return () => listeners.delete(add);
  }, []);

  function dismiss(id) {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }

  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-note toast-${toast.tone}`}>
          {toast.tone === 'error'
            ? <CircleAlert size={18} aria-hidden="true" />
            : <CircleCheck size={18} aria-hidden="true" />}
          <span>{toast.text}</span>
          <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
