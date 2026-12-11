import '@/app/app.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { Toaster } from 'sonner';

import { PlayerApp } from '@/android/player-app';
import { PlayerFullscreenToggle } from '@/android/player-fullscreen-toggle';
import { NavInputProvider } from '@/app/providers/nav-input-context';
import { TooltipProvider } from '@/shared/components/ui/tooltip';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing application root');
}
const queryClient = new QueryClient();
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <TooltipProvider>
          <NavInputProvider>
            <PlayerApp />
            <PlayerFullscreenToggle />
          </NavInputProvider>
        </TooltipProvider>
        <Toaster richColors />
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>,
);
