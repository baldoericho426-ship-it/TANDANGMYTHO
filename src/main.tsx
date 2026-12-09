import { createRoot, type Root } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';

declare global {
  interface Window {
    __TANDANG_BOOTED__?: boolean;
    __TANDANG_SHOW_BOOT_ERROR__?: (msg: string) => void;
    __TANDANG_REACT_ROOT__?: Root;
  }
}

window.__TANDANG_BOOTED__ = true;

try {
  const rootEl = document.getElementById('root');
  if (rootEl) {
    const root = window.__TANDANG_REACT_ROOT__ ?? createRoot(rootEl);
    window.__TANDANG_REACT_ROOT__ = root;
    root.render(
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
