// ================================================
// Extension du service worker généré par vite-plugin-pwa (importé via
// workbox.importScripts) : réception des notifications push et gestion du clic.
// Le contenu arrive chiffré de bout en bout (RFC 8291) ; le navigateur le déchiffre
// avant de le remettre ici.
// ================================================
const ICONS = { icon: 'pwa-192x192.png', badge: 'pwa-192x192.png' };
const LATER = { action: 'later', title: 'Me le rappeler demain' };

/**
 * Report du rappel de paie : le serveur renvoie-t-il bien le rappel demain ? Sinon, dit pourquoi. Le bouton
 * revient quand un nouvel essai peut réussir.
 */
const postpone = async info => {
  const fail = (title, body, again) =>
    self.registration.showNotification(title, {
      ...ICONS,
      body,
      tag: 'payday',
      data: again ? info : { url: info.url },
      actions: again ? [{ action: 'open', title: 'Ouvrir' }, LATER] : [],
    });
  // Notification reçue avant que le serveur n'envoie son adresse : rien ne peut partir.
  if (!info.snoozeUrl)
    return fail(
      'Report impossible',
      "Pécule ne pourra pas vous le rappeler demain. Ouvrez l'app pour déclarer votre paie.",
      false,
    );
  let res;
  try {
    res = await fetch(info.snoozeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: info.snooze }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    return fail(
      'Report non enregistré',
      "Le serveur de Pécule n'a pas répondu : vérifiez le réseau, puis réessayez.",
      true,
    );
  }
  const answer = res.ok ? await res.json().catch(() => null) : null;
  if (!answer)
    return fail(
      'Report non enregistré',
      'Le serveur de Pécule a refusé le report. Réessayez dans quelques minutes.',
      true,
    );
  if (answer.snoozed === false)
    return fail('Trop tard pour reporter ce rappel', 'Ouvrez Pécule pour déclarer votre paie.', false);
};

self.addEventListener('push', event => {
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
      ...ICONS,
      // Même tag = la nouvelle notification remplace l'ancienne au lieu de s'empiler.
      tag: data.tag,
      data: { url: data.url || './', snooze: data.snooze, snoozeUrl: data.snoozeUrl },
      // Jeton et adresse présents (rappel de paie) : la notification se reporte sans ouvrir l'app.
      actions: data.snooze && data.snoozeUrl ? [{ action: 'open', title: 'Ouvrir' }, LATER] : [],
    }),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const info = event.notification.data || {};
  if (event.action === 'later' && info.snooze) {
    event.waitUntil(postpone(info));
    return;
  }
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope);
  // Écran visé (`?view=update`…) : transmis à une fenêtre déjà ouverte, ou lu au démarrage.
  const view = target.searchParams.get('view') || 'dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      // Une fenêtre de l'app est déjà ouverte : on la ramène au premier plan sur le bon
      // écran, sans la recharger.
      for (const w of windows) {
        if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
          // `section` : carte de Paramètres à ouvrir (alertes de sécurité : « Appareils
          // connectés », sauvegarde de secours) ; `action` : rituel à ouvrir (notification
          // de paie, `?view=pilot&action=pay`) ; `tab` : onglet de l'écran visé.
          w.postMessage({
            type: 'open-view',
            view,
            year: target.searchParams.get('year'),
            section: target.searchParams.get('section'),
            action: target.searchParams.get('action'),
            tab: target.searchParams.get('tab'),
          });
          return w.focus();
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
