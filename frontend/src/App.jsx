import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppLayout from './components/AppLayout';
import ProjectLayout from './components/ProjectLayout';
import ComingSoon from './components/ComingSoon';
import LoginPage from './modules/auth/LoginPage';
import RegisterPage from './modules/auth/RegisterPage';
import ProjectsPage from './modules/projects/ProjectsPage';
import ConsultationPage from './modules/consultation/ConsultationPage';
import AcquisitionPage from './modules/acquisition/AcquisitionPage';
import NlpPage from './modules/nlp/NlpPage';
import ReviewPage from './modules/review/ReviewPage';

function Protected({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function GuestOnly({ children }) {
  const { user } = useAuth();
  return user ? <Navigate to="/projects" replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />

      <Route element={<Protected><AppLayout /></Protected>}>
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<ProjectLayout />}>
          <Route index element={<Navigate to="upload" replace />} />
          <Route path="consultation" element={<ConsultationPage />} />
          <Route path="upload" element={<AcquisitionPage />} />
          <Route path="nlp" element={<NlpPage />} />
          <Route path="review" element={<ReviewPage />} />
          <Route path=":module" element={<ComingSoon />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/projects" replace />} />
    </Routes>
  );
}
