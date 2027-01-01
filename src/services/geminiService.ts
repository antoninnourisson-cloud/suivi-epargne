// ================================================
// FILE: src/services/geminiService.ts
// Lecture de documents par l'API Gemini (multimodale : accepte directement un PDF ou une
// image encodés en base64) : fiches de paie, avis d'imposition, relevés bancaires ; et
// question libre pour la veille fiscale.
//
// Appelée uniquement à la demande explicite de l'utilisateur (bouton « Extraire »,
// « Importer un avis », « Lire un relevé »), jamais automatiquement : chaque appel consomme
// du quota sur SA clé API, gardée sur l'appareil. Les documents vont directement de
// l'appareil à Google, jamais au serveur de Pécule.
//
// Toute réponse est filtrée avant d'atteindre l'état de l'app : un champ absent, illisible
// ou hors des bornes de vraisemblance devient `undefined` (à saisir à la main), jamais NaN,
// une chaîne vide ou un montant aberrant.
// ================================================
import { clockDate, clockMs } from '../lib/clock';
import { PayslipExtractedData, TaxNoticeBalance } from '../types';
import { round2 } from '../lib/money';
import { isValidPayslipPeriod, normalizePayslipPeriod } from '../lib/payslipPeriod';
import { DEFAULT_GEMINI_MODEL, getGeminiModelOverride } from './geminiModel';
import { sanitizeStatement, type StatementData } from '../lib/statementImport';
import type { AnnualStatementData } from '../lib/annualStatement';

// Modèle par défaut et choix fait dans Paramètres : services/geminiModel.ts.
const GEMINI_MODEL = DEFAULT_GEMINI_MODEL;

// Modèles de repli, essayés dans l'ordre si le principal est saturé ou a disparu. La
// saturation (« the model is overloaded », HTTP 503) touche un modèle à la fois : un autre
// Flash répond généralement. Tous acceptent le même schéma de sortie structurée.
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash'];
const modelChain = (): string[] => {
  const o = getGeminiModelOverride();
  return [...new Set([...(o ? [o] : []), GEMINI_MODEL, ...FALLBACK_MODELS])];
};

// Statuts qui justifient de réessayer : surcharge / quota momentané / erreur passagère.
// 400 (requête invalide), 401/403 (clé refusée) ne changeront pas en réessayant.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class GeminiError extends Error {
  // 'OVERLOADED' : tous les modèles étaient saturés malgré les nouvelles tentatives —
  // l'UI invite alors à réessayer plus tard plutôt que d'évoquer un problème de clé.
  // 'AUTH' : clé absente ou refusée ; 'LEAKED' : clé bloquée par Google parce qu'elle a été publiée.
  constructor(
    message: string,
    public code?: 'OVERLOADED' | 'AUTH' | 'LEAKED' | 'STOPPED',
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

/**
 * Problème de clé d'après la réponse de Google. Clé publiée quelque part : 403 « Your API key was
 * reported as leaked » (Google la bloque pour de bon). Clé fausse ou expirée : 400 API_KEY_INVALID.
 */
const keyErrorOf = (status: number, body: string): 'AUTH' | 'LEAKED' | undefined => {
  if (status !== 400 && status !== 401 && status !== 403) return undefined;
  if (/reported as leaked/i.test(body)) return 'LEAKED';
  return status !== 400 || /API_KEY_INVALID|API key (?:not valid|expired)/i.test(body) ? 'AUTH' : undefined;
};

/** Clé refusée ou bloquée : message en clair, le même partout. `null` pour toute autre erreur. */
export const describeKeyError = (e: unknown): string | null => {
  const code = e instanceof GeminiError ? e.code : undefined;
  if (code === 'LEAKED')
    return 'Google a bloqué votre clé Gemini, trouvée dans un endroit public. Elle ne marchera plus : créez-en une nouvelle, puis collez-la dans Paramètres › Clés et services.';
  if (code === 'AUTH') return 'Gemini refuse la clé API : vérifiez-la dans Paramètres › Clés et services.';
  return null;
};

export interface ExtractOptions {
  // Délais entre deux tentatives sur un même modèle (injectables pour les tests).
  retryDelaysMs?: number[];
  // Délai maximal d'UNE requête.
  requestTimeoutMs?: number;
  // Durée maximale de TOUT l'essai (tous modèles et reprises compris).
  deadlineMs?: number;
  // Arrêt demandé (bouton « Arrêter », fenêtre fermée) : la requête en cours est abandonnée.
  signal?: AbortSignal;
}

/** Sans durée demandée : deux minutes, toutes tentatives comprises. Jamais d'attente sans fin. */
const DEFAULT_DEADLINE_MS = 120_000;

/**
 * Lecture d'un document : peu de raisonnement suffit (relever des chiffres), et la réflexion par
 * défaut des modèles Gemini 3 (« medium ») pouvait dépasser le délai d'une requête sur un PDF.
 * `thinkingLevel: "low"` est accepté par gemini-3.6-flash et gemini-3.8-flash (« minimal » ne
 * l'est pas par 3.8), et ignoré des modèles qui ne le connaissent pas (Gemini 2.5 : pas envoyé).
 * Source : https://ai.google.dev/gemini-api/docs/generate-content/thinking (vérifié le 2026-11-26).
 */
const DOCUMENT_THINKING = 'low';
const withThinking = (body: string, model: string, level: string | undefined): string => {
  if (!level || !/^gemini-3/.test(model)) return body;
  const parsed = JSON.parse(body) as { generationConfig?: Record<string, unknown> };
  return JSON.stringify({
    ...parsed,
    generationConfig: { ...parsed.generationConfig, thinkingConfig: { thinkingLevel: level } },
  });
};

/** Attente, écourtée par un arrêt demandé. */
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>(resolve => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });

