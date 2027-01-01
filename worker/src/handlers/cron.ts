// ================================================
// FILE: worker/src/handlers/cron.ts
// Tâches planifiées : rappels quotidiens, conservation du jeton Google, veille fiscale.
// Découpé de worker/src/index.ts sans changement de comportement.
// ================================================
import { clockDate, clockMs } from '../../../src/lib/clock';
import { readDataFile } from '../google';
import { PushMessage } from '../webpush';
import { CronErrors, appendCronLog, recordFiscalWatchCron, type NotificationTally } from '../cronLog';
import { runAndStoreFiscalWatch, isFiscalRetryDue, noteFiscalRetry } from '../fiscalWatchJob';
import { isReminderEnabled } from '../../../src/lib/notificationPrefs';
import { computeReminders, applyDiscreetMode, isDiscreet, parisCivilDate } from '../reminders';
import { monitorSilentSince } from '../monitorCheck';
import { DAY, loadSession, sessionPublicId, SESSION_MAX_AGE } from '../sessions';
import { StoredSubscription } from '../subscriptions';
import { USER_PREFIX, releaseUserIfUnused, RECENT_WRITE_GRACE_MS } from '../userRecords';
import { accessTokenFor, isInvalidGrant, isServerConfigError, isTransientGoogleError } from './session';
import { pushKey, readPushList, writePushList, pruneOrphanSubscriptions, purgeUser } from './pushStore';
import { deliver, parisDay } from './push';
import { purgeDueBackupDeletions } from './backup';
import { snoozeButton } from './snooze';
import type { Env } from '../index';
import { ignore } from '../../../src/lib/ignore';
import { parisDayOf } from '../../../src/lib/dates';

const SENT_TTL = 400 * DAY;
// Valeur des marques « envoyé ». Les rappels de paie comptaient par mois de VERSEMENT
// ('payday:2026-10' pour la paie du 27 octobre), ils comptent désormais par mois d'épargne
// ('payday:2026-11'). L'ancienne version marquait '1' : une ancienne clé (Reminder.legacyKeys)
// ne bloque un rappel que si elle porte cette valeur, sinon la clé de la paie d'octobre
// ('payday:2026-11', nouvelle forme) bloquerait à tort la paie de novembre (même texte en
// ancienne forme). Le jour de la mise en service ne renvoie donc rien de déjà parti.
const SENT_MARK = '2';
const LEGACY_SENT_MARK = '1';
const RECONNECT_NOTICE_DAYS = 3;
const MONITOR_NOTICE_DAYS = 7;
// Une session ne se prolonge pas au-delà de SESSION_MAX_AGE (60 jours après la connexion),
// même utilisée chaque jour : on prévient cette durée avant, une seule fois par session.
const SESSION_EXPIRY_WARNING = 7 * DAY;
const SESSION_EXPIRY_NOTICE_DAYS = 10;

export interface CronHealth {
  lastRunAt: string;
  ok: boolean;
  error?: string;
  usersProcessed: number;
  notifications?: NotificationTally;
  /** Dernière tournée sans erreur : sert au rattrapage des rappels manqués. */
  lastOkAt?: string;
  /** Jours sans tournée réussie que celle-ci a rattrapés. */
  caughtUpDays?: number;
}

/** Jours entiers sans tournée réussie avant `now` (0 : celle d'hier est passée ; première fois : 0). */
export const missedDaysSince = (
  previous: Pick<CronHealth, 'lastRunAt' | 'ok' | 'lastOkAt'> | null,
  now: Date,
): number => {
  const last = Date.parse(previous?.lastOkAt ?? (previous?.ok ? previous.lastRunAt : ''));
  return Number.isNaN(last) ? 0 : Math.max(0, Math.round((now.getTime() - last) / (DAY * 1000)) - 1);
};

