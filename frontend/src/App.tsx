import { lazy, Suspense, type ReactNode } from 'react';
import { Toaster } from 'react-hot-toast';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { CallProvider } from './components/Calls';
import Shell from './components/Shell';
import { Loading } from './components/ui';
import { useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';

// Each page is downloaded when first opened, so the app starts faster
const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Join = lazy(() => import('./pages/Join'));
const Start = lazy(() => import('./pages/Start'));
const Forgot = lazy(() => import('./pages/Forgot'));
const Today = lazy(() => import('./pages/Today'));
const Partners = lazy(() => import('./pages/Partners'));
const Together = lazy(() => import('./pages/Together'));
const SpacePage = lazy(() => import('./pages/SpacePage'));
const PersonPage = lazy(() => import('./pages/PersonPage'));
const Rooms = lazy(() => import('./pages/Rooms'));
const Room = lazy(() => import('./pages/Room'));
const Ask = lazy(() => import('./pages/Ask'));
const QuestionPage = lazy(() => import('./pages/QuestionPage'));
const Messages = lazy(() => import('./pages/Messages'));
const Plan = lazy(() => import('./pages/Plan'));
const Credits = lazy(() => import('./pages/Credits'));
const Profile = lazy(() => import('./pages/Profile'));

function Private({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  return user ? children : <Navigate to="/welcome" replace />;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" toastOptions={{
        duration: 4000,
        style: { background: 'var(--ink)', color: 'var(--bg)', borderRadius: 10, fontWeight: 500 },
      }} />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/welcome" element={<GuestOnly><Landing /></GuestOnly>} />
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/forgot" element={<GuestOnly><Forgot /></GuestOnly>} />
          {/* Not GuestOnly: it sends new members to /start itself */}
          <Route path="/join" element={<Join />} />
          <Route path="/start" element={<Private><Start /></Private>} />

          <Route element={<Private><SocketProvider><CallProvider><Shell /></CallProvider></SocketProvider></Private>}>
            <Route index element={<Today />} />
            <Route path="partners" element={<Partners />} />
            <Route path="together" element={<Together />} />
            <Route path="together/:id" element={<SpacePage />} />
            <Route path="people/:id" element={<PersonPage />} />
            <Route path="rooms" element={<Rooms />} />
            <Route path="rooms/:id" element={<Room />} />
            <Route path="ask" element={<Ask />} />
            <Route path="ask/:id" element={<QuestionPage />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:id" element={<Messages />} />
            <Route path="plan" element={<Plan />} />
            <Route path="credits" element={<Credits />} />
            <Route path="profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
