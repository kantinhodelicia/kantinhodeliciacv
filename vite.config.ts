import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [
        tailwindcss(),
        react(),
        VitePWA({
          registerType: 'autoUpdate',
          devOptions: { enabled: false },
          // Um só manifest: o manifest.json ligado no index.html (ícones PNG locais).
          // O manifest do plugin gerava um segundo manifest.webmanifest com ícones SVG diferentes.
          manifest: false
        })
      ],
      // Nenhuma chave de API é injetada no bundle do cliente. Chaves ficam em api/ (servidor).
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
