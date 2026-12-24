// ================================================
// FILE: worker/src/handlers/snooze.ts
// « Me le rappeler demain », bouton de la notification de paie. Le service worker n'a pas de
// session : la notification (chiffrée de bout en bout) porte un jeton que seul ce serveur sait
// lire, valable deux jours. Il n'ouvre qu'un droit : oublier que CE rappel est parti, pour que la
// tournée du lendemain le renvoie s'il est encore d'actualité. Rien n'est stocké.
// ================================================
import { clockMs } from '../../../src/lib/clock';
import { decryptString, encryptString } from '../crypto';
import { readJsonBody } from '../security';
import { DAY } from '../sessions';
import { json } from './http';
import type { Env } from '../index';

interface Snooze { snooze: string; until: number }

/** Seul le rappel du jour de paie se reporte : les autres ont une date ou reviennent d'eux-mêmes. */
export const canSnooze = (sentKey: string): boolean => sentKey.startsWith('sent:') && sentKey.split(':')[2] === 'payday';

export const newSnooze = (env: Env, sentKey: string): Promise<string> =>
  encryptString(JSON.stringify({ snooze: sentKey, until: clockMs() + 2 * DAY * 1000 } satisfies Snooze), env.ENCRYPTION_KEY);

const readSnooze = async (env: Env, token: unknown): Promise<string | null> => {
  if (typeof token !== 'string' || token.length > 1000) return null;
  try {
    const s = JSON.parse(await decryptString(token, env.ENCRYPTION_KEY)) as Partial<Snooze>;
    return typeof s.snooze === 'string' && canSnooze(s.snooze) && Number(s.until) > clockMs() ? s.snooze : null;
  } catch { return null; }
};

export const handleSnooze = async (req: Request, env: Env): Promise<Response> => {
  const { token } = await readJsonBody(req) as { token?: unknown };
  const sentKey = await readSnooze(env, token);
  if (sentKey) await env.STORE.delete(sentKey);
  // Jeton inconnu ou périmé : même réponse, rien à en apprendre.
  return json(req, env, { ok: true });
};
