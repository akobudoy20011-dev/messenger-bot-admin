import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  preview: {
    host: '0.0.0.0',
    // Keep API traffic on the dashboard origin. The backend's host-only session
    // cookies are then stored as first-party cookies by Safari and other browsers.
    proxy: {
      '/api': {
        target: process.env.ECLIPSE_BACKEND_ORIGIN || 'https://mess-bot-42u4.onrender.com',
        changeOrigin: true,
        secure: true,
      },
    },
    // Render provides the public hostname at runtime.
    allowedHosts: [
      'gmeetroom.pntr.dev',
      'messenger-bot-admin-f4fu.onrender.com',
      process.env.RENDER_EXTERNAL_HOSTNAME || 'localhost',
    ],
  },
});