/** Corps illisible : `fallback`. Délai dépassé pendant la lecture : l'erreur remonte. */
const unlessAborted =
  <T>(fallback: T) =>
  (e: unknown): T => {
    if ((e as { name?: string } | null)?.name === 'AbortError') throw e;
    return fallback;
  };

type ModelReply = { ok: true; data: unknown } | { ok: false; status: number; text: string };

/**
 * Un appel à un modèle donné, avec son propre délai maximal. Le délai couvre aussi la lecture de
 * la réponse : Google peut commencer à répondre, puis traîner.
 */
const callModel = async (
  model: string,
  apiKey: string,
  body: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<ModelReply> => {
  // Timeout : sans lui, une requête qui pend laisserait l'écran "Analyse en cours..." et le
  // bouton morts jusqu'au rechargement de la page.
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener('abort', stop);
  try {
    const r = await fetch(
      // Clé dans l'en-tête, pas dans l'URL : une query string atterrit dans les logs
      // réseau, l'historique devtools et tout intermédiaire qui capture les URLs.
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: controller.signal,
        body,
      },
    );
    return r.ok
      ? { ok: true, data: (await r.json().catch(unlessAborted(null))) as unknown }
      : { ok: false, status: r.status, text: await r.text().catch(unlessAborted('')) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
};

/** Texte de la réponse : les parties « réflexion » (modèles qui raisonnent) n'en font pas partie. */
const responseText = (data: unknown): string => {
  const parts = (data as { candidates?: { content?: { parts?: unknown } }[] } | null)?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(
      (p): p is { text?: unknown; thought?: unknown } =>
        !!p && typeof p === 'object' && !(p as { thought?: unknown }).thought,
    )
    .map(p => (typeof p.text === 'string' ? p.text : ''))
    .join('');
};

/**
 * Envoie la requête, avec la même politique pour tous les usages : saturation fréquente aux
 * heures de pointe, donc reprise du même modèle après chaque délai de `retryDelays`, puis
 * bascule sur les modèles de repli ; un modèle retiré (404) est sauté ; une erreur non
 * passagère (clé refusée, requête invalide) interrompt tout de suite — réessayer n'y
 * changerait rien. Un délai dépassé passe au modèle suivant (le même modèle, déjà trop lent,
 * le serait encore), et `deadlineMs` borne la durée totale : jamais plusieurs minutes d'attente
 * sans réponse. Renvoie le texte de la réponse (jamais vide).
 */
const generate = async (
  apiKey: string,
  body: string,
  retryDelays: number[],
  timeoutMs: number,
  extra: { thinkingLevel?: string; deadlineMs?: number; signal?: AbortSignal } = {},
): Promise<string> => {
  if (!apiKey) throw new GeminiError('GEMINI_API_KEY_MISSING', 'AUTH');
  const models = modelChain();
  const deadline = clockMs() + (extra.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const stopped = () => extra.signal?.aborted === true;
  let lastFailure = '';
  outer: for (const model of models) {
    const modelBody = withThinking(body, model, extra.thinkingLevel);
    // Premier essai sans attente, puis un nouvel essai après chaque délai.
    for (const [attempt, delay] of [0, ...retryDelays].entries()) {
      if (attempt > 0) await sleep(delay, extra.signal);
      if (stopped()) throw new GeminiError('ARRÊTÉ', 'STOPPED');
      // Moins de 5 s avant la limite totale : inutile de lancer une requête de plus.
      const remaining = deadline - clockMs();
      if (remaining < 5_000) {
        lastFailure ||= 'durée maximale atteinte';
        break outer;
      }
      let r: ModelReply;
      try {
        r = await callModel(model, apiKey, modelBody, Math.min(timeoutMs, remaining), extra.signal);
      } catch (e: unknown) {
        if (stopped()) throw new GeminiError('ARRÊTÉ', 'STOPPED');
        if ((e as { name?: string } | null)?.name === 'AbortError') {
          lastFailure = `${model} : délai dépassé`;
          continue outer;
        }
        throw e; // réseau coupé : inutile d'insister
      }
      if (r.ok) {
        const text = responseText(r.data);
        if (!text.trim()) throw new GeminiError('RÉPONSE_GEMINI_VIDE');
        return text;
      }
      lastFailure = `${model} : HTTP ${r.status} — ${r.text.slice(0, 200)}`;
      // Modèle retiré (404) : inutile de le réessayer, on passe directement au suivant.
      if (r.status === 404) continue outer;
      if (!RETRYABLE_STATUS.has(r.status)) {
        throw new GeminiError(`Gemini API ${r.status} — ${r.text.slice(0, 300)}`, keyErrorOf(r.status, r.text));
      }
    }
  }
  throw new GeminiError(
    `Gemini indisponible après plusieurs tentatives sur ${models.length} modèles (dernier échec : ${lastFailure})`,
    'OVERLOADED',
  );
};

/** Réponse JSON (sortie structurée) : un objet, sinon RÉPONSE_GEMINI_ILLISIBLE. */
const parseObject = (text: string): Record<string, unknown> => {
  // Certains modèles entourent encore le JSON d'une clôture Markdown malgré la consigne.
  const bare = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(bare);
  } catch {
    throw new GeminiError('RÉPONSE_GEMINI_ILLISIBLE');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new GeminiError('RÉPONSE_GEMINI_ILLISIBLE');
  return parsed as Record<string, unknown>;
};

/** Corps d'une requête « document + consigne → JSON de ce schéma ». */
const documentRequest = (prompt: string, base64Data: string, mimeType: string, schema: object) =>
  JSON.stringify({
    contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64Data } }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
  });

// Filtrage défensif : nombres finis seulement (un montant en texte « 2 050,00 » est refusé,
// pas deviné), chaînes non vides et raccourcies.
const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown, max = 120): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
const inRange = (v: unknown, min: number, max: number): number | undefined => {
  const n = finite(v);
  return n !== undefined && n >= min && n <= max ? n : undefined;
};

