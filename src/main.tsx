import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles.css';
import { startLive } from './sync/manager';

// Works offline after the first visit: the service worker keeps the app files on the phone.
try {
  registerSW({ immediate: true });
} catch {
  // Service workers are unavailable in some embedded views. The app still runs, just not offline.
}

startLive();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
