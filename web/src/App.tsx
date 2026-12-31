import { createContext, useContext, useEffect, useState } from 'react';
import { SignIn, UserButton, useAuth } from '@clerk/react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router';
import { CircleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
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

  if (!isLoaded) return <Loading />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  if (error) return (
    <Centered>
      <Alert variant="destructive" className="max-w-md">
        <CircleAlertIcon />
        <AlertTitle>Could not reach the server</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    </Centered>
  );
  if (!me) return <Loading />;
  return (
    <MeContext.Provider value={me}>
      <Outlet />
    </MeContext.Provider>
  );
}

function AdminLayout() {
  const me = useMe();
  if (me?.role !== 'admin') return <Navigate to="/" replace />;
  // buttonVariants() gives us the shadcn button look as class names, so a link can wear it
  const tab = ({ isActive }: { isActive: boolean }) =>
    buttonVariants({ variant: isActive ? 'secondary' : 'ghost', size: 'sm' });
  return (
    <div className="min-h-full bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          <Link to="/" className="rounded-sm font-semibold tracking-tight">HueDesk</Link>
          <span className="hidden text-sm text-muted-foreground sm:inline">Admin</span>
          <nav className="ml-2 flex gap-1 sm:ml-4">
            <NavLink to="/admin/documents" className={tab}>Documents</NavLink>
            <NavLink to="/admin/conversations" className={tab}>Conversations</NavLink>
          </nav>
          <div className="ml-auto flex items-center"><UserButton /></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6"><Outlet /></main>
    </div>
  );
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex min-h-full items-center justify-center bg-muted/40 p-4">{children}</div>
);

const Loading = () => (
  <Centered>
    <div className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> Loading…</div>
  </Centered>
);

export default function App() {
  return (
    <Routes>
      {/* withSignUp keeps "Sign up" on this page (at /sign-in/create) instead of Clerk's own website, so it gets our theme */}
      <Route path="/sign-in/*" element={<Centered><SignIn withSignUp routing="path" path="/sign-in" forceRedirectUrl="/" /></Centered>} />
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
