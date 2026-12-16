import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import PhotoCapture from './components/PhotoCapture';
import MeetroomPage from './components/MeetroomPage';
import { registerEclipseServiceWorker } from './registerSW';
import './index.css';
import './eclipse-foundation.css';
import './deadpool-background.css';
import './deadpool-override.css';
import './dashboard-polish.css';
import './operations-hub.css';
import './ops-dark-skin.css';
import './eclipse-dark-final.css';
import './readable.css'; // Keep readability overrides last in the stylesheet cascade.
import './ec.css'; // Final ECLIPSE OPS visual layer — intentionally loaded last.
import './meetroom.css';

class DashboardErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Dashboard render crash]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: '100vh', padding: '24px', background: '#09090d', color: '#f4f4f5', fontFamily: 'system-ui, sans-serif' }}>
          <section style={{ maxWidth: '720px', margin: '10vh auto', padding: '24px', border: '1px solid #3f3f46', borderRadius: '16px', background: '#151519' }}>
            <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '12px' }}>Dashboard hit an error</h1>
            <p style={{ color: '#d4d4d8', marginBottom: '12px' }}>The page hit a rendering error. The dashboard stays visible so the failure can be diagnosed instead of appearing completely blank.</p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: '12px', borderRadius: '8px', background: '#09090d', color: '#fda4af', fontSize: '12px' }}>{this.state.error.message}</pre>
            <button type="button" onClick={() => window.location.reload()} style={{ marginTop: '12px', padding: '10px 14px', borderRadius: '8px', background: '#e5e7eb', color: '#111827', fontWeight: 600 }}>Reload dashboard</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const root = document.getElementById('root');

if (!root) {
  throw new Error('ECLIPSE root element is missing.');
}

registerEclipseServiceWorker();

// Meetroom's public links live on their dedicated hostname. Do not let its
// short meeting-code or /gmeet routes override routes on the dashboard host.
const hostname = window.location.hostname.toLowerCase();
const isMeetroomHost = hostname === 'gmeetroom.pntr.dev';
const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
const isMeetCodePath = isMeetroomHost && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(pathname);
// Keep camera capture on its explicit route; short share codes are Meetroom-only.
const isPhotoCapture = isMeetroomHost && (pathname === '/capture' || isMeetCodePath);
const isMeetroomHome = isMeetroomHost && pathname === '/gmeet';
const page = isPhotoCapture
  ? <PhotoCapture />
  : isMeetroomHome
    ? <MeetroomPage />
    : <App />;

createRoot(root).render(
  <StrictMode>
    <DashboardErrorBoundary>{page}</DashboardErrorBoundary>
  </StrictMode>
);
