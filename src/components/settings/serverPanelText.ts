// Textes du panneau serveur : nom d'un appareil notifié, résumé, dernière vérification des rappels.
import type { ServerHealth } from '../../services/backendService';
import { slashDay, timeOf } from '../../lib/format';

export const deviceName = (host: string) =>
  host.includes('apple')
    ? 'iPhone / Mac'
    : host.includes('fcm')
      ? 'Android / Chrome'
      : host.includes('mozilla')
        ? 'Firefox'
        : host.includes('windows')
          ? 'Windows'
          : host;

export const notifiedSummary = (count: number) =>
  `${count} appareil${count > 1 ? 's' : ''} notifié${count > 1 ? 's' : ''}`;

export const reminderCheckLine = ({ lastRunAt, ok }: Pick<ServerHealth, 'lastRunAt' | 'ok'>) =>
  lastRunAt
    ? `Dernière vérification des rappels : ${slashDay(lastRunAt)} à ${timeOf(lastRunAt)}${ok === false ? ' (en échec)' : ''}`
    : "Les rappels n'ont pas encore tourné.";
