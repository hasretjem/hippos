// Chrome'un "Uygulamayı yükle" önerisi için gereken en küçük servis çalışanı + telefon bildirimi.
// Hiçbir şeyi önbelleğe almaz; tüm istekler doğrudan ağa gider (canlı veri bozulmaz).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

// Tezgahtan "lazım" haberi: ekran kilitliyken de görünür
self.addEventListener('push', (e) => {
  let v = {};
  try { v = e.data ? e.data.json() : {}; } catch { /* boş bildirim */ }
  e.waitUntil(self.registration.showNotification(v.baslik || 'Hippos', {
    body: v.metin || '', tag: v.id || 'hippos', icon: '/pwa/paketci-192.png', badge: '/pwa/paketci-192.png',
    vibrate: [200, 100, 200], requireInteraction: true, data: { yol: v.yol || '/paketci' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const yol = e.notification.data?.yol || '/paketci';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const acik = l.find((c) => new URL(c.url).pathname.startsWith(yol));
    return acik ? acik.focus() : self.clients.openWindow(yol);
  }));
});
