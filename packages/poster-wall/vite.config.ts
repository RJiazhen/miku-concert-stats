import { labAnimationApi } from './scripts/lab-api'
import { devHost, printDevAccess } from '../../scripts/dev-network.ts'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { posterWall } from './scripts/vite-plugin'

/**
 * Serves the debug lab at `/` so the dedicated dev server has a single page:
 * the poster wall assembly view with its detailed parameter panel.
 */
const labAsIndex = (): Plugin => ({
  name: 'poster-wall-lab-index',
  configureServer: (server) => {
    const http = server.httpServer
    // Wait for Vite to bind so a custom port is also reflected in the QR code.
    http?.once('listening', () => {
      printDevAccess(http.address(), Boolean(server.config.server.https), server.config.base)
    })
    server.middlewares.use((req, _res, next) => {
      if (req.url === '/' || req.url?.startsWith('/?')) req.url = '/lab.html'
      next()
    })
  },
})

export default defineConfig({
  plugins: [posterWall(), vue(), labAsIndex(), labAnimationApi()],
  server: {
    host: devHost(),
    port: 3940,
    strictPort: true,
    hmr: { overlay: false },
  },
  build: {
    rollupOptions: {
      input: { lab: 'lab.html' },
    },
  },
})
