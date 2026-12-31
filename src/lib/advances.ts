// Argent avancé : frais payés pour le travail (remboursés avec une paie) et carnet « qui me
// doit quoi » (colocation, couple, cadeaux communs). Un pense-bête : rien ici ne modifie un
// solde. Les prénoms ne partent jamais chez Gemini (lib/askSnapshot n'envoie pas cette liste).
import type { Advance, PayRecord } from '../types';
import { daysBetween, parseISODate } from './dates';
import { formatEUR } from './format';
import { round2 } from './money';
import { isValidDay } from './wishes';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Entrées illisibles écartées ; `undefined` si la liste est absente. */
export const sanitizeAdvances = (raw: unknown): Advance[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  return raw.flatMap((e): Advance[] => {
    if (!isObj(e) || typeof e.id !== 'string' || !e.id || seen.has(e.id)) return [];
    if (typeof e.amount !== 'number' || !Number.isFinite(e.amount) || !(e.amount > 0) || !isValidDay(e.date)) return [];
    const who = typeof e.who === 'string' ? e.who.trim() : '';
    if (e.kind !== 'work' && !who) return [];
    seen.add(e.id);
    const { who: _who, label: _label, settledOn: _settledOn, iOwe: _iOwe, ...rest } = e;
    const out: Advance = {
      ...(rest as unknown as Advance),
      id: e.id,
      kind: e.kind === 'work' ? 'work' : 'person',
      amount: round2(e.amount),
      date: e.date,
    };
    if (out.kind === 'person') {
      out.who = who;
      if (e.iOwe === true) out.iOwe = true;
    }
    if (typeof e.label === 'string' && e.label.trim()) out.label = e.label.trim();
    if (isValidDay(e.settledOn)) out.settledOn = e.settledOn;
    return [out];
  });
};

/** Réglée à la main, ou reconnue dans une paie (`advanceIds`) : supprimer la paie la rouvre. */
export const isSettled = (a: Advance, pays: Pick<PayRecord, 'advanceIds'>[] = []): boolean =>
  !!a.settledOn || pays.some(p => p.advanceIds?.includes(a.id));

const byDate = (a: Advance, b: Advance) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
export const pendingAdvances = (list: Advance[] | undefined, pays: PayRecord[] = []): Advance[] =>
  (list ?? []).filter(a => !isSettled(a, pays)).sort(byDate);

/** Frais de travail que la paie `payId` peut rembourser : en attente, ou déjà reconnus par elle. */
export const workAdvancesFor = (
  list: Advance[] | undefined,
  pays: PayRecord[],
  payId: string | undefined,
  receivedOn: string,
): Advance[] =>
  (list ?? [])
    .filter(
      a =>
        a.kind === 'work' &&
        a.date <= receivedOn &&
        !isSettled(
          a,
          pays.filter(p => p.id !== payId),
        ),
    )
    .sort(byDate);

/** Écart toléré entre la paie habituelle et la paie reçue (elle varie de quelques euros). */
const MATCH_TOLERANCE = 2;
/** Frais qui expliquent un écart de paie : tous ensemble, sinon un seul ; vide sinon. */
export const advancesMatching = (list: Advance[], gap: number): Advance[] => {
  const close = (v: number) => Math.abs(v - gap) <= MATCH_TOLERANCE;
  if (gap < 1 || list.length === 0) return [];
  if (close(total(list))) return list;
  const one = list.find(a => close(a.amount));
  return one ? [one] : [];
};
export const total = (list: Advance[]): number => round2(list.reduce((s, a) => s + a.amount, 0));

const nameKey = (who: string) =>
  who
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export interface PersonBalance {
  who: string;
  /** Positif : la personne vous doit ; négatif : vous lui devez. */
  net: number;
  items: Advance[];
}
/** Un solde par personne (« Léa » et « lea » : la même), le plus gros montant d'abord. */
export const personBalances = (pending: Advance[]): PersonBalance[] => {
  const groups = new Map<string, PersonBalance>();
  for (const a of pending) {
    if (a.kind !== 'person' || !a.who) continue;
    const g = groups.get(nameKey(a.who)) ?? { who: a.who, net: 0, items: [] };
    g.net = round2(g.net + (a.iOwe ? -a.amount : a.amount));
    g.items.push(a);
    groups.set(nameKey(a.who), g);
  }
  return [...groups.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.who.localeCompare(b.who, 'fr'));
};

/** Prénoms déjà notés, les plus récents d'abord. */
export const knownPeople = (list: Advance[] | undefined): string[] => {
  const seen = new Set<string>();
  return [...(list ?? [])]
    .sort((a, b) => byDate(b, a))
    .flatMap(a => {
      if (a.kind !== 'person' || !a.who || seen.has(nameKey(a.who))) return [];
      seen.add(nameKey(a.who));
      return [a.who];
    });
};

/** « 24 € », « 24,50 € ». */
export const euros = (v: number): string => formatEUR(v, Number.isInteger(v) ? 0 : 2);
const reasons = (items: Advance[]) => {
  const labels = [...new Set(items.flatMap(a => (a.label ? [a.label] : [])))];
  return labels.length > 0 && labels.length <= 4 ? ` (${labels.join(', ')})` : '';
};
/** Message prêt à envoyer. */
export const settleMessage = (b: PersonBalance): string => {
  if (Math.abs(b.net) < 0.005) return 'On est quittes !';
  return b.net > 0
    ? `On est quittes si tu me fais ${euros(b.net)}${reasons(b.items)}.`
    : `Je te dois ${euros(-b.net)}${reasons(b.items)}, je m'en occupe.`;
};

export interface AdvanceReminder {
  key: string;
  text: string;
  detail: string;
}
/** Un prêt entre proches se rappelle au bout d'un mois, pas avant. */
const PERSON_REMINDER_DAYS = 30;
/** Rappels de l'Accueil : frais qu'une paie est passée sans rembourser, et ce qu'on vous doit depuis un mois. */
export const advanceReminders = (list: Advance[] | undefined, pays: PayRecord[], today: string): AdvanceReminder[] => {
  const pending = pendingAdvances(list, pays);
  const out: AdvanceReminder[] = [];
  const work = pending.filter(a => a.kind === 'work' && pays.some(p => p.kind !== 'extra' && p.receivedOn > a.date));
  if (work.length > 0) {
    const labels = work.flatMap(a => (a.label ? [a.label] : []));
    out.push({
      key: 'advance-work',
      text: `Toujours pas remboursé : ${euros(total(work))}`,
      detail: `${labels.length > 0 ? `${labels.slice(0, 3).join(', ')} : a` : 'A'}vancé pour votre travail, et votre dernière paie ne le comprenait pas.`,
    });
  }
  for (const b of personBalances(pending)) {
    const oldest = b.items.find(a => !a.iOwe);
    if (b.net <= 0 || !oldest) continue;
    const days = daysBetween(parseISODate(oldest.date), parseISODate(today));
    if (days < PERSON_REMINDER_DAYS) continue;
    out.push({
      key: `advance-${nameKey(b.who)}`,
      text: `${b.who} vous doit ${euros(b.net)}`,
      detail: `Depuis ${days < 60 ? 'un mois' : `${Math.floor(days / 30)} mois`}. Un message prêt à envoyer vous attend dans Comptes.`,
    });
  }
  return out;
};
