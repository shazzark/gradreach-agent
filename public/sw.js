// Never store requests, account pages or API responses. Only replace failed document navigations.
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>GradReach · Offline</title><style>body{background:#f8f9f6;color:#064e3b;font:18px/1.6 system-ui;margin:15vh auto;max-width:30rem;padding:2rem}a{color:inherit}</style>
    <main><strong>GradReach</strong><h1>You’re offline</h1><p>Reconnect to see your private workspace. Changes made offline are not saved.</p>
    <a href="/workspace">Retry workspace</a></main></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })));
});
self.addEventListener('message', event => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
