/* keeps the songs on the phone/desktop between visits, not just inside one visit */
const VER = 'v1';
const SHELL = 'rl-shell-' + VER;
const MEDIA = 'rl-media-' + VER;
const SHELL_FILES = ['./', './index.html'];

self.addEventListener('install', (e) => {
    self.skipWaiting();
    e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).catch(() => undefined));
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== SHELL && k !== MEDIA).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // the songs: store the whole file the first time it is played, then serve it from
    // storage. A range request is answered with the full stored body, which the audio
    // element accepts.
    if (/\.mp3$/i.test(url.pathname)) {
        event.respondWith((async () => {
            const cache = await caches.open(MEDIA);
            const key = url.pathname;
            const hit = await cache.match(key);
            if (hit) return hit;
            const res = await fetch(new Request(key, { method: 'GET', credentials: 'same-origin' }));
            if (res && res.ok) { try { await cache.put(key, res.clone()); } catch (err) { /* full disk */ } }
            return res;
        })());
        return;
    }

    // the page itself: network first, the stored copy when there is no connection
    if (req.mode === 'navigate') {
        event.respondWith((async () => {
            const cache = await caches.open(SHELL);
            try {
                const res = await fetch(req);
                if (res && res.ok) { try { await cache.put('./index.html', res.clone()); } catch (err) { /* ignore */ } }
                return res;
            } catch (err) {
                const hit = await cache.match('./index.html');
                return hit || Response.error();
            }
        })());
        return;
    }

    // bundle, styles, paintings: keep them. The bundle carries a version in its url,
    // so a new build is a new key and never serves the old code.
    const keep = /\.(js|css|webp|png|jpg|jpeg|glb)$/i.test(url.pathname);
    event.respondWith((async () => {
        const cache = await caches.open(SHELL);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (keep && res && res.ok) { try { await cache.put(req, res.clone()); } catch (err) { /* ignore */ } }
        return res;
    })());
});
