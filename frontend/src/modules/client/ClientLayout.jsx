import ProfileMenu from '../../components/ProfileMenu';
import { clearWorkspaceCache } from '../../api/workspaceCache';
import WorkspaceLoader from '../../components/WorkspaceLoader';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const contentRef = useRef(null);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [location.pathname]);

  const [liveUser, setLiveUser] = useState(authenticatedUser);
  const [projects, setProjects] = useState(isDevPreview ? CLIENT_PREVIEW_PROJECTS : []);
  const [workspaceError, setWorkspaceError] = useState(false);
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

  const segment = location.pathname.split('/').filter(Boolean).pop() || 'overview';
  const linkedCode = segment === 'project' && new URLSearchParams(location.search).get('project');
  const unavailable = linkedCode && !projects.some(project => project.projectId === linkedCode);
  useEffect(() => {
    if (linkedCode && !unavailable) setActiveProjectId(linkedCode);
  }, [linkedCode, unavailable]);

  function selectProject(code) {
    if (segment === 'project') navigate({ search: '?project=' + encodeURIComponent(code) });
    setActiveProjectId(code);
  }
  const [initialUnread, setInitialUnread] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState('');
  const notificationRequest = useRef(0);
  const refreshNotifications = useCallback(async () => {
    if (isDevPreview) return;
    const request = ++notificationRequest.current;
    try {
      const data = await fetchClientNotifications();
      if (request !== notificationRequest.current) return;
      setNotifications(data.notifications || []);
      setInitialUnread(null);
    } catch {
      if (request === notificationRequest.current) notify.error('Could not load notifications', 'Please refresh to try again.');
    }
  }, [isDevPreview, notify]);

  const activityProject = useRef('');
  const [revision, setRevision] = useState(0);
  const projectRequest = useRef(0);
  const activeId = useRef(activeProjectId);
  activeId.current = activeProjectId;
  const refreshProjectData = useCallback(
    async (targetProjectId, pageOnly = false) => {
      if (isDevPreview || targetProjectId !== activeId.current) return;
      const request = ++projectRequest.current;
      const documents = targetProjectId && segment === 'documents';
      const shared = targetProjectId && ['requirements', 'notifications'].includes(segment);
      setPageError('');
      setLoadingProjectFiles(Boolean(documents));
      setLoadingPage(Boolean(pageOnly && (shared || segment === 'notifications')));
      try {
        const [summary, fileList, sharedList] = await Promise.all([
          targetProjectId && (!pageOnly || activityProject.current !== targetProjectId) ? fetchClientProjectSummary(targetProjectId) : null,
          documents ? listProjectFiles(targetProjectId) : null,
          shared ? fetchClientSharedRequirements(targetProjectId) : null,
          segment === 'notifications' ? refreshNotifications() : null,
        ]);
        if (request !== projectRequest.current) return;
        if (summary?.project) {
          setProjects(prev => prev.map(p => p.projectId === targetProjectId ? summary.project : p));
          activityProject.current = targetProjectId;
          setActivity(summary.recentActivity || []);
        }
        if (fileList) setFiles(fileList.files || []);
        if (sharedList) {
          const rows = sharedList.requirements || [];
          setRequirements(rows);
          setProjects(prev => prev.map(p => p.projectId === targetProjectId
            ? { ...p, sharedRequirementsCount: rows.length } : p));
        }
      } catch {
        if (request === projectRequest.current) setPageError('Could not load project data. Use refresh to try again.');
      } finally {
        if (request === projectRequest.current) {
          setLoadingProjectFiles(false);
          setLoadingPage(false);
        }
      }
    }, [isDevPreview, segment, refreshNotifications]
  );

  // The profile includes counts, so the overview needs no full lists.
  useEffect(() => {
    if (isDevPreview) return undefined;
    let active = true;
    (async () => {
      try {
        const meData = await fetchClientMe();
        if (!active) return;
        setLiveUser(meData.user);
        const list = meData.projects || [];
        setProjects(list);
        setInitialUnread(meData.unreadNotificationsCount || 0);
        if (list.length > 0) {
          activityProject.current = list[0].projectId;
          setActivity(list[0].recentActivity || []);
          setActiveProjectId((prev) => prev || list[0].projectId);
        }
      } catch {
        if (active) setWorkspaceError(true);
      } finally {
        if (active) setLoadingWorkspace(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isDevPreview]);

  useEffect(() => {
    if (isDevPreview || loadingWorkspace || workspaceError) return;
    refreshProjectData(activeProjectId, true);
    return () => { projectRequest.current += 1; };
  }, [isDevPreview, loadingWorkspace, workspaceError, activeProjectId, refreshProjectData, revision]);

  async function refreshWorkspace() {
    clearWorkspaceCache();
    setRefreshing(true);
    try {
      const data = await fetchClientMe();
      const list = data.projects || [];
      const selected = list.find(p => p.projectId === activeId.current) || list[0];
      setProjects(list);
      setLiveUser(data.user);
      setWorkspaceError(false);
      activityProject.current = selected?.recentActivity ? selected.projectId : '';
      setActivity(selected?.recentActivity || []);
      setInitialUnread(data.unreadNotificationsCount || 0);
      if ((selected?.projectId || '') !== activeId.current) setActiveProjectId(selected?.projectId || '');
      setRevision(n => n + 1);
    } catch {
      notify.error('Could not refresh workspace', 'Please try again.');
    } finally {
      setRefreshing(false);
    }
  }

  const clientUser = isDevPreview ? CLIENT_PREVIEW_USER : liveUser || authenticatedUser;

  const activeProject = useMemo(
    () => projects.find((p) => p.projectId === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const projectFiles = useMemo(
    () => files.filter((f) => f.projectId === activeProject?.projectId),
    [files, activeProject]
  );

  const projectRequirements = useMemo(
    () => requirements.filter((r) => r.projectId === activeProject?.projectId),
    [requirements, activeProject]
  );

  const unreadCount = initialUnread ?? notifications.filter(n => !n.read).length;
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
    setActiveProjectId: selectProject,
    files: projectFiles,
    allFiles: files,
    setFiles,
    loadingProjectFiles,
    refreshProjectData,
    refreshWorkspace,
    refreshing,
    refreshNotifications,
    requirements: projectRequirements,
    conversations,
    setConversations,
    onChatStarted: id => setProjects(prev => prev.map(project =>
      project.id === id ? { ...project, consultationStatus: 'Started' } : project)),
    notifications,
    setNotifications,
    activity: isDevPreview || activityProject.current === activeProjectId ? activity : [],
    appendActivity,
    handleLogout,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden workspace-canvas text-brand-text">
      {isDevPreview && (
        <div className="z-50 flex flex-wrap items-center justify-between gap-2 border-b border-brand-primary/30 bg-berry-100 px-4 py-1.5 text-[11px] font-medium text-brand-dark">
          <span>
            DEV UI Preview &bull; Client Portal Isolated Fixtures
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/dev/client-preview/invite')}
              className="underline hover:text-brand-primary"
            >
              Invite States
            </button>
            <button
              type="button"
              onClick={() => navigate('/dev/client-preview/login')}
              className="underline hover:text-brand-primary"
            >
              Client Sign In
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-brand-text/40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Client Sidebar */}
        <aside
          className={`workspace-nav fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col overflow-y-auto overscroll-contain [&>*]:shrink-0 bg-brand-dark text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* SpecPilot Client Brand */}
          <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/15">
                <Icon name="logo" className="h-4 w-4 text-white" strokeWidth={2} />
              </span>
              <div>
                <p className="text-sm font-bold leading-none tracking-tight text-white">SpecPilot</p>
                <p className="mt-1 text-[11px] leading-none text-white/70">Client Portal</p>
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

          {/* Assigned Project Switcher (for Clients invited to 1 or multiple authorized projects) */}
          {projects.length > 0 && (
            <div className="border-b border-white/10 px-4 py-3.5">
              <label
                htmlFor="client-project-switcher"
                className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-white/70"
              >
                Assigned Project
              </label>
              <select
                id="client-project-switcher"
                value={activeProject?.projectId || ''}
                onChange={(e) => {
                  if (!isDevPreview) {
                    activityProject.current = '';
                    setActivity([]);
                    setFiles([]);
                    setRequirements([]);
                  }
                  selectProject(e.target.value);
                  const chosen = projects.find((p) => p.projectId === e.target.value);
                  if (chosen) {
                    notify.info('Project Switched', `Now viewing ${chosen.name} (${chosen.projectId}).`);
                  }
                }}
                className="w-full rounded-lg border border-berry-200 bg-white px-2.5 py-2 text-xs font-semibold text-brand-text outline-none focus:border-berry-400"
              >
                {projects.map((p) => (
                  <option key={p.projectId} value={p.projectId} className="bg-white text-brand-text">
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
                      ? 'nav-selected text-white'
                      : 'text-white/80 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon name={item.icon} className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.showUnread && unreadCount > 0 && (
                  <span className="rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Client Profile Summary & Logout */}
          <div className="border-t border-white/10 p-4">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full profile-initials text-xs font-bold">
                {getInitials(clientUser?.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{clientUser?.name || 'Client'}</p>
                <p className="truncate text-xs text-white/70">{clientUser?.email || ''}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-transparent px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <Icon name={loggingOut ? 'loader' : 'logout'} className={`h-3.5 w-3.5 ${loggingOut ? 'animate-spin' : ''}`} />
              <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div ref={contentRef} className="flex min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {/* Top Bar */}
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
                <h1 className="text-base font-bold text-brand-text">{currentTitle}</h1>
                {activeProject && (
                  <p className="hidden text-xs text-brand-muted sm:block">
                    <span className="font-mono font-semibold text-brand-primary">{activeProject.projectId}</span>
                    {' · '}
                    {activeProject.name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {!isDevPreview && (segment !== 'overview' || workspaceError) && (
                <button type="button" aria-label="Refresh workspace" title="Refresh workspace"
                  className="rounded-lg border border-stone-200 p-2 text-brand-muted hover:bg-brand-bg hover:text-brand-primary"
                  disabled={loadingWorkspace || refreshing} onClick={refreshWorkspace}>
                  <Icon name="refresh" className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
                </button>
              )}
              <NavLink
                to="notifications"
                aria-label="Notifications"
                className="relative rounded-lg border border-stone-200 p-2 text-brand-muted transition-colors hover:bg-brand-bg hover:text-brand-text"
              >
                <Icon name="bell" className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand-primary" />
                )}
              </NavLink>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-tight text-brand-text">{clientUser?.name}</p>
                <p className="text-xs leading-tight text-brand-muted">Client</p>
              </div>
              <ProfileMenu menuId="client-profile" initials={getInitials(clientUser?.name)} email={clientUser?.email}
                loggingOut={loggingOut} openLogoutConfirm={openLogoutConfirm} />
            </div>
          </header>

          {/* Main Workspace Area */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-7 lg:px-8">
            {loadingWorkspace ? (
              <WorkspaceLoader label="Opening your workspace" />
            ) : (
              <>
                {(workspaceError || pageError) && <p role="alert" className="mb-4 text-sm text-brand-primary">{workspaceError ? 'Could not open your workspace. Use refresh to try again.' : pageError}</p>}
                {!workspaceError && (unavailable ? (
                  <p role="alert" className="rounded-xl border bg-white p-5 text-sm">This project is unavailable to this account. Sign in with the assigned client email or choose another project.</p>
                ) : loadingPage || (linkedCode && activeProjectId !== linkedCode)
                  ? <WorkspaceLoader compact label={`Loading ${currentTitle}`} /> : <Outlet context={outletContext} />)}
              </>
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
