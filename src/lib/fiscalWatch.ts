// ================================================
// FILE: src/lib/fiscalWatch.ts
// Veille fiscale : compare les valeurs officielles relevées (par le serveur avec Cloudflare
// Workers AI, ou par Gemini en secours) avec les paramètres de l'app, et produit des
// PROPOSITIONS. Rien n'est appliqué sans un clic de
// l'utilisateur. Les valeurs hors des bornes plausibles sont écartées (une IA peut se
// tromper ou inventer) et chaque proposition garde sa source pour vérification.
// ================================================
import { clockDate } from './clock';
import { FiscalConfig, SavingsAccount, TaxBracket } from '../types';
import { LATEST_TAX_SCALE } from '../constants';
import {
  REGULATED_RATE_GROUPS,
  applyRateFrom,
  identifyTaxScale,
  isUnlimited,
  sameTaxBrackets,
  transportExemptUntil,
  TRANSPORT_TEMPORARY_LAST_YEAR,
  DONATION_75_CEILING,
  DONATION_75_RAISE_DATE,
} from './finance';
import { localTodayISO } from './dates';
import { formatRate, plainEUR, slashDay, withClearAmounts } from './format';
import { fractionToPercent } from './numbers';
import { inflationOf } from './inflation';
import { lateRates, type RateProposalInfo } from './rateChanges';
import { isISODay } from './statementDates';
import { readWatchResult, type FiscalWatchResult, type WatchedValue } from './fiscalWatchResult';
import { ignore } from './ignore';

export type { FiscalWatchResult } from './fiscalWatchResult';

export interface FiscalProposal {
  key: string;
  label: string;
  current: string;
  proposed: string;
  source?: string;
  /** Taux d'un livret réglementé (clés `rate.*`) : présenté par le rituel « Les taux ont changé ». */
  rate?: RateProposalInfo;
  /** Applique la proposition (paramètres fiscaux et/ou comptes). */
  apply: (s: { fiscal: FiscalConfig; accounts: SavingsAccount[] }) => {
    fiscal: FiscalConfig;
    accounts: SavingsAccount[];
  };
}

const pct = formatRate;
const eur = plainEUR;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (w: WatchedValue | undefined, min: number, max: number): w is WatchedValue =>
  !!w && isNum(w.value) && w.value >= min && w.value <= max;
const differs = (a: number | undefined, b: number, tol: number) => a === undefined || Math.abs(a - b) > tol;
const safeSource = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);
/**
 * Source officielle : un site de l'État (service-public.gouv.fr, impots.gouv.fr,
 * legifrance.gouv.fr, bofip.impots.gouv.fr, economie.gouv.fr…). Une baisse de plafond légal
 * n'est proposée que sur une telle source : un modèle qui recopie un exemple ou une page
 * périmée ne doit pas faire reculer un plafond relevé par la loi.
 */
export const isOfficialSource = (u?: string): boolean => {
  if (!safeSource(u)) return false;
  try {
    return /(^|\.)gouv\.fr$/.test(new URL(u as string).hostname);
  } catch (e) {
    return ignore('adresse illisible : pas officielle', false)(e);
  }
};
/** Source de l'inflation annuelle : l'INSEE (insee.fr) ou un site de l'État. */
const isInflationSource = (u?: string): boolean => {
  if (!safeSource(u)) return false;
  try {
    return isOfficialSource(u) || /(^|\.)insee\.fr$/.test(new URL(u as string).hostname);
  } catch (e) {
    return ignore('adresse illisible : pas officielle', false)(e);
  }
};
const effectiveOr = (d?: string) => (isISODay(d) ? d : localTodayISO());

/** Lit une réponse de Gemini (texte brut, éventuellement entouré de ```json). */
export const parseFiscalWatch = (text: string): FiscalWatchResult | null => {
  const tryParse = (t: string): FiscalWatchResult | null => {
    // Virgules finales et citations « [1] » ajoutées par la recherche : tolérées.
    const cleaned = t.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/,\s*([}\]])/g, '$1');
    // Contrôlé champ par champ avant d'être gardé (readWatchResult).
    try {
      return readWatchResult(JSON.parse(cleaned));
    } catch (e) {
      return ignore('pas du JSON : la suite de la réponse est essayée', null)(e);
    }
  };
  // 1. bloc ```json … ```
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const block = fenced?.[1];
  if (block !== undefined) {
    const r = tryParse(block);
    if (r) return r;
  }
  // 2. premier objet { … } équilibré (le texte peut contenir d'autres accolades après)
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0,
    inStr = false,
    esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return tryParse(text.slice(start, i + 1));
  }
  return null;
};

