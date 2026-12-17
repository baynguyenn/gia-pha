import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Tách thư viện lớn ra chunk riêng để trình duyệt giữ cache khi chỉ code gia phả đổi.
const nodeModule = (pkg: string) => new RegExp(`[\\\\/]node_modules[\\\\/]${pkg}[\\\\/]`);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: nodeModule('(react|react-dom|scheduler)') },
            { name: 'vendor-supabase', test: nodeModule('@supabase') },
            { name: 'vendor-icons', test: nodeModule('lucide-react') },
          ],
        },
      },
    },
  },
});
