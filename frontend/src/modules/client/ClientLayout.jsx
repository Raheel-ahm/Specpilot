import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/icons';
import LogoutConfirmModal from '../../components/LogoutConfirmModal';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { ensureCsrfToken } from '../../services/authApi';
import {
  fetchClientMe,
  fetchClientNotifications,
  fetchClientProjectSummary,
  fetchClientSharedRequirements,
  logoutClient,
} from '../../services/clientApi';
import { listProjectFiles } from '../../services/projectsApi';
import {
  CLIENT_PREVIEW_ACTIVITY,
  CLIENT_PREVIEW_CONVERSATIONS,
  CLIENT_PREVIEW_FILES,
  CLIENT_PREVIEW_NOTIFICATIONS,
  CLIENT_PREVIEW_PROJECTS,
  CLIENT_PREVIEW_REQUIREMENTS,
  CLIENT_PREVIEW_USER,
} from './clientFixtures';

const CLIENT_NAV_ITEMS = [
  { to: 'overview', label: 'Overview', icon: 'dashboard' },
  { to: 'project', label: 'Project Details', icon: 'briefcase' },
  { to: 'documents', label: 'Documents & Images', icon: 'upload' },
  { to: 'consultation', label: 'AI Consultation', icon: 'chat' },
  { to: 'requirements', label: 'Shared Requirements', icon: 'file' },
  { to: 'notifications', label: 'Notifications', icon: 'bell', showUnread: true },
  { to: 'settings', label: 'Account Settings', icon: 'settings' },
];

const PAGE_TITLES = {
  overview: 'Overview',
  project: 'Project Details',
  documents: 'Documents & Images',
  consultation: 'AI Consultation',
  requirements: 'Shared Requirements',
  notifications: 'Notifications',
  settings: 'Account Settings',
};

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'C'
  );
}