/** Document lu avec un schéma, réponse brute à filtrer par l'appelant (services/captureReader). */
export const readDocument = async (
  apiKey: string,
  prompt: string,
  base64Data: string,
  mimeType: string,
  schema: object,
  options: ExtractOptions = {},
): Promise<Record<string, unknown>> =>
  parseObject(
    await generate(
      apiKey,
      documentRequest(prompt, base64Data, mimeType, schema),
      options.retryDelaysMs ?? [2_000, 6_000],
      options.requestTimeoutMs ?? 60_000,
      { thinkingLevel: DOCUMENT_THINKING, deadlineMs: options.deadlineMs ?? 150_000 },
    ),
  );

// --- Fiches de paie ---

// Schéma de sortie structurée : Gemini est contraint de répondre avec exactement cette
// forme (aucun champ n'est `required` — une extraction partielle sur une fiche
// difficile à lire reste un résultat valide, à compléter/corriger par l'utilisateur).
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    employer: { type: 'STRING', description: "Nom de l'employeur" },
    period: { type: 'STRING', description: 'Période de paie au format AAAA-MM' },
    grossAmount: { type: 'NUMBER', description: 'Salaire brut du mois, en euros' },
    socialCharges: {
      type: 'NUMBER',
      description: 'Total des cotisations et contributions salariales retenues sur le brut ce mois, en euros',
    },
    netAmount: {
      type: 'NUMBER',
      description:
        'Net à payer AVANT impôt sur le revenu, en euros (ligne généralement intitulée « Net à payer avant impôt sur le revenu »)',
    },
    netTaxable: {
      type: 'NUMBER',
      description: 'Net imposable du mois, en euros (assiette fiscale, différente du net à payer)',
    },
    navigoRefund: { type: 'NUMBER', description: 'Remboursement transport (Navigo), en euros' },
    mealVouchers: {
      type: 'NUMBER',
      description:
        'Part SALARIALE des titres-restaurant retenue sur la paie ce mois (montant déduit du salaire), en euros',
    },
    mutuelleCost: { type: 'NUMBER', description: 'Part salariale de la mutuelle retenue ce mois, en euros' },
    incomeTaxWithheld: {
      type: 'NUMBER',
      description: 'Prélèvement à la source (impôt sur le revenu) réellement retenu ce mois, en euros',
    },
    netPaid: {
      type: 'NUMBER',
      description:
        'Net payé / net versé : le montant réellement viré sur le compte bancaire ce mois, APRÈS impôt sur le revenu, en euros',
    },
  },
};

