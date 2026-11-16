/* 应用外壳缓存：断网也能打开；数据由同步层自己缓存。 */
const CACHE = 'lift-1027aedd';

const SHELL = [
    './',
    './app.mjs',
    './core/habit-log.mjs',
    './core/merge.mjs',
    './core/workout-names.mjs',
    './core/workout-table.mjs',
    './icons/apple-touch-icon.png',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './index.html',
    './manifest.webmanifest',
    './style.css',
    './sync.mjs',
    './transport.mjs',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE)
            .then((c) => c.addAll(SHELL))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    // 只接管自己域名的 GET；GitHub/Gitee API 交给网络
    if (event.request.method !== 'GET' || url.origin !== location.origin) return;

    event.respondWith(
        (async () => {
            const cache = await caches.open(CACHE);
            try {
                const fresh = await Promise.race([
                    fetch(event.request),
                    new Promise((_, reject) =>
                        setTimeout(() => reject(new Error('timeout')), 2500),
                    ),
                ]);
                if (fresh && fresh.ok) cache.put(event.request, fresh.clone());
                return fresh;
            } catch {
                const hit = await cache.match(event.request, { ignoreSearch: true });
                if (hit) return hit;
                throw new Error('offline');
            }
        })(),
    );
});