const UNREADABLE_SCALE = { refused: 'barème incomplet ou illisible' };
/**
 * Barème relevé par la veille, prêt à être proposé, ou la raison de l'écarter. `null` : aucun barème
 * relevé, ou exactement le vôtre. Une limite illisible au milieu est un refus : prise pour « sans
 * limite », elle ferait disparaître l'impôt des tranches suivantes.
 */
export const readTaxBrackets = (
  tb: FiscalWatchResult['taxBrackets'],
  fiscal: FiscalConfig,
): { brackets: TaxBracket[]; year: number } | { refused: string } | null => {
  if (!tb || tb.value === undefined || tb.value === null) return null;
  const list: readonly ({ limit?: number | null; rate?: number } | null | undefined)[] = Array.isArray(tb.value)
    ? tb.value
    : [];
  if (list.length < 4 || list.length > 7) return UNREADABLE_SCALE;
  const brackets: TaxBracket[] = [];
  for (const [i, b] of list.entries()) {
    if (!b || !isNum(b.rate)) return UNREADABLE_SCALE;
    const unlimited = isUnlimited(b.limit);
    if (unlimited !== (i === list.length - 1) || !(unlimited || isNum(b.limit))) return UNREADABLE_SCALE;
    // Un taux écrit en pourcentage (30 au lieu de 0,3) est ramené à une fraction.
    brackets.push({ limit: unlimited ? Infinity : Number(b.limit), rate: b.rate > 1 ? b.rate / 100 : b.rate });
  }
  const growing = brackets.every((b, i) => {
    const previous = brackets[i - 1];
    return b.rate <= 0.5 && b.limit > (previous?.limit ?? 0) && (previous ? b.rate > previous.rate : b.rate === 0);
  });
  if (!growing) return UNREADABLE_SCALE;
  if (sameTaxBrackets(brackets, fiscal.taxBrackets)) return null;
  if (!isOfficialSource(tb.source)) return { refused: 'source non officielle' };
  const { year } = tb;
  if (!isNum(year) || !Number.isInteger(year)) return { refused: 'année absente' };
  const known = Math.max(LATEST_TAX_SCALE.year, identifyTaxScale(fiscal.taxBrackets)?.year ?? fiscal.taxScaleYear ?? 0);
  if (year < known) return { refused: `barème de ${year}, plus ancien que celui de ${known}` };
  if (year > clockDate().getFullYear() + 1) return { refused: `année ${year} impossible` };
  return { brackets, year };
};

const bracketText = (b: TaxBracket): string =>
  isUnlimited(b.limit)
    ? `au-delà : ${formatRate(fractionToPercent(b.rate))}`
    : `jusqu'à ${eur(b.limit)} : ${formatRate(fractionToPercent(b.rate))}`;
/** Les tranches de `list` absentes de `other`, chacune avec son taux : une limite ou un taux modifié se voit. */
const changedBrackets = (list: TaxBracket[], other: TaxBracket[]): string => {
  const known = new Set(other.map(bracketText));
  return (
    list
      .map(bracketText)
      .filter(t => !known.has(t))
      .join(' ; ') || 'pas de tranche en plus'
  );
};

/** Écarts entre le relevé et vos paramètres. Valeurs publiques : écrites en clair, même en mode discret. */
export const diffFiscalWatch = (
  r: FiscalWatchResult,
  fiscal: FiscalConfig,
  accounts: SavingsAccount[],
): FiscalProposal[] => withClearAmounts(() => watchProposals(r, fiscal, accounts));

