// « Une page pour un proche » : quels comptes, dans quelles banques, où est la sauvegarde. Un
// fichier créé sur l'appareil, sans mot de passe, sans numéro de compte. Fonctions pures.
import type { SavingsAccount, Subscription } from '../types';
import { ACCOUNT_TYPE_LABELS } from './accountTypes';
import { isSubscriptionRunning } from './finance';
import { must } from './must';

export interface TrustedPageOptions {
  /** Montants arrondis à l'euro (éteint au départ). */
  amounts: boolean;
  /** Abonnements en cours (un paiement en plusieurs fois terminé n'y est plus) : à résilier ou à reprendre. */
  subscriptions: boolean;
  /** Ce que vous ajoutez (où sont les papiers, qui prévenir). */
  note: string;
}

/** Montant toujours lisible : demandé exprès, il s'écrit même quand l'app masque les montants. */
const euros = (n: number, digits: 0 | 2 = 0): string =>
  `${n.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, c => must(ESCAPES[c], 'un caractère à échapper'));

/** Suite de chiffres ou de lettres qui ressemble à un numéro de compte, de carte ou à un code. */
export const looksSecret = (note: string): boolean =>
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/i.test(note) || // IBAN
  /\b\d(?:[ -]?\d){12,}\b/.test(note) || // carte, numéro de sécurité sociale
  /\b(?:mot de passe|mdp|password|code pin|code secret|code de secours)\s*[:=]\s*\S/i.test(note) ||
  /\b(?:mot de passe|mdp|password)\s+est\s+(?!dans\b|chez\b|sur\b|rang|not)\S/i.test(note);

const list = (rows: string[]) => `<ul>${rows.map(r => `<li>${r}</li>`).join('')}</ul>`;

export const trustedPageHtml = (
  accounts: SavingsAccount[],
  subscriptions: Subscription[],
  o: TrustedPageOptions,
  now: Date,
): string => {
  const e = escapeHtml,
    day = now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const banks = new Map<string, SavingsAccount[]>();
  for (const a of accounts) {
    const bank = a.institution.trim() || 'Banque non précisée';
    banks.set(bank, [...(banks.get(bank) ?? []), a]);
  }
  const account = (a: SavingsAccount) => {
    const type = ACCOUNT_TYPE_LABELS[a.type];
    const kind = type && type !== a.name ? ` (${e(type)})` : '';
    const amount = o.amounts
      ? ` : ${euros(a.totalAmount)}${a.parentalCapital > 0 ? `, dont ${euros(a.parentalCapital)} à mes parents` : ''}`
      : '';
    return `<b>${e(a.name)}</b>${kind}${amount}`;
  };
  const active = o.subscriptions ? subscriptions.filter(s => isSubscriptionRunning(s, now)) : [];
  const note = o.note.trim();
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Mes comptes, page pour un proche</title>
<style>:root{color-scheme:light}body{font:16px/1.5 system-ui,sans-serif;color:#1a1c19;background:#fff;max-width:42rem;margin:0 auto;padding:24px 16px}h1{font-size:28px;line-height:1.2;margin:0 0 4px}h2{font-size:18px;margin:28px 0 6px;break-after:avoid}ul{margin:0;padding-left:20px}li{margin:4px 0;break-inside:avoid}p{margin:6px 0}.note{white-space:pre-wrap;overflow-wrap:anywhere}footer{margin-top:32px;font-size:14px;color:#444}</style></head><body>
<h1>Mes comptes</h1><p>Page faite le ${e(day)}. Elle ne donne accès à rien : ni mot de passe, ni numéro de compte.</p>
${[...banks]
  .sort(([a], [b]) => a.localeCompare(b, 'fr'))
  .map(([bank, rows]) => `<h2>${e(bank)}</h2>${list(rows.map(account))}`)
  .join('\n')}
${active.length ? `<h2>Abonnements en cours</h2>${list(active.map(s => `<b>${e(s.name)}</b>${s.debitAccount ? `, prélevé sur ${e(s.debitAccount)}` : ''}${o.amounts ? ` : ${euros(s.amount, 2)}` : ''}`))}` : ''}
<h2>Où est la sauvegarde</h2><p>Le détail est dans mon application Pécule (pecule-app.com), enregistré sur mon compte Google Drive. Il faut mon compte Google pour l'ouvrir.</p>
${note ? `<h2>À savoir</h2><p class="note">${e(note)}</p>` : ''}
<footer>Refaites cette page une fois par an : elle ne se met pas à jour seule.</footer>
</body></html>
`;
};