const PROMPT = `Tu analyses une fiche de paie française. Extrais uniquement les informations
demandées par le schéma, en euros (nombres, pas de texte), pour LE MOIS de cette fiche
précisément (pas de cumul annuel). Distingue bien "Net à payer avant impôt" (netAmount),
"Net imposable" (netTaxable, l'assiette fiscale) et "Net payé"/"Net versé" (netPaid, le
montant réellement viré en banque après impôt sur le revenu) — ce sont trois lignes
différentes sur une fiche de paie française, ne confonds pas l'une avec l'autre. Si une
information n'est pas présente ou illisible, omets ce champ plutôt que de deviner une
valeur.`;

/**
 * Borne de vraisemblance d'un montant MENSUEL de fiche de paie (garde-fou contre une lecture
 * aberrante : cumul annuel, centimes lus comme des euros) : au-delà, le champ est laissé
 * vide et se saisit à la main. Les montants sont tous positifs (retenues comprises).
 */
export const PAYSLIP_MAX_AMOUNT = 500_000;
const payAmount = (v: unknown): number | undefined => {
  const n = inRange(v, 0, PAYSLIP_MAX_AMOUNT);
  return n === undefined ? undefined : round2(n);
};

/** Mois de la fiche tel que Gemini l'écrit (« 2026-08 », « 08/2026 », « août 2026 »), en 'YYYY-MM' ; non reconnu ou impossible : `undefined`. */
const payPeriod = (v: unknown, now: Date): string | undefined => {
  const period = normalizePayslipPeriod(text(v, 40));
  return isValidPayslipPeriod(period, now) ? period : undefined;
};

/** Champs d'une fiche de paie relus par Gemini, filtrés (voir l'en-tête du fichier). */
export const sanitizePayslip = (parsed: Record<string, unknown>, now = clockDate()): PayslipExtractedData => ({
  employer: text(parsed.employer),
  period: payPeriod(parsed.period, now),
  grossAmount: payAmount(parsed.grossAmount),
  socialCharges: payAmount(parsed.socialCharges),
  netAmount: payAmount(parsed.netAmount),
  netTaxable: payAmount(parsed.netTaxable),
  navigoRefund: payAmount(parsed.navigoRefund),
  mealVouchers: payAmount(parsed.mealVouchers),
  mutuelleCost: payAmount(parsed.mutuelleCost),
  incomeTaxWithheld: payAmount(parsed.incomeTaxWithheld),
  netPaid: payAmount(parsed.netPaid),
});

