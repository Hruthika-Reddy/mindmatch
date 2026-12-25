import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API only accepts requests from port 3000, so don't switch to another one.
  // This host makes both localhost and 127.0.0.1 work, from this computer only.
  server: { port: 3000, strictPort: true, host: '127.0.0.1' },
  test: { environment: 'jsdom' },
});
