import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Entwicklung: /api und /health gehen an die lokale API (Port 3000)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
});