/**
 * Envoie la fiche de paie (PDF ou image, encodée en base64 par downloadFileAsBase64) à Gemini
 * et renvoie les champs extraits. Lève une GeminiError explicite en cas d'échec (clé
 * invalide, quota dépassé, réponse inexploitable) : jamais de résultat inventé.
 */
export const extractPayslipData = async (
  apiKey: string,
  base64Data: string,
  mimeType: string,
  options: ExtractOptions = {},
): Promise<PayslipExtractedData> => {
  const answer = await generate(
    apiKey,
    documentRequest(PROMPT, base64Data, mimeType, RESPONSE_SCHEMA),
    options.retryDelaysMs ?? [2_000, 6_000],
    options.requestTimeoutMs ?? 60_000,
    { thinkingLevel: DOCUMENT_THINKING, deadlineMs: options.deadlineMs ?? 150_000 },
  );
  return sanitizePayslip(parseObject(answer));
};

/**
 * Question libre à Gemini avec la recherche Google activée (veille fiscale). Renvoie le
 * texte de la réponse. Même chaîne de modèles et mêmes reprises que l'extraction.
 */
export const askGeminiWithSearch = async (
  apiKey: string,
  prompt: string,
  timeoutMs = 90_000,
  useSearch = true,
  options: Pick<ExtractOptions, 'retryDelaysMs'> = {},
): Promise<string> => {
  // La recherche Google n'est pas incluse dans la clé gratuite : sans elle, Gemini lit
  // seulement le texte fourni dans la question.
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
  });
  return generate(apiKey, body, options.retryDelaysMs ?? [4_000], timeoutMs);
};

// --- Avis d'imposition ---

export interface TaxNoticeData {
  incomeYear?: number; // année des revenus (avis 2026 = revenus 2025)
  rfr?: number; // revenu fiscal de référence
  parts?: number; // nombre de parts
  netTax?: number; // impôt net
  balance?: TaxNoticeBalance; // reste à payer ou remboursement, tel qu'écrit sur l'avis
}

const TAX_NOTICE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    incomeYear: {
      type: 'INTEGER',
      description: 'Année des REVENUS déclarés (ex. un avis 2026 porte sur les revenus 2025)',
    },
    rfr: { type: 'NUMBER', description: 'Revenu fiscal de référence, en euros' },
    parts: { type: 'NUMBER', description: 'Nombre de parts du foyer fiscal' },
    netTax: { type: 'NUMBER', description: 'Impôt sur le revenu net à payer (ou 0), en euros' },
    balanceKind: {
      type: 'STRING',
      enum: ['A_PAYER', 'REMBOURSEMENT', 'NUL'],
      description:
        "Solde écrit sur l'avis : A_PAYER (« reste à payer » / « montant à payer »), REMBOURSEMENT (« remboursement » / « restitution »), NUL (rien à payer ni à recevoir)",
    },
    balanceAmount: {
      type: 'NUMBER',
      description:
        "Montant du solde (reste à payer ou remboursement), en euros, toujours positif, tel qu'écrit sur l'avis",
    },
    balanceDate: {
      type: 'STRING',
      description:
        "Date écrite sur l'avis à laquelle la somme sera prélevée (reste à payer) ou versée (remboursement), au format AAAA-MM-JJ ; à omettre si l'avis n'en donne pas",
    },
  },
};

const TAX_NOTICE_PROMPT = `Ce document est un avis d'impôt sur le revenu français (ou un avis de situation déclarative). Relève l'année des revenus, le revenu fiscal de référence, le nombre de parts et l'impôt net. Relève aussi le solde : s'il reste à payer ou s'il y a un remboursement, son montant et la date de prélèvement ou de versement SI l'avis l'écrit (n'en déduis aucune, ne calcule aucun échéancier). N'invente rien : omets un champ illisible ou absent.`;

/** Borne de vraisemblance d'un montant de l'avis (RFR, impôt) : au-delà, lecture aberrante. */
const TAX_MAX_AMOUNT = 100_000_000;

