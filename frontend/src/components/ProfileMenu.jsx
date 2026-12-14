import { useEffect, useRef, useState } from 'react';
import Icon from './icons';

export default function ProfileMenu({ menuId, initials, email, loggingOut, openLogoutConfirm }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const avatarRef = useRef(null);
  useEffect(() => {
    if (!profileOpen) return;
    function dismiss(event) {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        avatarRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [profileOpen]);
  return (
    <div ref={profileRef} className="relative">
      <button
        ref={avatarRef}
        type="button"
        aria-label="Profile menu"
        aria-expanded={profileOpen}
        aria-controls={profileOpen ? menuId : undefined}
        onClick={() => setProfileOpen(open => !open)}
        className="flex h-9 w-9 items-center justify-center rounded-full workspace-accent text-xs font-bold text-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
      >
        {initials}
      </button>
      {profileOpen && (
        <div id={menuId} className="absolute right-0 top-full z-30 mt-2 w-64 max-w-[85vw] rounded-xl border border-stone-200 bg-white p-2 shadow-lg">
          <p className="break-all border-b border-stone-200 px-3 py-2 text-sm text-brand-text">{email}</p>
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => {
              setProfileOpen(false);
              avatarRef.current?.focus();
              openLogoutConfirm();
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-brand-text hover:bg-brand-bg"
          >
            <Icon name="logout" className="h-4 w-4" />
            Logout
          </button>
        </div>
      )}
    </div>
  );
}
