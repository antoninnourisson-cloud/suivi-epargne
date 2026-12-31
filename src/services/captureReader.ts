// Capture des soldes, facture d'abonnement et tableau d'amortissement : l'image choisie part de l'appareil vers Google
// Gemini, avec la clé de l'utilisateur (jamais au serveur de Pécule, jamais sur Drive). En mode
// démo, une lecture fictive remplace Gemini.
import { sanitizeBalances, sanitizeBill, type BillData } from '../lib/captures';
import { sanitizeLoanTable, type LoanTable } from '../lib/loanTable';
import type { StatementData } from '../lib/statementImport';
import { describeKeyError, GeminiError, readDocument, type ExtractOptions } from './geminiService';
import { isDemoSession, statementMimeType } from './statementReader';
import { FILE_MAX_BYTES } from '../lib/fileLimit';
import { fileToBase64 } from '../lib/readFile';

const BALANCES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    bank: { type: 'STRING', description: 'Nom de la banque' },
    accounts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', description: "Intitulé du compte tel qu'il est affiché (ex. « Livret A »)" },
          numberEnd: {
            type: 'STRING',
            description: "Les 4 DERNIERS chiffres du numéro seulement, s'ils sont affichés",
          },
          balance: { type: 'NUMBER', description: 'Solde affiché, en euros, négatif si le compte est débiteur' },
        },
        required: ['name', 'balance'],
      },
    },
  },
  required: ['accounts'],
};
const BALANCES_PROMPT = `Cette image est une capture d'écran de l'application d'une banque française. Relève chaque compte affiché avec son solde en euros. N'additionne rien, ignore les totaux et les opérations. N'invente rien : omets un compte dont le solde est illisible ou masqué. Ne recopie jamais un IBAN ni un numéro complet. Si l'image ne montre aucun solde, renvoie une liste "accounts" vide.`;

const BILL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: {
      type: 'STRING',
      description:
        'Nom courant du service ou du fournisseur (ex. « Internet Orange », « Assurance auto MAIF »), 40 caractères au plus',
    },
    amount: {
      type: 'NUMBER',
      description: "Montant TTC d'UN prélèvement, en euros (pas le total de l'année si l'échéancier est mensuel)",
    },
    frequency: {
      type: 'STRING',
      enum: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'YEARLY'],
      description: 'Régularité des prélèvements',
    },
    date: { type: 'STRING', description: "Date d'un prélèvement écrite sur le document, au format AAAA-MM-JJ" },
  },
};
const BILL_PROMPT = `Ce document est une facture ou un échéancier français pour un abonnement (internet, téléphone, énergie, assurance, salle de sport…). Relève le nom du service, le montant TTC d'un prélèvement, sa régularité et la date d'un prélèvement. N'invente rien : omets un champ absent ou illisible. Ne recopie ni nom de personne, ni adresse, ni numéro de client.`;

const LOAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    borrowed: { type: 'NUMBER', description: 'Montant emprunté, en euros' },
    rate: {
      type: 'NUMBER',
      description:
        "Taux débiteur annuel fixe HORS assurance, en pourcentage (1,2 pour 1,2 %). Pas le TAEG, sauf si aucun autre taux n'est écrit",
    },
    rows: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING', description: "Date de l'échéance, au format AAAA-MM-JJ" },
          amount: {
            type: 'NUMBER',
            description: 'Montant total prélevé à cette échéance, assurance comprise, en euros',
          },
          left: { type: 'NUMBER', description: 'Capital restant dû APRÈS cette échéance, en euros' },
        },
        required: ['date', 'amount'],
      },
    },
  },
  required: ['rows'],
};
const LOAN_PROMPT = `Ce document est le tableau d'amortissement (ou l'échéancier) d'un prêt français. Relève TOUTES les lignes du tableau, sans en sauter ni en inventer, sur toutes les pages : date, montant total prélevé assurance comprise, capital restant dû après l'échéance. Relève aussi le montant emprunté et le taux hors assurance s'ils sont écrits. Ne calcule rien et n'arrondis rien. Ignore les totaux, et ne recopie ni nom, ni adresse, ni numéro de compte ou de contrat. Si une valeur est absente ou illisible, omets-la.`;

/** Message en clair, pour l'écran ; `key` : c'est la clé Gemini qui manque ou ne marche plus. */
export class CaptureError extends Error {
  constructor(
    message: string,
    readonly key = false,
  ) {
    super(message);
  }
}
export const describeCaptureError = (e: unknown): CaptureError => {
  if (e instanceof CaptureError) return e;
  const key = describeKeyError(e);
  if (key) return new CaptureError(key, true);
  if (e instanceof GeminiError) {
    return new CaptureError(
      e.code === 'OVERLOADED'
        ? 'Gemini est très sollicité en ce moment. Réessayez dans quelques minutes.'
        : "Gemini n'a pas pu lire ce document. Essayez avec une image plus nette.",
    );
  }
  return new CaptureError('Lecture impossible : vérifiez votre connexion à Internet, puis réessayez.');
};

const send = async (
  file: File,
  apiKey: string,
  prompt: string,
  schema: object,
  options?: ExtractOptions,
): Promise<Record<string, unknown>> => {
  const mime = statementMimeType(file);
  if (!mime) throw new CaptureError('Choisissez une image ou un PDF.');
  if (file.size === 0) throw new CaptureError('Ce fichier est vide.');
  if (file.size > FILE_MAX_BYTES) throw new CaptureError('Fichier trop lourd (15 Mo au plus).');
  if (!apiKey) throw new CaptureError('La lecture demande une clé Gemini, gardée sur cet appareil.', true);
  try {
    return await readDocument(apiKey, prompt, await fileToBase64(file), mime, schema, options);
  } catch (e) {
    throw describeCaptureError(e);
  }
};

// Conditions écrites en toutes lettres : repliées à `false` au build publié (voir statementReader).
export const readBalances = async (file: File, apiKey: string, options?: ExtractOptions): Promise<StatementData> => {
  if ((import.meta.env.DEV || __E2E_DEMO__) && isDemoSession())
    return (await import('../dev/demoStatement')).demoBalances();
  return sanitizeBalances(await send(file, apiKey, BALANCES_PROMPT, BALANCES_SCHEMA, options));
};
export const readBill = async (file: File, apiKey: string, options?: ExtractOptions): Promise<BillData> => {
  if ((import.meta.env.DEV || __E2E_DEMO__) && isDemoSession())
    return (await import('../dev/demoStatement')).demoBill();
  return sanitizeBill(await send(file, apiKey, BILL_PROMPT, BILL_SCHEMA, options));
};
export const readLoanDocument = async (file: File, apiKey: string, options?: ExtractOptions): Promise<LoanTable> => {
  if ((import.meta.env.DEV || __E2E_DEMO__) && isDemoSession())
    return (await import('../dev/demoStatement')).demoLoanTable();
  return sanitizeLoanTable(await send(file, apiKey, LOAN_PROMPT, LOAN_SCHEMA, options));
};
