import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The notification server (./server) runs on :4000. During development every
// request to /api is proxied there, so the frontend never deals with CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // lets you open the studio from your phone on the same Wi-Fi
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1600,
  },
});