const RECONNECT_MESSAGE = (env: Env): PushMessage => ({
  title: 'Pécule',
  body: 'Reconnectez-vous à Pécule pour garder vos rappels.',
  url: env.APP_URL,
  tag: 'reconnect',
});
/** Google refuse le serveur lui-même (secret client changé ou supprimé) : demander une reconnexion serait faux. */
const SERVER_CONFIG_MESSAGE = (env: Env): PushMessage => ({
  title: 'Pécule : rappels en pause',
  body: "Google refuse le serveur de Pécule, à cause d'un réglage du serveur : vous reconnecter n'y changerait rien. Vos données ne sont pas touchées.",
  url: env.APP_URL,
  tag: 'server-config',
});
const MONITOR_SILENT_MESSAGE = (env: Env, since: string): PushMessage => ({
  title: 'Surveillance de Pécule : un contrôle manque',
  // GitHub saute parfois un jour : on dit ce qu'on sait, une date, pas que tout est arrêté.
  body: `Dernier contrôle automatique : le ${parisDay(Date.parse(since))}. GitHub saute parfois un jour. Si cela dure, une panne ne serait plus signalée : sur GitHub, Actions, Surveillance, « Enable workflow » ou « Run workflow ».`,
  url: env.APP_URL,
  tag: 'monitor-silent',
});

/** Seule une nouvelle connexion Google crée une session neuve : l'ouvrir ne suffit pas. */
const SESSION_EXPIRY_MESSAGE = (env: Env, expiresAtMs: number): PushMessage => ({
  title: 'Pécule',
  body: `Votre connexion à Pécule se termine le ${parisDay(expiresAtMs)}. Avant cette date, déconnectez-vous puis reconnectez-vous avec Google dans l'app, sinon vos rappels s'arrêteront.`,
  url: env.APP_URL,
  tag: 'session-expiry',
});

interface Round {
  now: Date;
  errors: CronErrors;
  missedDays: number;
  /** Dernier passage de la surveillance GitHub, si elle est muette. */
  monitorSilent: string | null;
}
interface Outgoing {
  message: PushMessage;
  sentKey: string;
  /** Durée (secondes) pendant laquelle le même envoi ne repart pas. */
  silence: number;
  /** Jours pendant lesquels le message reste utile, aujourd'hui compris. */
  usefulDays: number;
  legacyKeys?: string[];
  targets?: StoredSubscription[];
}

const remindUser = async (env: Env, sub: string, { now, errors, missedDays, monitorSilent }: Round): Promise<void> => {
  const stored = await readPushList(env, sub);
  let subs = await pruneOrphanSubscriptions(env, stored);
  const persist = async () => {
    if (subs.length !== stored.length) await writePushList(env, sub, subs);
  };
  if (subs.length === 0) {
    await persist();
    return;
  }

  const send = async ({ message, sentKey, silence, usefulDays, legacyKeys = [], targets = subs }: Outgoing) => {
    if (await env.STORE.get(sentKey)) return;
    for (const k of legacyKeys) if ((await env.STORE.get(k)) === LEGACY_SENT_MARK) return;
    const { delivered, gone, tally } = await deliver(
      env,
      targets,
      { ...message, ...(await snoozeButton(env, sentKey, usefulDays)) },
      usefulDays,
    );
    errors.addNotifications(tally);
    if (gone.length) subs = subs.filter(x => !gone.includes(x.endpoint));
    // Marqué « envoyé » seulement si un service push l'a pris en charge : sinon on réessaie demain. Pris en
    // charge n'est pas reçu : il est gardé pour un téléphone éteint aussi longtemps qu'il est utile.
    if (delivered > 0) await env.STORE.put(sentKey, SENT_MARK, { expirationTtl: silence });
  };

  // Session qui expire dans 7 jours ou moins : prévenu une fois, sur les seuls appareils qu'elle porte.
  const nowMs = now.getTime();
  const bySession = new Map<string, StoredSubscription[]>();
  for (const s of subs) if (s.sessionHash) bySession.set(s.sessionHash, [...(bySession.get(s.sessionHash) ?? []), s]);
  for (const [hash, targets] of bySession) {
    const session = await loadSession(env.STORE, hash, nowMs);
    if (!session?.createdAt) continue;
    const expiresAt = session.createdAt + SESSION_MAX_AGE * 1000;
    if (expiresAt - nowMs > SESSION_EXPIRY_WARNING * 1000) continue;
    await send({
      message: SESSION_EXPIRY_MESSAGE(env, expiresAt),
      sentKey: `sent:${sub}:session-expiry:${await sessionPublicId(hash)}`,
      silence: SESSION_EXPIRY_NOTICE_DAYS * DAY,
      usefulDays: Math.ceil((expiresAt - nowMs) / (DAY * 1000)),
      targets,
    });
  }
  if (monitorSilent)
    await send({
      message: MONITOR_SILENT_MESSAGE(env, monitorSilent),
      sentKey: `sent:${sub}:monitor-silent`,
      silence: MONITOR_NOTICE_DAYS * DAY,
      usefulDays: MONITOR_NOTICE_DAYS,
    });
  if (subs.length === 0) {
    await persist();
    return;
  }

  let accessToken: string;
  try {
    accessToken = (await accessTokenFor(env, sub)).access_token;
  } catch (e) {
    if (isInvalidGrant(e)) {
      // Accès Google révoqué : plus rien à faire pour ce compte, on efface tout (sauf la
      // sauvegarde de secours chiffrée, voir purgeUser).
      await purgeUser(env.STORE, sub, undefined);
      return;
    }
    console.error('cannot refresh token for reminders', e);
    // La tournée n'a pas pu se faire pour ce compte : elle est en échec (/status, surveillance), et celle qui
    // réussira rattrapera les rappels manqués.
    errors.add(e);
    // Incident passager chez Google (délai dépassé, erreur 5xx ou 429, réseau) : rien à demander à
    // l'utilisateur, la tournée de demain réessaiera. « Reconnectez-vous » seulement pour un refus qui le vise.
    const notice = { silence: RECONNECT_NOTICE_DAYS * DAY, usefulDays: RECONNECT_NOTICE_DAYS };
    if (isServerConfigError(e))
      await send({ message: SERVER_CONFIG_MESSAGE(env), sentKey: `sent:${sub}:server-config`, ...notice });
    else if (!isTransientGoogleError(e))
      await send({ message: RECONNECT_MESSAGE(env), sentKey: `sent:${sub}:reconnect`, ...notice });
    await persist();
    return;
  }
  try {
    const data = await readDataFile(accessToken);
    if (!data) return;
    let reminders = computeReminders(data, parisCivilDate(now), env.APP_URL, missedDays).filter(r =>
      isReminderEnabled(r.key, data.config?.notificationPrefs),
    );
    if (isDiscreet(data)) reminders = applyDiscreetMode(reminders);
    for (const reminder of reminders) {
      if (subs.length === 0) break;
      await send({
        message: reminder.message,
        sentKey: `sent:${sub}:${reminder.key}`,
        silence: SENT_TTL,
        usefulDays: reminder.usefulDays,
        legacyKeys: (reminder.legacyKeys ?? []).map(k => `sent:${sub}:${k}`),
      });
    }
  } finally {
    await persist();
  }
};

