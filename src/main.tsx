import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';

declare global {
  interface Window {
    __TANDANG_BOOTED__?: boolean;
    __TANDANG_SHOW_BOOT_ERROR__?: (msg: string) => void;
  }
}

window.__TANDANG_BOOTED__ = true;

try {
  const rootEl = document.getElementById('root');
  if (rootEl) {
    createRoot(rootEl).render(
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    );
  }
} catch (err) {
  window.__TANDANG_BOOTED__ = false;
  const msg = err instanceof Error ? err.message : String(err);
  window.__TANDANG_SHOW_BOOT_ERROR__?.(`React mount error: ${msg}`);
}
