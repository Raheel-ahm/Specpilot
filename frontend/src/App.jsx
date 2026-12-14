import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import WorkspaceLoader from './components/WorkspaceLoader';
import LoginPage from './modules/auth/LoginPage';
import RegisterPage from './modules/auth/RegisterPage';
import ForgotPasswordPage from './modules/auth/ForgotPasswordPage';
import VerifyOtpPage from './modules/auth/VerifyOtpPage';
import ResetPasswordPage from './modules/auth/ResetPasswordPage';
import LinkGooglePage from './modules/auth/LinkGooglePage';
import ManagerDashboardPage from './modules/dashboard/ManagerDashboardPage';
import ClientInvitePage from './modules/client/ClientInvitePage';
import ClientLoginPage from './modules/client/ClientLoginPage';
import ClientForgotPasswordPage from './modules/client/ClientForgotPasswordPage';
import ClientVerifyOtpPage from './modules/client/ClientVerifyOtpPage';
import ClientResetPasswordPage from './modules/client/ClientResetPasswordPage';
import ClientLayout from './modules/client/ClientLayout';
import ClientOverviewPage from './modules/client/ClientOverviewPage';
import ClientProjectDetailsPage from './modules/client/ClientProjectDetailsPage';
import ClientDocumentsPage from './modules/client/ClientDocumentsPage';
import ClientConsultationPage from './modules/client/ClientConsultationPage';
import ClientRequirementsPage from './modules/client/ClientRequirementsPage';
import ClientNotificationsPage from './modules/client/ClientNotificationsPage';
import ClientSettingsPage from './modules/client/ClientSettingsPage';

function SessionLoader() {
  return <WorkspaceLoader session label="Opening your workspace" />;
}

function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (role && user.role !== role) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function ClientProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionLoader />;
  if (!user || user.role !== 'client') {
    const project = location.pathname === '/client/dashboard/project'
      ? new URLSearchParams(location.search).get('project') : null;
    return <Navigate to="/client/login" replace state={{ project }} />;
  }
  return children;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <SessionLoader />;
  return user?.role === 'engineer' ? <Navigate to="/dashboard" replace /> : children;
}

function ClientGuestOnly({ children }) {
  const { user, loading } = useAuth();
  const project = useLocation().state?.project;
  if (loading) return <SessionLoader />;
  const target = project ? '/client/dashboard/project?project=' + encodeURIComponent(project) : '/client/dashboard';
  return user?.role === 'client' ? <Navigate to={target} replace /> : children;
}

function ClientWorkspaceRoutes() {
  return (
    <>
      <Route index element={<Navigate to="overview" replace />} />
      <Route path="overview" element={<ClientOverviewPage />} />
      <Route path="project" element={<ClientProjectDetailsPage />} />
      <Route path="documents" element={<ClientDocumentsPage />} />
      <Route path="consultation" element={<ClientConsultationPage />} />
      <Route path="requirements" element={<ClientRequirementsPage />} />
      <Route path="notifications" element={<ClientNotificationsPage />} />
      <Route path="settings" element={<ClientSettingsPage />} />
    </>
  );
}

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      {/* Manager Portal Routes (Preserved) */}
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
      <Route path="/verify-otp" element={<GuestOnly><VerifyOtpPage /></GuestOnly>} />
      <Route path="/reset-password" element={<GuestOnly><ResetPasswordPage /></GuestOnly>} />
      <Route path="/link-google" element={<GuestOnly><LinkGooglePage /></GuestOnly>} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute role="engineer">
            <ManagerDashboardPage />
          </ProtectedRoute>
        }
      />

      {/* Production Client Portal Routes (Strict Client Authorization Required) */}
      <Route path="/client/invite/:token" element={<ClientInvitePage />} />
      <Route path="/client/login" element={<ClientGuestOnly><ClientLoginPage /></ClientGuestOnly>} />
      <Route path="/client/forgot-password" element={<ClientGuestOnly><ClientForgotPasswordPage /></ClientGuestOnly>} />
      <Route path="/client/verify-otp" element={<ClientGuestOnly><ClientVerifyOtpPage /></ClientGuestOnly>} />
      <Route path="/client/reset-password" element={<ClientGuestOnly><ClientResetPasswordPage /></ClientGuestOnly>} />
      <Route
        path="/client/dashboard"
        element={
          <ClientProtectedRoute>
            <ClientLayout authenticatedUser={user} />
          </ClientProtectedRoute>
        }
      >
        {ClientWorkspaceRoutes()}
      </Route>

      {/* Development-Only Isolated UI Preview Routes (Excluded from Production Builds) */}
      {import.meta.env.DEV && (
        <>
          <Route path="/dev/client-preview/invite" element={<ClientInvitePage previewMode />} />
          <Route path="/dev/client-preview/login" element={<ClientLoginPage previewMode />} />
          <Route path="/dev/client-preview/dashboard" element={<ClientLayout previewMode />}>
            {ClientWorkspaceRoutes()}
          </Route>
        </>
      )}

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
