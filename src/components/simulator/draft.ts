// Scénarios de « Et si… », gardés quand on change d'écran : comme les saisies d'Actualiser (update/draft), dans
// sessionStorage, propre à l'onglet et effacé à la déconnexion (clé « trace »). Sans stockage, l'écran repart vide.
import { isISODay } from '../../lib/dates';
import { ignore } from '../../lib/ignore';
import type { Scenario } from '../../lib/simulator';
import { storageKey } from '../../lib/storageKeys';

const KEY = storageKey('simulatorDraft');

export const HORIZONS = ['12', '24', '36', '60'] as const;
export type Horizon = (typeof HORIZONS)[number];

export interface SimulatorDraft {
  horizon: Horizon;
  scenarios: Scenario[];
  /** Objectif ; `null` : aucun. */
  target: number | null;
}
const EMPTY: SimulatorDraft = { horizon: '24', scenarios: [], target: null };

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Scénario relu, ou rien s'il n'a pas la forme attendue (version d'avant, stockage retouché). */
const readable = (raw: unknown): Scenario[] => {
  if (typeof raw !== 'object' || raw === null) return [];
  const { kind, id, amount, month, months, date, label } = raw as Record<string, unknown>;
  if (typeof id !== 'string') return [];
  if (kind === 'purchase' && isAmount(amount) && isAmount(month))
    return [{ kind, id, amount, month, ...(typeof label === 'string' ? { label } : {}) }];
  if (kind === 'prepay' && isAmount(amount) && isAmount(month)) return [{ kind, id, amount, month }];
  if (kind === 'pause' && isAmount(month) && isAmount(months)) return [{ kind, id, month, months }];
  if (kind === 'monthly' && isAmount(amount)) return [{ kind, id, amount }];
  if (kind === 'restitution' && typeof date === 'string' && isISODay(date)) return [{ kind, id, date }];
  return [];
};

export const loadSimulatorDraft = (): SimulatorDraft => {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw) return EMPTY;
    return {
      horizon: HORIZONS.find(h => h === raw.horizon) ?? EMPTY.horizon,
      scenarios: Array.isArray(raw.scenarios) ? raw.scenarios.flatMap(readable) : [],
      target: isAmount(raw.target) ? raw.target : null,
    };
  } catch (e) {
    return ignore('scénarios illisibles ou stockage bloqué : « Et si… » repart vide', EMPTY)(e);
  }
};

export const saveSimulatorDraft = (draft: SimulatorDraft) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch (e) {
    ignore('stockage indisponible : les scénarios restent le temps de l’écran')(e);
  }
};
