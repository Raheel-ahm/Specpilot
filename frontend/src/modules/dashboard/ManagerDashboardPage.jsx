import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  const [activeNav, setActiveNav] = useState('overview');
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
    { id: 'requirements', label: 'Requirement Review', icon: 'review' },
    { id: 'profile', label: 'Profile & Security', icon: 'user' },
  ];

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[#F4F6F9] text-[#172B4D]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#172B4D]/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#163B70] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Lockup */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
              <Icon name="logo" className="h-4 w-4 text-white" strokeWidth={2} />
            </span>
            <div>
              <p className="text-sm font-bold leading-none tracking-tight text-white">SpecPilot</p>
              <p className="mt-1 text-[11px] leading-none text-blue-200">Manager Workspace</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="rounded-md p-1 text-blue-200 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Manager dashboard navigation">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-200/70">
            Workspace
          </p>
          {navItems.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1E4F91] text-white ring-1 ring-white/15'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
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
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3478C5] text-xs font-bold text-white">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
              <p className="truncate text-xs text-blue-200">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={loggingOut}
            onClick={openLogoutConfirm}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60"
          >
            <Icon name={loggingOut ? 'loader' : 'logout'} className={`h-3.5 w-3.5 ${loggingOut ? 'animate-spin' : ''}`} />
            <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-slate-200 p-2 text-[#172B4D] hover:bg-[#F4F6F9] lg:hidden"
            >
              <Icon name="menu" className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-bold text-[#172B4D]">
                {activeNav === 'overview'
                  ? 'Manager Overview'
                  : activeNav === 'projects'
                  ? 'Projects'
                  : activeNav === 'requirements'
                  ? 'Requirement Review'
                  : 'Profile & Security'}
              </h1>
              <p className="hidden text-xs text-[#64748B] sm:block">
                AI-Driven Software Requirements Management Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight text-[#172B4D]">{user?.name}</p>
              <p className="text-xs leading-tight text-[#64748B]">Engineer / Manager</p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E4F91] text-xs font-bold text-white">
              {getInitials(user?.name)}
            </div>
            <button
              type="button"
              disabled={loggingOut}
              onClick={openLogoutConfirm}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#172B4D] transition-colors hover:bg-[#F4F6F9] disabled:opacity-60"
            >
              <Icon name={loggingOut ? 'loader' : 'logout'} className={`h-3.5 w-3.5 text-[#64748B] ${loggingOut ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{loggingOut ? 'Signing out...' : 'Logout'}</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-7 lg:px-8">
          {/* Welcome Banner */}
          <div className="mb-6 rounded-xl border border-[#1E4F91]/15 bg-[#1E4F91] px-6 py-6 text-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">
                  Authenticated Manager Session
                </p>
                <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                  Welcome back, {user?.name}
                </h2>
                <p className="mt-1.5 max-w-2xl text-sm text-blue-100">
                  Your SpecPilot Manager account is active. Manage your projects, collaborate with Clients, review submitted documents, and analyze software requirements from your workspace.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/25">
                <Icon name="shieldCheck" className="h-4 w-4 text-emerald-300" />
                Role: {user?.role}
              </span>
            </div>
          </div>

          {activeNav === 'projects' ? (
            <ManagerProjectsSection
              onOpenRequirements={(projId) => {
                setReviewProjectId(projId || '');
                setActiveNav('requirements');
              }}
            />
          ) : activeNav === 'requirements' ? (
            <ManagerRequirementReviewSection initialProjectId={reviewProjectId} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Live Profile Details from MongoDB Atlas */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#172B4D]">Account & Profile Information</h3>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Verified live from your MongoDB Atlas Manager record
                    </p>
                  </div>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    Active
                  </span>
                </div>

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Full Name</dt>
                    <dd className="font-semibold text-[#172B4D]">{user?.name}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Email Address</dt>
                    <dd className="font-medium text-[#172B4D]">{user?.email}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Assigned Role</dt>
                    <dd className="font-medium capitalize text-[#172B4D]">
                      {user?.role} <span className="text-xs text-[#64748B]">(Manager)</span>
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Sign-In Methods</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {(user?.authProviders || ['local']).map((provider) => (
                        <span
                          key={provider}
                          className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-[#1E4F91]"
                        >
                          {provider === 'google' ? 'Google' : 'Email & Password'}
                        </span>
                      ))}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Account Created</dt>
                    <dd className="font-medium text-[#172B4D]">{formatDateTime(user?.createdAt)}</dd>
                  </div>
                  <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
                    <dt className="text-xs font-medium text-[#64748B]">Last Password Reset</dt>
                    <dd className="font-medium text-[#172B4D]">
                      {user?.passwordChangedAt ? formatDateTime(user.passwordChangedAt) : 'Not reset since registration'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Live Security Activity Log */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                <div className="mb-4 border-b border-slate-100 pb-3.5">
                  <h3 className="text-sm font-bold text-[#172B4D]">Recent Security Activity</h3>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Recorded authentication events on your account
                  </p>
                </div>

                {user?.recentActivity?.length > 0 ? (
                  <ul className="space-y-3">
                    {user.recentActivity.map((entry, idx) => (
                      <li key={idx} className="flex items-start gap-3 rounded-lg bg-[#F4F6F9] px-3.5 py-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[#1E4F91] ring-1 ring-slate-200">
                          <Icon name="shieldCheck" className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#172B4D]">
                            {entry.details || entry.action}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            {formatDateTime(entry.timestamp)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#64748B]">No recent authentication events recorded yet.</p>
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
