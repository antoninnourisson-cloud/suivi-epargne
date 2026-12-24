// ================================================
// Extension du service worker généré par vite-plugin-pwa (importé via
// workbox.importScripts) : réception des notifications push et gestion du clic.
// Le contenu arrive chiffré de bout en bout (RFC 8291) ; le navigateur le déchiffre
// avant de le remettre ici.
// ================================================
const SNOOZE_URL = 'https://api.pecule-app.com/push/snooze';

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Pécule';
  // Pastille sur l'icône (le nombre exact est recalculé à l'ouverture de l'app).
  if (self.navigator && self.navigator.setAppBadge) self.navigator.setAppBadge().catch(() => {});
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: 'pwa-192x192.png',
      badge: 'pwa-192x192.png',
      // Même tag = la nouvelle notification remplace l'ancienne au lieu de s'empiler.
      tag: data.tag,
      data: { url: data.url || './', snooze: data.snooze },
      // Jeton présent (rappel de paie) : la notification se reporte sans ouvrir l'app.
      actions: data.snooze ? [{ action: 'open', title: 'Ouvrir' }, { action: 'later', title: 'Me le rappeler demain' }] : [],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  if (event.action === 'later' && info.snooze) {
    event.waitUntil(
      fetch(SNOOZE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: info.snooze }) })
        .then((res) => { if (!res.ok) throw new Error(String(res.status)); })
        // Sans réseau, le report n'est pas pris : le dire, plutôt que laisser croire à un rappel.
        .catch(() => self.registration.showNotification('Report impossible', { body: 'Pas de réseau : Pécule ne pourra pas vous le rappeler demain.', icon: 'pwa-192x192.png', badge: 'pwa-192x192.png', tag: 'payday', data: { url: info.url } }))
    );
    return;
  }
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope);
  // Écran visé (`?view=update`…) : transmis à une fenêtre déjà ouverte, ou lu au démarrage.
  const view = target.searchParams.get('view') || 'dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Une fenêtre de l'app est déjà ouverte : on la ramène au premier plan sur le bon
      // écran, sans la recharger.
      for (const w of windows) {
        if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
          // `section` : carte de Paramètres à ouvrir (alertes de sécurité : « Appareils
          // connectés », sauvegarde de secours) ; `action` : rituel à ouvrir (notification
          // de paie, `?view=pilot&action=pay`) ; `tab` : onglet de l'écran visé.
          w.postMessage({ type: 'open-view', view, year: target.searchParams.get('year'), section: target.searchParams.get('section'), action: target.searchParams.get('action'), tab: target.searchParams.get('tab') });
          return w.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
