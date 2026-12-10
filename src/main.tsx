import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface DeferredInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __happiizDeferredPrompt?: DeferredInstallPromptEvent | null;
  }
}

// Capture Chrome's install prompt immediately so React never misses it on fast loads
window.addEventListener('beforeinstallprompt', (e: Event) => {
  e.preventDefault();
  window.__happiizDeferredPrompt = e as DeferredInstallPromptEvent;
  window.dispatchEvent(new CustomEvent('happiiz:pwa-prompt-ready'));
});

window.addEventListener('appinstalled', () => {
  window.__happiizDeferredPrompt = null;
});

// Register PWA service worker for Chrome installability, offline caching & auto-updates
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void registration.update();
      }
    });
  },
});

createRoot(document.getElementById('root')!).render(<App />);
