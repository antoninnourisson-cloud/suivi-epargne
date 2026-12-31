// ================================================
// FILE: worker/src/routes.ts
// Table des routes du serveur. Toute route qui demande une session (requireSession) et n'est pas un GET est
// plafonnée par compte d'office ; worker/test/routes.test.ts parcourt cette table pour le vérifier.
// ================================================
import { clearOAuthCookie } from './security';
import { json } from './handlers/http';
import {
  handleAuthStart,
  handleAuthCallback,
  handleExchange,
  handleBind,
  handleSessions,
  handleRevokeSession,
  handleToken,
  handleLogout,
  handleLogoutAll,
  handleAccountDelete,
} from './handlers/auth';
import {
  handleSubscribe,
  handleUnsubscribe,
  handleDevices,
  handleRemoveDevice,
  handleTestPush,
  handleLockResetAlert,
} from './handlers/push';
import {
  handleFiscalSources,
  handleFiscalWatch,
  handleFiscalWatchRun,
  handleHealth,
  handleStatus,
} from './handlers/status';
import { handleBackup } from './handlers/backup';
import { handleSnooze } from './handlers/snooze';
import type { Env } from './index';

type Handler = (req: Request, env: Env, url: URL) => Promise<Response>;

export const ROUTES: Readonly<Record<string, Handler>> = {
  'GET /health': handleHealth,
  'GET /status': handleStatus,
  'GET /fiscal-sources': handleFiscalSources,
  'GET /fiscal-watch': handleFiscalWatch,
  'POST /fiscal-watch/run': handleFiscalWatchRun,
  'GET /auth/start': (_req, env, url) => handleAuthStart(env, url),
  'GET /auth/callback': async (req, env, url) => {
    const res = await handleAuthCallback(req, env, url);
    res.headers.append('Set-Cookie', clearOAuthCookie());
    return res;
  },
  'POST /auth/exchange': handleExchange,
  'POST /auth/bind': handleBind,
  'GET /auth/sessions': handleSessions,
  'POST /auth/sessions/revoke': handleRevokeSession,
  'POST /alert/lock-reset': handleLockResetAlert,
  'POST /auth/logout': handleLogout,
  'POST /auth/logout-all': handleLogoutAll,
  'POST /account/delete': handleAccountDelete,
  'POST /token': handleToken,
  'GET /push/vapid-public-key': async (req, env) => json(req, env, { key: env.VAPID_PUBLIC_KEY }),
  'POST /push/subscribe': handleSubscribe,
  'POST /push/unsubscribe': handleUnsubscribe,
  'GET /push/devices': handleDevices,
  'POST /push/remove': handleRemoveDevice,
  'POST /push/test': handleTestPush,
  'POST /push/snooze': handleSnooze,
  'GET /backup': handleBackup,
  'PUT /backup': handleBackup,
  'DELETE /backup': handleBackup,
  'GET /backup/deletion': handleBackup,
  'DELETE /backup/deletion': handleBackup,
};

/** Une copie se lit à sa date (/backup/AAAA-MM-JJ) : le seul chemin variable. */
const BACKUP_PATH = /^\/backup(?:\/[^/]+)?$/;

/** Réponse à « MÉTHODE /chemin », ou 404. */
export const route = async (req: Request, env: Env, url: URL, name: string): Promise<Response> => {
  const handler = ROUTES[name] ?? (BACKUP_PATH.test(url.pathname) ? handleBackup : null);
  return handler ? handler(req, env, url) : json(req, env, { error: 'NOT_FOUND' }, 404);
};
