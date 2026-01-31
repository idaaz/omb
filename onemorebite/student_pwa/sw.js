const CACHE_NAME = 'omb-v8'; // Bumped version
const ASSETS = [
    './',
    './index.html',
    './admin.html',
    './style.css',
    './css/styles.css',
    './css/css_updates.css',
    './css/cart_fix.css',
    './app.js',
    './js/app.js',
    './js/config.js',
    './js/api.js',
    './js/auth.js',
    './js/utils.js',
    './js/mobile.js',
    './js/state.js',
    './js/pwa-install.js',
    './js/outlet-selection.js',
    './js/ui/student.js',
    './js/ui/admin.js',
    './manifest.json',
    './admin-manifest.json',
    './assets/icon-192.png',
    './assets/icon-512.png',
    './favicon.ico'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Don't cache API or Admin requests - always fetch from network
    if (url.pathname.startsWith('/api/') ||
        url.hostname.includes('api.') ||
        url.hostname.includes('admin.') ||
        url.hostname.includes('ad.') ||
        url.hostname === 'localhost' ||
        url.port === '5000') {
        event.respondWith(fetch(event.request));
        return;
    }

    // Fix for "redirected response" error on navigation
    let request = event.request;
    if (event.request.mode === 'navigate') {
        request = new Request(event.request.url, {
            method: event.request.method,
            headers: event.request.headers,
            // mode: 'navigate', // Cannot manually set mode to navigate
            credentials: event.request.credentials,
            redirect: 'follow'
        });
    }

    // For JS files, try network first during development
    if (url.pathname.endsWith('.js')) {
        event.respondWith(
            fetch(request).catch(() => caches.match(event.request))
        );
        return;
    }

    // For other static assets, try cache first, then network
    event.respondWith(
        caches.match(event.request)
            .then(response => response || fetch(request))
    );
});