/**
 * Nombre de parts plausible : au moins 1 (une personne seule a une part), par quarts de part
 * (une résidence alternée ouvre droit à un quart de part), 20 au plus.
 * Sources : https://www.service-public.gouv.fr/particuliers/vosdroits/F2702 (personne seule,
 * une part) et https://www.service-public.gouv.fr/particuliers/vosdroits/F2705 (résidence
 * alternée : 0,25 part par enfant pour les deux premiers).
 */
export const validTaxParts = (v: unknown): number | undefined => {
  const n = inRange(v, 1, 20);
  return n !== undefined && Math.abs(n * 4 - Math.round(n * 4)) < 1e-9 ? n : undefined;
};

/** Date « AAAA-MM-JJ » existante, d'une année dans [minYear, maxYear], sinon `undefined`. */
const validIsoDay = (v: unknown, minYear: number, maxYear: number): string | undefined => {
  const s = text(v, 10);
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  if (!s || !m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  const real = dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  return real && y >= minYear && y <= maxYear ? s : undefined;
};

/** Champs d'un avis d'imposition relus par Gemini, filtrés : ils alimentent l'éligibilité au LEP. */
export const sanitizeTaxNotice = (parsed: Record<string, unknown>, now = clockDate()): TaxNoticeData => {
  const year = finite(parsed.incomeYear);
  const rfr = inRange(parsed.rfr, 0, TAX_MAX_AMOUNT);
  const netTax = inRange(parsed.netTax, 0, TAX_MAX_AMOUNT);
  const amount = inRange(parsed.balanceAmount, 0, TAX_MAX_AMOUNT);
  const kind = parsed.balanceKind === 'A_PAYER' ? 'due' : parsed.balanceKind === 'REMBOURSEMENT' ? 'refund' : undefined;
  const balanceDate = validIsoDay(parsed.balanceDate, now.getFullYear() - 1, now.getFullYear() + 1);
  return {
    // Année des revenus : entière, jamais dans le futur (un avis porte sur l'année passée).
    incomeYear:
      year !== undefined && Number.isInteger(year) && year >= 2000 && year <= now.getFullYear() ? year : undefined,
    rfr: rfr === undefined ? undefined : Math.round(rfr),
    parts: validTaxParts(parsed.parts),
    netTax: netTax === undefined ? undefined : round2(netTax),
    // Solde : seulement une nature connue ET un montant positif ; la date reste facultative.
    balance:
      kind && amount !== undefined && round2(amount) > 0
        ? { kind, amount: round2(amount), ...(balanceDate ? { date: balanceDate } : {}) }
        : undefined,
  };
};

/** Lit un avis d'imposition (PDF ou photo). Même chaîne de modèles et reprises que les fiches de paie. */
export const extractTaxNotice = async (
  apiKey: string,
  base64Data: string,
  mimeType: string,
  options: ExtractOptions = {},
): Promise<TaxNoticeData> => {
  const answer = await generate(
    apiKey,
    documentRequest(TAX_NOTICE_PROMPT, base64Data, mimeType, TAX_NOTICE_SCHEMA),
    options.retryDelaysMs ?? [3_000, 6_000],
    options.requestTimeoutMs ?? 60_000,
    { thinkingLevel: DOCUMENT_THINKING, deadlineMs: options.deadlineMs ?? 150_000 },
  );
  return sanitizeTaxNotice(parseObject(answer));
};

// --- Relevé annuel d'un placement (Clôture de l'année) ---

const ANNUAL_STATEMENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    year: { type: 'INTEGER', description: 'Année du relevé (celle du 31 décembre de la valeur indiquée)' },
    valueAtYearEnd: { type: 'NUMBER', description: 'Valeur du contrat ou du compte au 31 décembre, en euros' },
    deposits: {
      type: 'NUMBER',
      description:
        "Total des versements de l'année (cotisations, dépôts), en euros, hors intérêts, sans en déduire les retraits",
    },
    rate: { type: 'NUMBER', description: "Taux de rendement servi sur l'année, en pourcentage (2,6 pour 2,6 %)" },
    interest: { type: 'NUMBER', description: "Intérêts ou gains crédités sur l'année, en euros" },
  },
};

const ANNUAL_STATEMENT_PROMPT = `Ce document est le relevé annuel d'un placement français (assurance vie, PEA, compte-titres, livret). Relève : l'année du relevé, la valeur au 31 décembre, le total des versements de l'année (sans en déduire les retraits), le taux servi sur l'année (en pourcentage) et les intérêts ou gains de l'année. N'invente rien et ne calcule rien : omets un champ absent ou illisible.`;

