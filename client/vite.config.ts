import { fileURLToPath, URL } from 'node:url'
import { Agent } from 'node:http'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'
import { lucideIconsPlugin } from './build/vite-plugin-lucide-icons'

const apiAgent = new Agent({ keepAlive: true })
/** Lets a second dev client point at a throwaway API instance, so restart testing leaves the main stack alone. */
const apiTarget = process.env.BOOKORBIT_API_TARGET ?? 'http://localhost:6262'
const offlineShellUrl = '__bookorbit_offline_shell'
/** Cache Storage as the service worker sees it: the offline route handlers below run there, not in Node. */
declare const caches: {
  match(request: string, options?: { cacheName?: string; ignoreSearch?: boolean; ignoreVary?: boolean }): Promise<Response | undefined>
}
const localeCatalogModule = /[\\/]src[\\/]locales[\\/]([A-Za-z-]+)\.json(?:\?.*)?$/

/**
 * BookOrbit++: `vite build --mode app` bundles the client into the Android app, whose native code
 * answers the page's `/api` requests. A service worker would only get in the way there.
 */
const APP_MODE = 'app'

function webOnlyPwa(options: Partial<VitePWAOptions>): Plugin[] {
  return VitePWA(options).map((plugin) => ({
    ...plugin,
    apply: (config, env) =>
      env.mode !== APP_MODE && (typeof plugin.apply === 'function' ? plugin.apply(config, env) : !plugin.apply || plugin.apply === env.command),
  }))
}

const appBuildOutput: Plugin = {
  name: 'bookorbitpp:app-build-output',
  apply: (_config, env) => env.mode === APP_MODE,
  config: () => ({ build: { outDir: '../mobile/www', emptyOutDir: true } }),
}

