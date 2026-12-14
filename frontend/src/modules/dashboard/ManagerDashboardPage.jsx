import ProfileMenu from '../../components/ProfileMenu';
import ManagerWorkspace from './ManagerWorkspace';
import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import Icon from '../../components/icons';
import LogoutConfirmModal from '../../components/LogoutConfirmModal';
import ManagerProjectsSection from './ManagerProjectsSection';
import ManagerRequirementReviewSection from './ManagerRequirementReviewSection';

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'M'
  );
}

export default function ManagerDashboardPage() {
  const { user, logout } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const clientKey = new URLSearchParams(location.search).get('client');
  const activeNav = clientKey ? 'clients' : location.state?.managerPage || 'overview';
  const [pendingOnly, setPendingOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const content = useRef(null);
  function openPage(page, client = '') {
    setCreating(page === 'create');
    const managerPage = page === 'create' ? 'projects' : page;
    navigate(client ? '/dashboard?client=' + encodeURIComponent(client) : '/dashboard', {
      state: { managerPage },
      replace: !client && !clientKey,
    });
    setPendingOnly(false);
    setMobileMenuOpen(false);
    if (content.current) content.current.scrollTop = 0;
  }
  function openReview(id, pending = false) {
    setReviewProjectId(id);
    openPage('requirements');
    setPendingOnly(pending);
  }
  const [reviewProjectId, setReviewProjectId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const openLogoutConfirm = () => {
    if (loggingOut) return;
    setLogoutError('');
    setMobileMenuOpen(false);
    setLogoutModalOpen(true);
  };

  const closeLogoutConfirm = () => {
    if (loggingOut) return;
    setLogoutModalOpen(false);
    setLogoutError('');
  };

  const handleConfirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      await logout();
      setLogoutModalOpen(false);
      navigate('/login', { replace: true, state: { message: 'You have been signed out securely.' } });
    } catch (err) {
      const msg = normalizeApiError(err).message || 'Unable to sign out right now. Please try again.';
      setLogoutError(msg);
      notify.error('Sign Out Failed', msg);
    } finally {
      setLoggingOut(false);
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: 'dashboard' },
    { id: 'projects', label: 'Projects', icon: 'folder' },
    { id: 'clients', label: 'Clients', icon: 'clients' },
    { id: 'requirements', label: 'Requirement Review', icon: 'review' },
    { id: 'profile', label: 'Profile & Security', icon: 'user' },
  ];

  return (
    <div className="flex h-dvh overflow-hidden workspace-canvas text-brand-text">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-brand-text/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`workspace-nav fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col overflow-y-auto overscroll-contain [&>*]:shrink-0 bg-brand-dark text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Lockup */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/15">
              <Icon name="logo" className="h-4 w-4 text-white" strokeWidth={2} />
            </span>
            <div>
              <p className="text-sm font-bold leading-none tracking-tight text-white">SpecPilot</p>
              <p className="mt-1 text-[11px] leading-none text-white/70">Manager Workspace</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="rounded-md p-1 text-white/70 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Manager dashboard navigation">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/70">
            Workspace
          </p>
          {navItems.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  openPage(item.id);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'nav-selected text-white'
                    : 'text-white/80 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon name={item.icon} className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Authenticated Account Summary & Logout */}
        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full profile-initials text-xs font-bold">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
              <p className="truncate text-xs text-white/70">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={loggingOut}
            onClick={openLogoutConfirm}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-transparent px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            <Icon name={loggingOut ? 'loader' : 'logout'} className={`h-3.5 w-3.5 ${loggingOut ? 'animate-spin' : ''}`} />
            <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div ref={content} data-page={activeNav} className="flex min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-stone-200 bg-white px-5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-stone-200 p-2 text-brand-text hover:bg-brand-bg lg:hidden"
            >
              <Icon name="menu" className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-bold text-brand-text">
                {clientKey ? 'Client details' : activeNav === 'overview' ? 'Manager Overview' : navItems.find(item => item.id === activeNav)?.label}
              </h1>
              <p className="hidden text-xs text-brand-muted sm:block">
                AI-Driven Software Requirements Management Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight text-brand-text">{user?.name}</p>
              <p className="text-xs leading-tight text-brand-muted">Engineer / Manager</p>
            </div>
            <ProfileMenu menuId="manager-profile" initials={getInitials(user?.name)} email={user?.email}
              loggingOut={loggingOut} openLogoutConfirm={openLogoutConfirm} />
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-7 lg:px-8">
          {activeNav === 'overview' || activeNav === 'clients' ? (
            <ManagerWorkspace key={activeNav} page={activeNav} clientKey={clientKey} name={user?.name}
              openPage={openPage} openReview={openReview} />
          ) : activeNav === 'projects' ? (
            <ManagerProjectsSection initialCreate={creating} onOpenRequirements={openReview} />
          ) : activeNav === 'requirements' ? (
            <ManagerRequirementReviewSection initialProjectId={reviewProjectId} pendingOnly={pendingOnly} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Live Profile Details from MongoDB Atlas */}
              <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-7">
                <div className="mb-4 flex items-center justify-between border-b border-stone-100 pb-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-brand-text">Account & Profile Information</h3>
                    <p className="mt-0.5 text-xs text-brand-muted">
                      Verified live from your MongoDB Atlas Manager record
                    </p>
                  </div>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    Active
                  </span>
                </div>

                <dl className="divide-y divide-stone-100 text-sm">
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Full Name</dt>
                    <dd className="font-semibold text-brand-text">{user?.name}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Email Address</dt>
                    <dd className="font-medium text-brand-text">{user?.email}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Assigned Role</dt>
                    <dd className="font-medium capitalize text-brand-text">
                      {user?.role} <span className="text-xs text-brand-muted">(Manager)</span>
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Sign-In Methods</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {(user?.authProviders || ['local']).map((provider) => (
                        <span
                          key={provider}
                          className="rounded-md bg-berry-50 px-2 py-0.5 text-xs font-semibold text-brand-primary"
                        >
                          {provider === 'google' ? 'Google' : 'Email & Password'}
                        </span>
                      ))}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Account Created</dt>
                    <dd className="font-medium text-brand-text">{formatDateTime(user?.createdAt)}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-brand-muted">Last Password Reset</dt>
                    <dd className="font-medium text-brand-text">
                      {user?.passwordChangedAt ? formatDateTime(user.passwordChangedAt) : 'Not reset since registration'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Live Security Activity Log */}
              <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-5">
                <div className="mb-4 border-b border-stone-100 pb-3.5">
                  <h3 className="text-sm font-bold text-brand-text">Recent Security Activity</h3>
                  <p className="mt-0.5 text-xs text-brand-muted">
                    Recorded authentication events on your account
                  </p>
                </div>

                {user?.recentActivity?.length > 0 ? (
                  <ul className="space-y-3">
                    {user.recentActivity.map((entry, idx) => (
                      <li key={idx} className="flex items-start gap-3 rounded-lg bg-brand-bg px-3.5 py-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-brand-primary ring-1 ring-stone-200">
                          <Icon name="shieldCheck" className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-brand-text">
                            {entry.details || entry.action}
                          </p>
                          <p className="mt-0.5 text-[11px] text-brand-muted">
                            {formatDateTime(entry.timestamp)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-brand-muted">No recent authentication events recorded yet.</p>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        loading={loggingOut}
        error={logoutError}
        portalLabel="Manager Workspace"
        onCancel={closeLogoutConfirm}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}