/** Borne de vraisemblance d'un montant du relevé annuel (garde-fou contre une lecture aberrante). */
const ANNUAL_MAX_AMOUNT = 100_000_000;

/**
 * Champs d'un relevé annuel relus par Gemini, filtrés : nombres finis seulement, montants
 * positifs ou nuls. Le taux est gardé jusqu'à 100 % : c'est le contrôle croisé (lib/annualStatement)
 * qui signale un taux hors de 0 à 10 %, pour que la feuille puisse le dire.
 */
export const sanitizeAnnualStatement = (parsed: Record<string, unknown>, now = clockDate()): AnnualStatementData => {
  const year = finite(parsed.year);
  const money = (v: unknown) => {
    const n = inRange(v, 0, ANNUAL_MAX_AMOUNT);
    return n === undefined ? undefined : round2(n);
  };
  const rate = inRange(parsed.rate, -100, 100);
  return {
    year: year !== undefined && Number.isInteger(year) && year >= 2000 && year <= now.getFullYear() ? year : undefined,
    valueAtYearEnd: (() => {
      const n = finite(parsed.valueAtYearEnd);
      return n !== undefined && Math.abs(n) <= ANNUAL_MAX_AMOUNT ? round2(n) : undefined;
    })(),
    deposits: money(parsed.deposits),
    rate: rate === undefined ? undefined : Math.round(rate * 1000) / 1000,
    interest: money(parsed.interest),
  };
};

/** Lit le relevé annuel d'un placement (PDF ou photo). Rien n'est enregistré ici : la feuille de clôture préremplit, l'utilisateur valide. */
export const extractAnnualStatement = async (
  apiKey: string,
  base64Data: string,
  mimeType: string,
  options: ExtractOptions = {},
): Promise<AnnualStatementData> => {
  const answer = await generate(
    apiKey,
    documentRequest(ANNUAL_STATEMENT_PROMPT, base64Data, mimeType, ANNUAL_STATEMENT_SCHEMA),
    options.retryDelaysMs ?? [2_000, 6_000],
    options.requestTimeoutMs ?? 90_000,
    { thinkingLevel: DOCUMENT_THINKING, deadlineMs: options.deadlineMs ?? 180_000 },
  );
  return sanitizeAnnualStatement(parseObject(answer));
};

// --- Relevés bancaires ---

const STATEMENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    bank: { type: 'STRING', description: 'Nom de la banque' },
    periodStart: { type: 'STRING', description: 'Premier jour de la période du relevé, au format AAAA-MM-JJ' },
    periodEnd: { type: 'STRING', description: 'Dernier jour de la période du relevé, au format AAAA-MM-JJ' },
    accounts: {
      type: 'ARRAY',
      description: 'Un élément par compte présent sur le relevé',
      items: {
        type: 'OBJECT',
        properties: {
          name: {
            type: 'STRING',
            description: "Intitulé du compte tel qu'il est écrit (ex. « Livret A », « Compte de dépôt »)",
          },
          numberEnd: {
            type: 'STRING',
            description: "Les 4 DERNIERS chiffres du numéro de compte seulement (jamais le numéro complet ni l'IBAN)",
          },
          openingBalance: {
            type: 'NUMBER',
            description: 'Ancien solde (début de période), en euros, négatif si le compte est débiteur',
          },
          closingBalance: {
            type: 'NUMBER',
            description: 'Nouveau solde (fin de période), en euros, négatif si le compte est débiteur',
          },
          closingDate: { type: 'STRING', description: 'Date du nouveau solde, au format AAAA-MM-JJ' },
          movements: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                date: {
                  type: 'STRING',
                  description: "Date de l'opération (pas la date de valeur), au format AAAA-MM-JJ",
                },
                label: { type: 'STRING', description: "Libellé de l'opération" },
                amount: { type: 'NUMBER', description: 'Montant en euros, toujours positif' },
                direction: {
                  type: 'STRING',
                  enum: ['CREDIT', 'DEBIT'],
                  description: 'CREDIT : argent reçu (colonne Crédit) ; DEBIT : argent sorti (colonne Débit)',
                },
              },
              required: ['date', 'amount', 'direction'],
            },
          },
        },
        required: ['movements'],
      },
    },
  },
  required: ['accounts'],
};

