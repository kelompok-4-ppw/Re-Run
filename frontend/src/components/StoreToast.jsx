import { useCallback, useEffect, useRef, useState } from 'react';

// Toast kanan atas selama 4 detik (sesuai komponen Toast di Figma)
export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const show = useCallback((type, title, text) => {
    clearTimeout(timer.current);
    setToast({ type, title, text, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [toast, show, () => setToast(null)];
}

export default function StoreToast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={`st-toast ${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'} key={toast.key}>
      <span className="st-toast-dot" aria-hidden="true" />
      <div>
        <strong>{toast.title}</strong>
        {toast.text && <p>{toast.text}</p>}
      </div>
      <button type="button" aria-label="Close" onClick={onClose}>&times;</button>
    </div>
  );
}