const VIEWPORT_META = /(<meta\s+name="viewport"\s+content=")([^"]*)(")/

/** The app draws under the system bars; Capacitor only lets the WebView go edge to edge for a `viewport-fit=cover` page. */
const appViewportFit: Plugin = {
  name: 'bookorbitpp:app-viewport-fit',
  apply: (_config, env) => env.mode === APP_MODE,
  transformIndexHtml(html) {
    const viewport = VIEWPORT_META.exec(html)
    if (!viewport) throw new Error('index.html has no viewport meta tag to add viewport-fit=cover to')
    return viewport[2]?.includes('viewport-fit=') ? html : html.replace(VIEWPORT_META, '$1$2, viewport-fit=cover$3')
  },
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __FORK_BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __INTLIFY_PROD_DEVTOOLS__: false,
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
  },
  plugins: [
    vue(),
    vueDevTools(),
    tailwindcss(),
    lucideIconsPlugin(),
    appBuildOutput,
    appViewportFit,
    webOnlyPwa({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'favicon.ico',
        'pwa-icon-source.svg',
        'apple-touch-icon-180x180.png',
        'pwa-64x64.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'maskable-icon-512x512.png',
      ],
      manifest: {
        name: 'BookOrbit',
        short_name: 'BookOrbit',
        description: 'Your personal book library and reading space',
        theme_color: '#1e1e18',
        background_color: '#fafaf8',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: 'pwa-64x64.png',
            sizes: '64x64',
            type: 'image/png',
          },
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Dashboard',
            short_name: 'Dashboard',
            url: '/dashboard',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Libraries',
            short_name: 'Libraries',
            url: '/libraries',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Settings',
            short_name: 'Settings',
            url: '/settings',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        // Lucide icon files and non-English catalogs are fetched on demand and cached at runtime
        // below; precaching them would download every icon and every language on install.
        globIgnores: ['**/assets/foliate/**', '**/assets/lucide/**', '**/assets/locale-catalog-*.js'],
        // Keep the offline shell at a separate path. Workbox maps '/' and its query variants to
        // precached index.html before the NetworkFirst route can contact the auth proxy.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.map((entry) => (entry.url === 'index.html' ? { ...entry, url: offlineShellUrl } : entry)),
          }),
        ],
        navigateFallback: null,
        // The offline routes come first: Workbox uses the first route that matches. Handlers are
        // copied into the service worker as source text, so they repeat the cache name rather than
        // import it (src/features/offline/lib/offline-urls.ts).
        runtimeCaching: [
          {
            // The Android shell's offline page opens `/downloads?bookorbit-offline=1`. The cached shell
            // answers first, so the Downloads page opens even while the server sends an error page.
            urlPattern: ({ request, url }) => request.mode === 'navigate' && url.searchParams.has('bookorbit-offline'),
            handler: async ({ request }) => (await caches.match('/__bookorbit_offline_shell', { ignoreSearch: true })) ?? fetch(request),
          },
          {
            // Downloaded files, comic pages and audiobook tracks, served from the device even online.
            // Built by hand, not CacheFirst: that strategy tees every network response it does not
            // store, which would hold whole streamed audiobooks in memory.
            urlPattern:
              /\/api\/v1\/(?:books\/files\/\d+\/serve|(?:cbz|djvu)\/files\/\d+\/pages\/\d+|audiobooks\/\d+\/assets\/[^/?#]+\/content)(?:\?[^#]*)?$/,
            handler: async ({ request }) => {
              const cached = await caches.match(request.url, { cacheName: 'bookorbit-offline-v1', ignoreVary: true })
              if (!cached) return fetch(request)
              const range = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('Range') ?? '').trim())
              if (!range || (range[1] === '' && range[2] === '')) return cached
              const blob = await cached.blob()
              const size = blob.size
              const start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1])
              const end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1)
              if (start >= size || start > end) {
                return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
              }
              return new Response(blob.slice(start, end + 1), {
                status: 206,
                headers: {
                  'Content-Type': cached.headers.get('Content-Type') ?? 'application/octet-stream',
                  'Content-Range': `bytes ${start}-${end}/${size}`,
                  'Content-Length': String(end - start + 1),
                  'Accept-Ranges': 'bytes',
                },
              })
            },
          },
          {
            // What the readers ask for before a downloaded book opens: the network when it answers,
            // the copy saved with the download when it cannot.
            urlPattern:
              /\/api\/v1\/(?:books\/\d+|epub\/\d+\/(?:info|media-overlay)|(?:cbz|djvu)\/files\/\d+\/pages|audiobooks\/\d+\/(?:manifest|playback-state|bookmarks))(?:\?[^#]*)?$/,
            handler: async ({ request }) => {
              const saved = () => caches.match(request.url, { cacheName: 'bookorbit-offline-v1', ignoreVary: true })
              try {
                const response = await fetch(request)
                if (response.status < 500) return response
                return (await saved()) ?? response
              } catch (error) {
                const cached = await saved()
                if (cached) return cached
                throw error
              }
            },
          },
          {
            // Not precached (stale copies broke Firefox, #575), but kept from the network for offline EPUBs.
            urlPattern: /\/assets\/foliate\/[\w/-]+\.js$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'foliate-assets',
              expiration: { maxEntries: 40 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The PDF engine, fetched on first use; content-hashed, so a cached copy is never stale.
            urlPattern: /\/assets\/[^/]+\.wasm$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'reader-wasm',
              expiration: { maxEntries: 4 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Page loads must hit the network first: an edge auth proxy (e.g. Cloudflare Access) needs to
            // see every navigation to redirect an expired session to its login page. Serving the precached
            // shell unconditionally (the old `navigateFallback` behavior) hid the request from the proxy
            // entirely and left the app stuck logged out with no way back in short of clearing site data.
            urlPattern: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'app-shell',
              // No networkTimeoutSeconds: a slow proxy redirect must win over the cached page.
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
              precacheFallback: {
                fallbackURL: offlineShellUrl,
              },
              // Status 0 here would include an auth proxy's opaqueredirect and cache it as the page.
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /^.*\/api\/v1\/books\/\d+\/cover\?(?:[^#]*&)?t=[^#]*$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'book-covers',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^.*\/api\/v1\/books\/\d+\/thumbnail\?(?:[^#]*&)?t=[^#]*$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'book-thumbnails',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^.*\/api\/v1\/books\/\d+\/cover(\?.*)?$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'book-covers',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^.*\/api\/v1\/books\/\d+\/thumbnail(\?.*)?$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'book-thumbnails',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Content-hashed names, so a cached catalog is never stale.
            urlPattern: /\/assets\/locale-catalog-[^/]+\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'locale-catalogs',
              expiration: { maxEntries: 4 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The folder is named after the Lucide version, so a cached icon is never stale.
            urlPattern: /\/assets\/lucide\/[^/]+\/[a-z0-9-]+\.svg$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lucide-icons',
              expiration: { maxEntries: 300 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
        type: 'module',
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Without a group, every icon shared between two chunks becomes its own sub-kilobyte file,
        // and the first page preloads well over a hundred of them.
        codeSplitting: {
          groups: [{ name: 'lucide-icons', test: /[\\/]@lucide[\\/]vue[\\/]/ }],
        },
        // A distinct prefix lets the service worker skip languages the user never opens.
        chunkFileNames: (chunk) => {
          const locale = chunk.facadeModuleId?.match(localeCatalogModule)?.[1]
          return locale && locale !== 'en' ? 'assets/locale-catalog-[name]-[hash].js' : 'assets/[name]-[hash].js'
        },
      },
    },
  },
  resolve: {
    dedupe: ['vue'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@bookorbit/types': fileURLToPath(new URL('../packages/types/src/index.ts', import.meta.url)),
    },
  },
  optimizeDeps: {
    include: ['@tanstack/vue-virtual'],
  },
  server: {
    port: 6263,
    strictPort: true,
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: apiTarget,
        agent: apiAgent,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            if (req.headers.host) proxyReq.setHeader('x-forwarded-host', req.headers.host)
            const localPort = (req.socket as { localPort?: number })?.localPort
            if (localPort) proxyReq.setHeader('x-forwarded-port', String(localPort))
            proxyReq.setHeader('x-forwarded-proto', 'http')
          })
        },
      },
      '/socket.io': {
        target: apiTarget,
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
