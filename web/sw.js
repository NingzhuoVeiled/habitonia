/*
 * 应用外壳缓存：断网也能打开；数据由同步层自己缓存。
 *
 * 缓存优先，不再每次启动都先等网络：外壳文件只随发版变化，而发版会让
 * build 生成新的 CACHE 名，install 阶段整包换新，不会新旧文件混用。
 * 代价是新版本从"这次启动"推迟到"下次启动"生效（sw.js 一变，浏览器
 * 下一次导航就会装新 SW），换来的是每次打开都直接吃缓存。
 */
const CACHE = 'habitonia-v1';

const SHELL = [
    './',
    './index.html',
    './base.css',
    './workout.css',
    './stats.css',
    './clock.css',
    './settings.css',
    './charts.css',
    './controls.css',
    './cultivation.css',
    './focusstats.css',
    './friends.css',
    './achievements.css',
    './piano.css',
    './app.mjs',
    './dev-data.mjs',
    './transport.mjs',
    './sync.mjs',
    './manifest.webmanifest',
    './core/habit-log.mjs',
    './core/markdown.mjs',
    './core/merge.mjs',
    './core/git-config.mjs',
    './core/workout-table.mjs',
    './core/workout-names.mjs',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/apple-touch-icon.png',
];

// 只接管清单里的外壳文件；version.json 之类的运行时请求必须实时走网络
const ASSETS = new Set(SHELL.map((p) => new URL(p, self.location.href).pathname));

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

/** 缓存优先；缓存里没有才走网络，并顺手放进缓存 */
async function fromCache(cache, request) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;

    const fresh = await fetch(request);
    if (fresh?.ok) await cache.put(request, fresh.clone());
    return fresh;
}

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    // 只接管自己域名的 GET；GitHub/Gitee、好友 API 交给网络
    if (event.request.method !== 'GET' || url.origin !== location.origin) return;

    event.respondWith(
        caches.open(CACHE).then((cache) => {
            // 导航统一回首页外壳：深链接（#f/...）也走这里，二次启动直接秒开
            if (event.request.mode === 'navigate') {
                return cache
                    .match('./', { ignoreSearch: true })
                    .then((hit) => hit ?? fromCache(cache, './'));
            }
            if (!ASSETS.has(url.pathname)) return fetch(event.request);
            return fromCache(cache, event.request);
        }),
    );
});