const STATEMENT_PROMPT = `Ce document est un relevé de compte bancaire français (PDF ou capture d'écran de l'application de la banque). Il peut contenir plusieurs comptes (compte courant, livrets, épargne) : un élément de "accounts" par compte.
Pour chaque compte, relève : son intitulé ; les 4 derniers chiffres de son numéro seulement (jamais le numéro complet, jamais l'IBAN) ; l'ancien et le nouveau solde ; la date du nouveau solde ; et chaque opération : date complète AAAA-MM-JJ (si seuls le jour et le mois sont écrits, déduis l'année de la période du relevé), libellé, montant positif, CREDIT ou DEBIT selon la colonne.
Utilise la date d'opération, pas la date de valeur. Ignore les lignes de total, de report de solde et de cumul. N'invente rien : omets un champ illisible ou absent. Si le document n'est pas un relevé de compte, renvoie une liste "accounts" vide.`;

/**
 * Lit un relevé de compte (PDF ou capture) : période, soldes et opérations de chaque compte,
 * filtrés (dates valides, montants plausibles, numéros réduits aux 4 derniers chiffres). Rien
 * n'est enregistré ici : l'écran de relecture propose, l'utilisateur valide.
 */
export const extractBankStatement = async (
  apiKey: string,
  base64Data: string,
  mimeType: string,
  options: ExtractOptions = {},
): Promise<StatementData> => {
  const answer = await generate(
    apiKey,
    documentRequest(STATEMENT_PROMPT, base64Data, mimeType, STATEMENT_SCHEMA),
    // Relevé de plusieurs pages : réponse plus longue que pour une fiche de paie.
    options.retryDelaysMs ?? [2_000, 6_000],
    options.requestTimeoutMs ?? 120_000,
    { thinkingLevel: DOCUMENT_THINKING, deadlineMs: options.deadlineMs ?? 240_000 },
  );
  return sanitizeStatement(parseObject(answer));
};

// --- Demander à Pécule ---

/** Une question attend 90 secondes au plus ; un modèle muet laisse, à mi-chemin, sa place au suivant. */
const CHAT_DEADLINE_MS = 90_000;
const CHAT_REQUEST_MS = 45_000;

/** Un échange de la conversation : question (`user`) ou réponse (`model`). */
export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

/**
 * Conversation : consigne système (avec le résumé des données) puis les échanges, la dernière
 * question en dernier. Seul outil : l'exécution de code de Gemini, pour faire les calculs
 * (sommes, écarts, moyennes) au lieu de les estimer ; Gemini ne lit que ce qui est envoyé.
 * Un modèle qui refuse cet outil (400, ex. modèle choisi dans Paramètres) est réinterrogé
 * sans. Même chaîne de modèles et mêmes reprises que le reste. Une réponse ou un message en 90 secondes au
 * plus, les deux essais compris, et `signal` l'arrête tout de suite (AUDIT-UX-29).
 */
export const askGeminiChat = async (
  apiKey: string,
  systemText: string,
  turns: ChatTurn[],
  options: ExtractOptions = {},
): Promise<string> => {
  const deadline = clockMs() + (options.deadlineMs ?? CHAT_DEADLINE_MS);
  const request = (withCode: boolean) =>
    generate(
      apiKey,
      JSON.stringify({
        system_instruction: { parts: [{ text: systemText }] },
        contents: turns.map(t => ({ role: t.role, parts: [{ text: t.text }] })),
        ...(withCode ? { tools: [{ code_execution: {} }] } : {}),
      }),
      options.retryDelaysMs ?? [2_000, 6_000],
      options.requestTimeoutMs ?? CHAT_REQUEST_MS,
      { deadlineMs: deadline - clockMs(), signal: options.signal },
    );
  try {
    return (await request(true)).trim();
  } catch (e) {
    if (!(e instanceof GeminiError) || e.code || !e.message.startsWith('Gemini API 400')) throw e;
    return (await request(false)).trim();
  }
};
