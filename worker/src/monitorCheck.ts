// La surveillance GitHub (monitor.yml) contrôle le serveur ; ici, le serveur contrôle qu'elle passe encore.
// GitHub ne garantit ni l'heure ni la tenue d'une tâche planifiée, et suspend celles d'un dépôt sans activité
// depuis 60 jours : muette, elle ressemblerait à « tout va bien ».
//
// Elle se signale en lisant `/status?from=monitor`. N'importe qui peut en faire autant : on n'y gagnerait
// qu'à cacher son silence, et la date écrite ne change qu'une fois par heure.
const KEY = 'health:monitor';
/** Une fois par jour, à une heure variable : au-delà, un passage a manqué. */
const MONITOR_SILENCE_HOURS = 36;
const HOUR_MS = 3_600_000;

export const readMonitorSeen = async (store: KVNamespace): Promise<string | null> => {
  const raw = await store.get<unknown>(KEY, 'json');
  return raw &&
    typeof raw === 'object' &&
    'seenAt' in raw &&
    typeof raw.seenAt === 'string' &&
    !Number.isNaN(Date.parse(raw.seenAt))
    ? raw.seenAt
    : null;
};

const hoursSince = (iso: string, now: Date): number => (now.getTime() - Date.parse(iso)) / HOUR_MS;

export const noteMonitor = async (store: KVNamespace, now: Date): Promise<void> => {
  const last = await readMonitorSeen(store);
  if (last !== null && Math.abs(hoursSince(last, now)) < 1) return;
  await store.put(KEY, JSON.stringify({ seenAt: now.toISOString() }));
};

export const isMonitorSilent = (seenAt: string, now: Date): boolean => hoursSince(seenAt, now) > MONITOR_SILENCE_HOURS;

/**
 * Date du dernier passage si la surveillance est muette, sinon null. Jamais vue : on compte à partir de
 * maintenant, pour qu'une surveillance qui ne démarre jamais finisse aussi par se voir.
 */
export const monitorSilentSince = async (store: KVNamespace, now: Date): Promise<string | null> => {
  const seen = await readMonitorSeen(store);
  if (seen === null) {
    await noteMonitor(store, now);
    return null;
  }
  return isMonitorSilent(seen, now) ? seen : null;
};