/**
 * Conservation du jeton Google (page de confidentialité) : après les rappels, chaque compte
 * gardé est revu. Plus de session ni de notification : il est effacé. Sinon, sans
 * notification (ceux qui en ont viennent d'être vérifiés par remindUser), un rafraîchissement
 * constate un accès retiré chez Google, et tout est alors effacé comme dans /token. Tout autre
 * échec ne purge rien, et compte dans le résultat de la tournée : le jeton n'a pas été vérifié, ni
 * réécrit avec une nouvelle clé (MAINTENANCE.md, changement d'ENCRYPTION_KEY).
 */
const sweepUserRecords = async (env: Env, errors: CronErrors): Promise<void> => {
  let cursor: string | undefined;
  do {
    const page = await env.STORE.list({ prefix: USER_PREFIX, cursor });
    for (const k of page.keys) {
      const sub = k.name.slice(USER_PREFIX.length);
      try {
        // Date.now() (et non le début de la tâche) : une connexion faite pendant les rappels
        // reste dans le délai de grâce.
        if (await releaseUserIfUnused(env.STORE, sub, clockMs(), { graceMs: RECENT_WRITE_GRACE_MS })) continue;
        if (await env.STORE.get(pushKey(sub))) continue;
        try {
          await accessTokenFor(env, sub);
        } catch (e) {
          if (isInvalidGrant(e)) await purgeUser(env.STORE, sub, undefined);
          else {
            console.error('cannot refresh token during retention check', e);
            errors.add(e);
          }
        }
      } catch (e) {
        console.error('retention check failed', e);
        errors.add(e);
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
};

export const runDailyReminders = async (env: Env): Promise<void> => {
  const now = clockDate();
  let usersProcessed = 0;
  const errors = new CronErrors();
  const previous = await env.STORE.get<CronHealth>('health:cron', 'json').catch(
    ignore('état précédent illisible : pas de rattrapage', null),
  );
  const missedDays = missedDaysSince(previous, now);
  const monitorSilent = await monitorSilentSince(env.STORE, now).catch(e => {
    console.error('monitor check failed', e);
    return null;
  });
  try {
    let cursor: string | undefined;
    do {
      const page = await env.STORE.list({ prefix: 'push:', cursor });
      for (const k of page.keys) {
        usersProcessed++;
        try {
          await remindUser(env, k.name.slice('push:'.length), { now, errors, missedDays, monitorSilent });
        } catch (e) {
          console.error('reminders failed', e);
          errors.add(e);
        }
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    await sweepUserRecords(env, errors);
    await purgeDueBackupDeletions(env, now.getTime(), errors);
  } catch (e) {
    errors.add(e);
  } finally {
    const health: CronHealth = {
      lastRunAt: now.toISOString(),
      ok: errors.count === 0,
      usersProcessed,
      ...(errors.count ? { error: `${errors.count} échec(s) : ${errors.messages[0]}`.slice(0, 300) } : {}),
      notifications: { ...errors.notifications },
      ...(missedDays > 0 ? { caughtUpDays: missedDays } : {}),
    };
    const lastOkAt = health.ok
      ? health.lastRunAt
      : (previous?.lastOkAt ?? (previous?.ok ? previous.lastRunAt : undefined));
    if (lastOkAt) health.lastOkAt = lastOkAt;
    await env.STORE.put('health:cron', JSON.stringify(health));
    // Historique public de /status : catégories d'erreur seulement, jamais le message.
    await appendCronLog(env.STORE, {
      at: health.lastRunAt,
      cron: 'daily',
      ok: health.ok,
      errors: errors.categories,
      notifications: errors.notifications,
    }).catch(e => console.error('cron log failed', e));
  }
};

/** Second passage du matin, une heure après le premier (wrangler.toml, à garder identique). */
export const SECOND_ROUND_CRON = '0 8 * * *';

/**
 * Rappels du jour, puis relance de la veille fiscale si son dernier essai a échoué. Le second passage
 * ne fait rien quand le premier a réussi : il rattrape le jour même un passage en échec, ou arrêté par
 * Cloudflare (temps de calcul, AUDIT-PERF-03), qui n'a alors rien pu noter. Ce qui est déjà parti porte
 * sa marque « envoyé » et ne repart pas.
 */
export const runDailyRound = async (env: Env, cron: string | undefined): Promise<void> => {
  if (cron === SECOND_ROUND_CRON) {
    const first = await env.STORE.get<CronHealth>('health:cron', 'json').catch(
      ignore('état du premier passage illisible : on le refait', null),
    );
    if (first?.ok && parisDayOf(first.lastRunAt) === parisDayOf(clockDate())) return;
  }
  await runDailyReminders(env).finally(() => retryFiscalWatchIfFailed(env));
};

/**
 * Veille fiscale du lundi (cron) : son dernier succès et son dernier échec sont gardés pour
 * /status, que la surveillance GitHub lit (alerte au-delà de 8 jours sans succès).
 */
export const runScheduledFiscalWatch = async (env: Env): Promise<void> => {
  const startedAt = clockDate();
  let ok = false;
  try {
    const r = await runAndStoreFiscalWatch(env.STORE, env.AI);
    ok = r.ok;
    console.log(
      'fiscal watch',
      r.ok,
      Object.keys(r.values).length,
      'values',
      r.neuronsUsed ?? r.neuronsEstimate,
      'neurons',
    );
  } catch (e) {
    console.error('fiscal watch failed', e);
  }
  await recordFiscalWatchCron(env.STORE, startedAt, ok).catch(e => console.error('fiscal watch health failed', e));
};

/**
 * Relance quotidienne de la veille après un échec (cron de 7 h) : une fois par jour au plus,
 * 6 fois par semaine au plus, jusqu'au premier succès (isFiscalRetryDue). Sans effet si le
 * dernier essai a réussi. Le seuil d'alerte de /status (8 jours sans succès) reste valable.
 */
export const retryFiscalWatchIfFailed = async (env: Env): Promise<void> => {
  try {
    if (!env.AI) return;
    const now = clockDate();
    if (!(await isFiscalRetryDue(env.STORE, now))) return;
    await noteFiscalRetry(env.STORE, now);
    await runScheduledFiscalWatch(env);
  } catch (e) {
    console.error('fiscal watch retry failed', e);
  }
};