const watchProposals = (r: FiscalWatchResult, fiscal: FiscalConfig, accounts: SavingsAccount[]): FiscalProposal[] => {
  const out: FiscalProposal[] = [];
  // Plafond légal (`ceiling`) : une baisse exige une source officielle (isOfficialSource).
  const lowersWithoutOfficialSource = (w: WatchedValue, current: number | undefined) =>
    current !== undefined && w.value < current && !isOfficialSource(w.source);
  const field = (
    key: keyof FiscalConfig,
    label: string,
    w: WatchedValue | undefined,
    min: number,
    max: number,
    current: number | undefined,
    fmt: (n: number) => string,
    tol: number,
    ceiling = false,
  ) => {
    if (!inRange(w, min, max) || !differs(current, w.value, tol)) return;
    if (ceiling && lowersWithoutOfficialSource(w, current)) return;
    out.push({
      key,
      label,
      current: current === undefined ? '—' : fmt(current),
      proposed: fmt(w.value),
      source: safeSource(w.source),
      apply: s => ({ ...s, fiscal: { ...s.fiscal, [key]: w.value } }),
    });
  };
  const ceil = (k: 'livretA' | 'ldds' | 'lep', label: string, w?: WatchedValue) => {
    if (!inRange(w, 1000, 100000) || !differs(fiscal.ceilings[k], w.value, 0.5)) return;
    if (lowersWithoutOfficialSource(w, fiscal.ceilings[k])) return;
    out.push({
      key: `ceiling.${k}`,
      label,
      current: eur(fiscal.ceilings[k]),
      proposed: eur(w.value),
      source: safeSource(w.source),
      apply: s => ({ ...s, fiscal: { ...s.fiscal, ceilings: { ...s.fiscal.ceilings, [k]: w.value } } }),
    });
  };

  // Taux des livrets réglementés : appliqués à tous les comptes concernés, à la date d'effet.
  const rate = (groupKey: string, w?: WatchedValue) => {
    const group = REGULATED_RATE_GROUPS.find(g => g.key === groupKey);
    if (!group || !inRange(w, 0.1, 10)) return;
    const effective = effectiveOr(w.effectiveDate);
    const from = lateRates(
      accounts.filter(a => group.types.includes(a.type)),
      w.value,
      clockDate(),
      effective,
    );
    if (from === null) return;
    const source = safeSource(w.source);
    out.push({
      key: `rate.${groupKey}`,
      label: `Taux ${group.label}`,
      current: from,
      proposed: `${pct(w.value)} au ${slashDay(effective)}`,
      source,
      rate: {
        group: groupKey,
        groupLabel: group.label,
        from,
        value: w.value,
        effectiveDate: effective,
        ...(source ? { source } : {}),
      },
      apply: s => ({
        ...s,
        accounts: s.accounts.map(a => (group.types.includes(a.type) ? applyRateFrom(a, w.value, effective) : a)),
      }),
    });
  };

  rate('livretA', r.livretARate);
  rate('lep', r.lepRate);
  ceil('livretA', 'Plafond du Livret A', r.livretACeiling);
  ceil('ldds', 'Plafond du LDDS', r.lddsCeiling);
  ceil('lep', 'Plafond du LEP', r.lepCeiling);
  field(
    'lepIncomeCeiling',
    'Plafond de revenus LEP (1 part)',
    r.lepIncomeCeilingOnePart,
    15000,
    40000,
    fiscal.lepIncomeCeiling,
    eur,
    0.5,
    true,
  );
  field(
    'lepCeilingPerHalfPart',
    'Plafond LEP : ajout par demi-part',
    r.lepPerHalfPart,
    2000,
    15000,
    fiscal.lepCeilingPerHalfPart,
    eur,
    0.5,
    true,
  );
  field(
    'socialChargesCapital',
    'Prélèvements sociaux (placements)',
    r.socialChargesGeneral,
    0.1,
    0.3,
    fiscal.socialChargesCapital,
    n => pct(n * 100),
    0.0005,
  );
  field(
    'socialChargesLifeInsurance',
    "Prélèvements sociaux (assurance vie, PEL et CEL d'avant 2018)",
    r.socialChargesLifeInsurance,
    0.1,
    0.3,
    fiscal.socialChargesLifeInsurance,
    n => pct(n * 100),
    0.0005,
  );
  field(
    'standardAllowanceCap',
    "Plafond de l'abattement forfaitaire",
    r.allowanceCap,
    10000,
    25000,
    fiscal.standardAllowanceCap,
    eur,
    0.5,
    true,
  );
  field(
    'standardAllowanceMin',
    "Minimum de l'abattement forfaitaire",
    r.allowanceMin,
    300,
    1000,
    fiscal.standardAllowanceMin,
    eur,
    0.5,
    true,
  );
  // Dons à 75 % : les pages officielles citent encore l'ancien plafond (1 000 € pour les dons
  // d'avant le 14 octobre 2025). Sous le plafond en vigueur, rien n'est proposé sans une date
  // d'effet postérieure à ce relèvement : sinon c'est l'ancienne règle qui a été relevée.
  const donation = r.donation75Ceiling;
  const staleDonationCeiling =
    !!donation &&
    isNum(donation.value) &&
    donation.value < DONATION_75_CEILING &&
    !(isISODay(donation.effectiveDate) && donation.effectiveDate > DONATION_75_RAISE_DATE);
  if (!staleDonationCeiling)
    field(
      'donation75Ceiling',
      'Plafond des dons à 75 %',
      donation,
      500,
      3000,
      fiscal.donation75Ceiling,
      eur,
      0.5,
      true,
    );

  // Remboursement transport : seule une prorogation (année plus tardive) est proposée ; la
  // fin d'une mesure temporaire n'a pas besoin de la veille, elle est déjà dans l'app.
  const tr = r.transportExemptUntil;
  const maxYear = clockDate().getFullYear() + 5;
  if (
    inRange(tr, TRANSPORT_TEMPORARY_LAST_YEAR + 1, maxYear) &&
    Number.isInteger(tr.value) &&
    tr.value > transportExemptUntil(fiscal) &&
    isOfficialSource(tr.source)
  ) {
    const v = tr.value;
    out.push({
      key: 'transportExemptUntil',
      label: "Remboursement transport exonéré jusqu'à 75 %",
      current: `revenus ${transportExemptUntil(fiscal)}`,
      proposed: `revenus ${v}`,
      source: safeSource(tr.source),
      apply: s => ({ ...s, fiscal: { ...s.fiscal, transportExemptUntil: v } }),
    });
  }

  // Inflation INSEE : une nouvelle année (ou un chiffre révisé) remplace la valeur datée.
  // Année absente de la réponse : la dernière année close (le chiffre paraît mi-janvier).
  // Seule une année CLOSE est acceptée : un chiffre de l'année en cours est un glissement sur
  // un mois, pas la moyenne annuelle ; et seulement lu sur insee.fr ou un site de l'État.
  const inf = r.inflationAnnual;
  if (inRange(inf, -5, 20) && isInflationSource(inf.source)) {
    const thisYear = clockDate().getFullYear();
    const rawYear = inf.year ?? r.inflationYear?.value;
    const year =
      rawYear === undefined
        ? thisYear - 1
        : typeof rawYear === 'number' && Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= thisYear - 1
          ? rawYear
          : undefined;
    const cur = inflationOf(fiscal);
    if (year !== undefined && (year > cur.year || (year === cur.year && differs(cur.rate, inf.value, 0.005)))) {
      const figure = { rate: inf.value, year, ...(safeSource(inf.source) ? { source: safeSource(inf.source) } : {}) };
      out.push({
        key: 'inflation',
        label: 'Inflation annuelle (INSEE)',
        current: `${pct(cur.rate)} (${cur.year})`,
        proposed: `${pct(inf.value)} (${year})`,
        source: safeSource(inf.source),
        apply: s => ({ ...s, fiscal: { ...s.fiscal, inflation: figure } }),
      });
    }
  }

  const d = fiscal.decote ?? { single: 0, rate: 0.4525, threshold: 0 };
  if (inRange(r.decoteSingle, 500, 1500) && differs(d.single, r.decoteSingle.value, 0.5)) {
    const v = r.decoteSingle.value;
    out.push({
      key: 'decote.single',
      label: 'Décote (personne seule)',
      current: eur(d.single),
      proposed: eur(v),
      source: safeSource(r.decoteSingle.source),
      apply: s => ({ ...s, fiscal: { ...s.fiscal, decote: { ...d, ...s.fiscal.decote, single: v } } }),
    });
  }
  if (inRange(r.decoteThreshold, 1000, 3500) && differs(d.threshold, r.decoteThreshold.value, 0.5)) {
    const v = r.decoteThreshold.value;
    out.push({
      key: 'decote.threshold',
      label: 'Seuil de la décote',
      current: eur(d.threshold),
      proposed: eur(v),
      source: safeSource(r.decoteThreshold.source),
      apply: s => ({ ...s, fiscal: { ...s.fiscal, decote: { ...d, ...s.fiscal.decote, threshold: v } } }),
    });
  }

  // Barème : complet, officiel et au moins aussi récent que le vôtre (readTaxBrackets), sinon ignoré.
  const scale = readTaxBrackets(r.taxBrackets, fiscal);
  if (scale && 'brackets' in scale) {
    const { brackets, year } = scale;
    out.push({
      key: 'taxBrackets',
      label: `Barème de l'impôt ${year}`,
      source: safeSource(r.taxBrackets?.source),
      current: changedBrackets(fiscal.taxBrackets, brackets),
      proposed: changedBrackets(brackets, fiscal.taxBrackets),
      apply: s => ({
        ...s,
        fiscal: {
          ...s.fiscal,
          taxBrackets: brackets,
          taxScaleYear: year,
          taxBracketsHistory: [
            ...(s.fiscal.taxBracketsHistory || []),
            { year: s.fiscal.taxScaleYear, replacedOn: localTodayISO(), brackets: s.fiscal.taxBrackets },
          ],
        },
      }),
    });
  }
  return out;
};

const WATCH_INTERVAL_DAYS = 7;
export const isWatchDue = (lastCheckISO: string | undefined, now: Date = clockDate()): boolean =>
  !lastCheckISO || now.getTime() - new Date(lastCheckISO).getTime() >= WATCH_INTERVAL_DAYS * 86_400_000;
