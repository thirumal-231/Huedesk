import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import { shadcn } from '@clerk/ui/themes';
import { BrowserRouter } from 'react-router';
import App from './App';
import './index.css';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
if (!PUBLISHABLE_KEY) throw new Error('Set VITE_CLERK_PUBLISHABLE_KEY in web/.env');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* the shadcn theme makes Clerk's screens read our colours from index.css */}
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} appearance={{ theme: shadcn, variables: { colorInput: 'var(--background)' } }}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ClerkProvider>
  </StrictMode>,
);
