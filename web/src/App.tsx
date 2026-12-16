import { createContext, useContext, useEffect, useState } from 'react';
import { SignIn, UserButton, useAuth } from '@clerk/react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router';
import { useApi, type Me } from './lib/api';
import Chat from './pages/Chat';
import Documents from './pages/admin/Documents';
import Conversations from './pages/admin/Conversations';

const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

function Protected() {
  const { isLoaded, isSignedIn } = useAuth();
  const { request } = useApi();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isSignedIn) request<Me>('/me').then(setMe).catch((e) => setError(e.message));
  }, [isSignedIn, request]);

  if (!isLoaded) return <Centered>Loading…</Centered>;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  if (error) return <Centered>Could not reach the server: {error}</Centered>;
  if (!me) return <Centered>Loading…</Centered>;
  return (
    <MeContext.Provider value={me}>
      <Outlet />
    </MeContext.Provider>
  );
}

function AdminLayout() {
  const me = useMe();
  if (me?.role !== 'admin') return <Navigate to="/" replace />;
  const tab = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 rounded-md text-sm ${isActive ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-200'}`;
  return (
    <div className="min-h-full">
      <header className="flex items-center gap-3 border-b bg-white px-4 py-3">
        <Link to="/" className="font-semibold text-indigo-600">HueDesk</Link>
        <span className="text-slate-400">/ Admin</span>
        <nav className="ml-4 flex gap-1">
          <NavLink to="/admin/documents" className={tab}>Documents</NavLink>
          <NavLink to="/admin/conversations" className={tab}>Conversations</NavLink>
        </nav>
        <div className="ml-auto"><UserButton /></div>
      </header>
      <main className="mx-auto max-w-6xl p-4"><Outlet /></main>
    </div>
  );
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full items-center justify-center p-6 text-center text-slate-500">{children}</div>
);

export default function App() {
  return (
    <Routes>
      <Route path="/sign-in/*" element={<Centered><SignIn routing="path" path="/sign-in" forceRedirectUrl="/" /></Centered>} />
      <Route element={<Protected />}>
        <Route path="/" element={<Chat />} />
        <Route path="/c/:conversationId" element={<Chat />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="documents" replace />} />
          <Route path="documents" element={<Documents />} />
          <Route path="conversations" element={<Conversations />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