export default function ClientLayout({ previewMode = false, authenticatedUser = null }) {
  const isDevPreview = previewMode && import.meta.env.DEV;
  const { refreshUser } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();

  const [liveUser, setLiveUser] = useState(authenticatedUser);
  const [projects, setProjects] = useState(isDevPreview ? CLIENT_PREVIEW_PROJECTS : []);
  const [loadingWorkspace, setLoadingWorkspace] = useState(!isDevPreview);
  const [loadingProjectFiles, setLoadingProjectFiles] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState(
    isDevPreview ? CLIENT_PREVIEW_PROJECTS[0]?.projectId || '' : ''
  );
  const [files, setFiles] = useState(isDevPreview ? CLIENT_PREVIEW_FILES : []);
  const [requirements, setRequirements] = useState(isDevPreview ? CLIENT_PREVIEW_REQUIREMENTS : []);
  const [conversations, setConversations] = useState(isDevPreview ? CLIENT_PREVIEW_CONVERSATIONS : []);
  const [notifications, setNotifications] = useState(isDevPreview ? CLIENT_PREVIEW_NOTIFICATIONS : []);
  const [activity, setActivity] = useState(isDevPreview ? CLIENT_PREVIEW_ACTIVITY : []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (isDevPreview) return;
    try {
      const data = await fetchClientNotifications();
      setNotifications(data.notifications || []);
    } catch {
      // Non-fatal
    }
  }, [isDevPreview]);

  const refreshProjectData = useCallback(
    async (targetProjectId) => {
      if (isDevPreview || !targetProjectId) return;
      setLoadingProjectFiles(true);
      try {
        const [summaryData, filesData, sharedReqData] = await Promise.all([
          fetchClientProjectSummary(targetProjectId),
          listProjectFiles(targetProjectId),
          fetchClientSharedRequirements(targetProjectId).catch(() => ({ requirements: [] })),
        ]);

        if (summaryData?.project) {
          setProjects((prev) =>
            prev.map((p) => (p.projectId === targetProjectId ? summaryData.project : p))
          );
        }
        setActivity(summaryData?.recentActivity || []);
        setFiles(filesData?.files || []);
        setRequirements(sharedReqData?.requirements || []);
      } catch {
        // Handled cleanly; keep existing state if transient error occurs
      } finally {
        setLoadingProjectFiles(false);
      }
    },
    [isDevPreview]
  );

  // Hydrate authenticated Client profile, assigned projects, and real notifications
  useEffect(() => {
    if (isDevPreview) return undefined;
    let active = true;
    (async () => {
      try {
        const [meData, notifData] = await Promise.all([
          fetchClientMe(),
          fetchClientNotifications().catch(() => ({ notifications: [] })),
        ]);
        if (!active) return;
        setLiveUser(meData.user);
        const list = meData.projects || [];
        setProjects(list);
        setNotifications(notifData.notifications || []);
        if (list.length > 0) {
          setActiveProjectId((prev) => prev || list[0].projectId);
        }
      } catch {
        // Handled by ClientProtectedRoute on session expiry
      } finally {
        if (active) setLoadingWorkspace(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isDevPreview]);

  // Whenever the selected authorized project changes in live mode, fetch real GridFS files & project activity
  useEffect(() => {
    if (isDevPreview || !activeProjectId) return;
    refreshProjectData(activeProjectId);
  }, [isDevPreview, activeProjectId, refreshProjectData]);

  const clientUser = isDevPreview ? CLIENT_PREVIEW_USER : liveUser || authenticatedUser;

  const activeProject = useMemo(
    () => projects.find((p) => p.projectId === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const projectFiles = useMemo(
    () => (isDevPreview ? files.filter((f) => f.projectId === activeProject?.projectId) : files),
    [isDevPreview, files, activeProject]
  );

  const projectRequirements = useMemo(
    () => (isDevPreview ? requirements.filter((r) => r.projectId === activeProject?.projectId) : requirements),
    [isDevPreview, requirements, activeProject]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const segment = location.pathname.split('/').filter(Boolean).pop() || 'overview';
  const currentTitle = PAGE_TITLES[segment] || 'Client Workspace';

  const appendActivity = (title, type = 'files') => {
    setActivity((prev) => [
      { id: `act_${Date.now()}`, title, timestamp: new Date().toISOString(), type },
      ...prev,
    ]);
  };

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
    if (isDevPreview) {
      setLogoutModalOpen(false);
      notify.success('Signed Out', 'You have been signed out securely.');
      navigate('/dev/client-preview/login', { replace: true });
      return;
    }

    setLoggingOut(true);
    setLogoutError('');
    try {
      try {
        await logoutClient();
      } catch (err) {
        const status = err?.response?.status;
        const code = err?.response?.data?.code;
        if (status === 403 && (code === 'CSRF_TOKEN_MISSING' || code === 'CSRF_TOKEN_INVALID')) {
          await ensureCsrfToken();
          await logoutClient();
        } else if (status !== 401) {
          throw err;
        }
      }
      await refreshUser();
      setLogoutModalOpen(false);
      notify.success('Signed Out', 'You have been signed out securely.');
      navigate('/client/login', { replace: true });
    } catch (err) {
      const msg = normalizeApiError(err).message || 'Unable to sign out right now. Please try again.';
      setLogoutError(msg);
      notify.error('Sign Out Failed', msg);
    } finally {
      setLoggingOut(false);
    }
  };

  const handleLogout = openLogoutConfirm;

  const outletContext = {
    isDevPreview,
    clientUser,
    projects,
    activeProject,
    setActiveProjectId,
    files: projectFiles,
    allFiles: files,
    setFiles,
    loadingProjectFiles,
    refreshProjectData,
    refreshNotifications,
    requirements: projectRequirements,
    conversations,
    setConversations,
    notifications,
    setNotifications,
    activity,
    appendActivity,
    handleLogout,
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#F4F6F9] text-[#172B4D]">
      {isDevPreview && (
        <div className="z-50 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E4F91]/30 bg-[#0F2A52] px-4 py-1.5 text-[11px] font-medium text-blue-100">
          <span>
            DEV UI Preview &bull; Client Portal Isolated Fixtures
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/dev/client-preview/invite')}
              className="underline hover:text-white"
            >
              Invite States
            </button>
            <button
              type="button"
              onClick={() => navigate('/dev/client-preview/login')}
              className="underline hover:text-white"
            >
              Client Sign In
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-[#172B4D]/40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Client Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#163B70] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* SpecPilot Client Brand */}
          <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
                <Icon name="logo" className="h-4 w-4 text-white" strokeWidth={2} />
              </span>
              <div>
                <p className="text-sm font-bold leading-none tracking-tight text-white">SpecPilot</p>
                <p className="mt-1 text-[11px] leading-none text-blue-200">Client Portal</p>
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

          {/* Assigned Project Switcher (for Clients invited to 1 or multiple authorized projects) */}
          {projects.length > 0 && (
            <div className="border-b border-white/10 px-4 py-3.5">
              <label
                htmlFor="client-project-switcher"
                className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-blue-200/75"
              >
                Assigned Project
              </label>
              <select
                id="client-project-switcher"
                value={activeProject?.projectId || ''}
                onChange={(e) => {
                  setActiveProjectId(e.target.value);
                  const chosen = projects.find((p) => p.projectId === e.target.value);
                  if (chosen) {
                    notify.info('Project Switched', `Now viewing ${chosen.name} (${chosen.projectId}).`);
                  }
                }}
                className="w-full rounded-lg border border-white/20 bg-[#1E4F91] px-2.5 py-2 text-xs font-semibold text-white outline-none focus:border-blue-300"
              >
                {projects.map((p) => (
                  <option key={p.projectId} value={p.projectId} className="bg-[#163B70] text-white">
                    {p.projectId} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Client-Only Navigation Links */}
          <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Client navigation">
            {CLIENT_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#1E4F91] text-white ring-1 ring-white/15'
                      : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon name={item.icon} className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.showUnread && unreadCount > 0 && (
                  <span className="rounded-full bg-[#3478C5] px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Client Profile Summary & Logout */}
          <div className="border-t border-white/10 p-4">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3478C5] text-xs font-bold text-white">
                {getInitials(clientUser?.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{clientUser?.name || 'Client'}</p>
                <p className="truncate text-xs text-blue-200">{clientUser?.email || ''}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Icon name="logout" className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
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
                <h1 className="text-base font-bold text-[#172B4D]">{currentTitle}</h1>
                {activeProject && (
                  <p className="hidden text-xs text-[#64748B] sm:block">
                    <span className="font-mono font-semibold text-[#1E4F91]">{activeProject.projectId}</span>
                    {' · '}
                    {activeProject.name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <NavLink
                to="notifications"
                aria-label="Notifications"
                className="relative rounded-lg border border-slate-200 p-2 text-[#64748B] transition-colors hover:bg-[#F4F6F9] hover:text-[#172B4D]"
              >
                <Icon name="bell" className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#1E4F91]" />
                )}
              </NavLink>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-tight text-[#172B4D]">{clientUser?.name}</p>
                <p className="text-xs leading-tight text-[#64748B]">Client</p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E4F91] text-xs font-bold text-white">
                {getInitials(clientUser?.name)}
              </div>
            </div>
          </header>

          {/* Main Workspace Area */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8">
            {loadingWorkspace ? (
              <div className="flex flex-col items-center justify-center py-20 text-[#64748B]">
                <Icon name="loader" className="h-6 w-6 animate-spin text-[#1E4F91]" />
                <p className="mt-3 text-sm font-medium">Loading your project workspace...</p>
              </div>
            ) : (
              <Outlet context={outletContext} />
            )}
          </main>
        </div>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        loading={loggingOut}
        error={logoutError}
        portalLabel="Client Portal"
        onCancel={closeLogoutConfirm}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}
