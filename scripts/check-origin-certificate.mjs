// Contrôle des deux certificats du site. Les visiteurs voient celui de Cloudflare ; Cloudflare,
// lui, vérifie celui de GitHub Pages (« Full (strict) »). Le second ne se renouvelle pas tout
// seul derrière le proxy : s'il expire, le site devient inaccessible alors que le premier reste
// vert (AUDIT-RES-01). Chacun est donc mesuré à part, celui de GitHub par une connexion
// directe à une adresse de GitHub Pages, avec le nom du site.
//   node scripts/check-origin-certificate.mjs [nom, « pecule-app.com » par défaut]
// Variables : CERT_MIN_DAYS (Cloudflare, 14 par défaut) et ORIGIN_CERT_MIN_DAYS (GitHub, 21 par
// défaut : il se renouvelle à la main, d'où trois semaines pour le faire). Une ligne par
// certificat, « OK » ou « ECHEC » en tête ; code de sortie 1 si l'un échoue. Lancé chaque matin
// par .github/workflows/monitor.yml.
// Marche à suivre : MAINTENANCE.md § 8. Test : scripts/check-origin-certificate.test.ts.
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

export const SITE_HOST = 'pecule-app.com';
/** Adresses de GitHub Pages (enregistrements A du domaine). */
export const GITHUB_PAGES_IPS = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
export const MIN_DAYS = 14;
export const ORIGIN_MIN_DAYS = 21;
const DAY_MS = 86400000;

/** Verdict sur un certificat lu : `validTo` (date de fin, `null` s'il est refusé) et `problem` (raison du refus, ou `null`). */
export const certificateVerdict = (name, { validTo, problem }, { now = new Date(), minDays = MIN_DAYS } = {}) => {
  if (validTo === null)
    return {
      ok: false,
      message: `Certificat ${name} : ${problem === 'CERT_HAS_EXPIRED' ? 'expiré' : `refusé (${problem})`}. Marche à suivre : MAINTENANCE.md § 8.`,
    };
  const end = new Date(validTo);
  if (Number.isNaN(end.getTime())) return { ok: false, message: `Certificat ${name} : date de fin illisible.` };
  const day = end.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
  const days = Math.floor((end.getTime() - now.getTime()) / DAY_MS);
  if (end <= now) return { ok: false, message: `Certificat ${name} : expiré depuis le ${day}.` };
  if (problem) return { ok: false, message: `Certificat ${name} : refusé (${problem}).` };
  if (days < minDays)
    return {
      ok: false,
      message: `Certificat ${name} : expire dans ${days} jour${days > 1 ? 's' : ''} (${day}). Marche à suivre : MAINTENANCE.md § 8.`,
    };
  return { ok: true, message: `Certificat ${name} : valable jusqu'au ${day} (${days} jours).` };
};

/**
 * Certificat présenté par `address` pour le nom `host`, contrôlé comme par un navigateur. Refusé
 * (expiré, mauvais nom…) : Node coupe la connexion et note pourquoi dans `authorizationError`, c'est
 * une réponse (`problem`). Toute autre erreur est une panne de connexion : la lecture échoue.
 */
export const readCertificate = ({ host, address = host, port = 443, timeoutMs = 20000, connect = tls.connect }) =>
  new Promise((resolve, reject) => {
    const socket = connect({ host: address, port, servername: host, timeout: timeoutMs }, () => {
      const { valid_to: validTo } = socket.getPeerCertificate();
      socket.end();
      resolve({ validTo, problem: null });
    });
    socket.on('timeout', () => socket.destroy(new Error('délai dépassé')));
    socket.on('error', error => {
      const refusal = socket.authorizationError;
      if (!refusal) {
        reject(error);
        return;
      }
      resolve({ validTo: null, problem: String(refusal.code || refusal.message || refusal) });
    });
  });

/** Premier certificat lu parmi plusieurs adresses ; échec si aucune ne répond. Ne lève pas. */
export const checkCertificate = async (name, host, addresses, { read = readCertificate, now, minDays } = {}) => {
  let reason = '';
  for (const address of addresses) {
    try {
      return certificateVerdict(name, await read({ host, address }), { now, minDays });
    } catch (e) {
      reason = e?.code || e?.message || String(e);
    }
  }
  return { ok: false, message: `Certificat ${name} : illisible, connexion impossible (${reason}).` };
};

/** Les deux certificats du site, chacun avec son délai. */
export const checkBoth = (host = SITE_HOST, { minDays = MIN_DAYS, originMinDays = ORIGIN_MIN_DAYS, ...options } = {}) =>
  Promise.all([
    checkCertificate('de Cloudflare (celui des visiteurs)', host, [host], { ...options, minDays }),
    checkCertificate("de GitHub Pages (celui de l'origine)", host, GITHUB_PAGES_IPS, {
      ...options,
      minDays: originMinDays,
    }),
  ]);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verdicts = await checkBoth(process.argv[2] || SITE_HOST, {
    minDays: Number(process.env.CERT_MIN_DAYS) || undefined,
    originMinDays: Number(process.env.ORIGIN_CERT_MIN_DAYS) || undefined,
  });
  for (const { ok, message } of verdicts) console.log(`${ok ? 'OK' : 'ECHEC'} ${message}`);
  // exitCode plutôt que process.exit() : voir check-backend.mjs.
  process.exitCode = verdicts.every(v => v.ok) ? 0 : 1;
}
