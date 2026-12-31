// ================================================
// FILE: worker/src/handlers/snooze.ts
// « Me le rappeler demain », bouton de la notification de paie. Le service worker n'a pas de
// session : la notification (chiffrée de bout en bout) porte un jeton que seul ce serveur sait
// lire, et l'adresse où l'envoyer. Il n'ouvre qu'un droit : oublier que CE rappel est parti, pour que la
// tournée du lendemain le renvoie s'il est encore d'actualité. Rien n'est stocké.
// ================================================
import { clockMs } from '../../../src/lib/clock';
import { decryptWithFallback, encryptString } from '../crypto';
import { readJsonBody } from '../security';
import { DAY } from '../sessions';
import type { PushMessage } from '../webpush';
import { json } from './http';
import type { Env } from '../index';
import { ignore } from '../../../src/lib/ignore';

interface Snooze {
  snooze: string;
  until: number;
}

/** Seul le rappel du jour de paie se reporte : les autres ont une date ou reviennent d'eux-mêmes. */
const canSnooze = (sentKey: string): boolean => sentKey.startsWith('sent:') && sentKey.split(':')[2] === 'payday';

/**
 * Bouton de report, ou rien. Il promet un rappel demain : il n'existe que si la tournée de demain
 * l'enverrait encore (`usefulDays` : aujourd'hui compris), et ne vaut que jusqu'à la dernière qui le peut.
 */
export const snoozeButton = async (
  env: Env,
  sentKey: string,
  usefulDays: number,
): Promise<Pick<PushMessage, 'snooze' | 'snoozeUrl'>> => {
  if (!env.API_URL || usefulDays < 2 || !canSnooze(sentKey)) return {};
  const content = { snooze: sentKey, until: clockMs() + (usefulDays - 1) * DAY * 1000 } satisfies Snooze;
  return {
    snooze: await encryptString(JSON.stringify(content), env.ENCRYPTION_KEY),
    snoozeUrl: new URL('/push/snooze', env.API_URL).href,
  };
};

const readSnooze = async (env: Env, token: unknown): Promise<string | null> => {
  if (typeof token !== 'string' || token.length > 1000) return null;
  try {
    // Aussi avec l'ancienne clé : une notification peut attendre sur le téléphone pendant qu'on en change.
    const { plaintext } = await decryptWithFallback(token, env.ENCRYPTION_KEY, env.ENCRYPTION_KEY_PREVIOUS);
    const s = JSON.parse(plaintext) as Partial<Snooze>;
    return typeof s.snooze === 'string' && canSnooze(s.snooze) && Number(s.until) > clockMs() ? s.snooze : null;
  } catch (e) {
    return ignore("jeton inventé, abîmé, ou d'une clé disparue : le téléphone dira « trop tard »", null)(e);
  }
};

export const handleSnooze = async (req: Request, env: Env): Promise<Response> => {
  const { token } = (await readJsonBody(req)) as { token?: unknown };
  const sentKey = await readSnooze(env, token);
  if (sentKey) await env.STORE.delete(sentKey);
  // `snoozed: false` : jeton périmé, illisible ou inconnu, sans dire lequel. Le téléphone prévient alors
  // que rien ne reviendra demain.
  return json(req, env, { ok: true, snoozed: sentKey !== null });
};
