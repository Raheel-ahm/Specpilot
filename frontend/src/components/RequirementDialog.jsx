import { useLayoutEffect, useRef } from 'react';

export default function RequirementDialog({ label, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} role="dialog" aria-label={label}
      className="m-auto max-h-none w-full max-w-none bg-transparent p-0 text-brand-text backdrop:bg-stone-900/20"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex h-dvh items-center justify-center p-4"
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        {children}
      </div>
    </dialog>
  );
}
