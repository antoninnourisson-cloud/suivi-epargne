// src/components/AccountUpdate.tsx
// Écran « Actualiser les soldes » : une ligne compacte par compte, qui se déplie sur la
// saisie (nouveau solde, total affiché par la banque, ou ajustement « + / − x € »), ou se
// confirme tel quel (« Inchangé »).
// Toute la logique des brouillons vit ici (calculs purs dans update/draft) ; les lignes
// (update/AccountUpdateRow) affichent. L'enregistrement passe par la commande
// updateBalances : saisie illisible refusée, arrondi au centime, part propre ≥ 0, intérêts
// et variations de valeur hors épargne.
import React, { useState, useEffect, useRef } from 'react';
import type { FiscalConfig, SavingsAccount } from '../types';
import { Button } from './Button';
import { Card, EmptyState, PageHeader } from './ui';
import { AccountUpdateRow } from './update/AccountUpdateRow';
import {
  DEFAULT_ADJUST,
  breakdownDraft,
  clearStoredDrafts,
  draftToUpdate,
  loadStoredDrafts,
  parseDeposits,
  saveStoredDrafts,
  type Adjust,
  type Draft,
  type DraftField,
} from './update/draft';
import { CheckCheck, Save, Wallet, CheckCircle, FileText, Percent } from 'lucide-react';
import { useSaveFeedback } from '../hooks/useSaveFeedback';
import { Dialog, emptyDialog, type DialogState } from './Dialog';
import { parseFrenchNumber, unreadableAmountMessage } from '../lib/numbers';
import { must } from '../lib/must';
import { tracksDeposits, depositsAfterWithdrawal } from '../lib/finance';
import type { BalanceUpdate } from '../lib/commands';
import { localTodayISO, parseISODate } from '../lib/dates';
import { balanceFreshness, canConfirmInBulk, describeCheckAge, oldestCheckFirst } from '../lib/freshness';
import { ownShare } from '../lib/accountSplit';
import { formatEUR, withClearAmounts, toInputAmount } from '../lib/format';
import { isUnlikelyBalance, oddAmountsQuestion } from '../lib/unlikelyAmount';
import type { YearClosings } from '../lib/closingChecks';

interface AccountUpdateProps {
  accounts: SavingsAccount[];
  /** Taux d'impôt et de prélèvements : intérêts de l'année écoulée proposés après impôt. */
  fiscalConfig: FiscalConfig;
  /** Clôtures d'année : des intérêts déjà réglés là-bas ne sont pas reproposés ici. */
  yearClosings?: YearClosings;
  /** Enregistre les nouveaux soldes (`updateBalances` de useAccountActions) ; renvoie le refus ou `null`. */
  onSave: (updates: BalanceUpdate[]) => string | null;
  onAddAccount?: () => void;
  /** « Lire un relevé » : soldes et opérations proposés d'après le relevé de la banque. */
  onReadStatement?: () => void;
  /** « Un taux a changé ? » : la feuille des taux (livrets bancaires, assurance vie). */
  onRateChanged?: () => void;
}

const FIELDS: readonly DraftField[] = [
  'owned',
  'parental',
  'date',
  'deposits',
  'cashFlow',
  'bankTotal',
  'interest',
  'cash',
];
const copyField = <K extends DraftField>(to: Draft, from: Draft, k: K) => {
  to[k] = from[k];
};
/** Brouillon frais d'un compte, sur lequel on reporte les champs saisis (`touched`) d'un ancien. */
const mergeDraft = (fresh: Draft, d: Draft | undefined): Draft => {
  if (!d?.touched?.length) return fresh;
  const merged: Draft = { ...fresh, touched: d.touched };
  for (const f of d.touched) copyField(merged, d, f);
  return merged;
};

export const AccountUpdate: React.FC<AccountUpdateProps> = ({
  accounts,
  fiscalConfig,
  yearClosings,
  onSave,
  onAddAccount,
  onReadStatement,
  onRateChanged,
}) => {
  const today = localTodayISO();
  // Le succès n'est annoncé qu'après une écriture Drive CONFIRMÉE (voir useSaveFeedback).
  const { status: saveStatus, markPending } = useSaveFeedback();

  const draftFrom = (account: SavingsAccount): Draft => ({
    owned: toInputAmount(account.ownedAmount),
    parental: toInputAmount(account.parentalCapital),
    date: today,
    deposits: account.totalDeposits !== undefined ? toInputAmount(account.totalDeposits) : '',
    cashFlow: 0,
  });
  // Saisie restaurée : l'écran a été quitté (autre onglet de l'app, verrouillage) avant
  // l'enregistrement. Voir update/draft (sessionStorage).
  const [restoredIds, setRestoredIds] = useState<string[]>(() => {
    const stored = loadStoredDrafts();
    return accounts.filter(a => stored[a.id]?.touched?.length).map(a => a.id);
  });
  const [updates, setUpdatesRaw] = useState<Record<string, Draft>>(() => {
    const stored = loadStoredDrafts();
    return Object.fromEntries(accounts.map(a => [a.id, mergeDraft(draftFrom(a), stored[a.id])]));
  });
  useEffect(() => {
    saveStoredDrafts(updates);
  }, [updates]);
  // Toute modification passe par ici : on retient CHAMP PAR CHAMP ce que l'utilisateur a
  // saisi. Les champs non touchés suivent les comptes en direct (changer seulement la date
  // n'empêche plus un ajout rapide d'être pris en compte).
  const setUpdates = (fn: (prev: Record<string, Draft>) => Record<string, Draft>) =>
    setUpdatesRaw(prev => {
      const next = fn(prev);
      for (const [id, draft] of Object.entries(next)) {
        if (draft === prev[id]) continue;
        const changed = FIELDS.filter(f => draft[f] !== prev[id]?.[f]);
        next[id] = { ...draft, touched: [...new Set([...(prev[id]?.touched || []), ...changed])] };
      }
      return next;
    });
  useEffect(() => {
    setUpdatesRaw(prev => Object.fromEntries(accounts.map(a => [a.id, mergeDraft(draftFrom(a), prev[a.id])])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draftFrom change à chaque rendu : seuls les comptes comptent
  }, [accounts]);

  // Lignes dépliées (plusieurs à la fois possibles). Avec un seul compte, il est ouvert ;
  // une saisie restaurée l'est aussi.
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(accounts.length === 1 ? accounts.map(a => a.id) : restoredIds),
  );
  const toggle = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Le plus ancien solde en tête. L'ordre se décide à l'ouverture de l'écran : une ligne ne se
  // déplace jamais sous le doigt, même une fois enregistrée. Un compte ajouté entre-temps suit.
  const [order] = useState(() => oldestCheckFirst(accounts, parseISODate(today)).map(a => a.id));
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  const listed = [...accounts].sort((a, b) => rank(a.id) - rank(b.id));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [question, setQuestion] = useState<DialogState>(emptyDialog);
  // « Inchangé » : soldes confirmés tels quels, enregistrés avec le reste (le constat est
  // daté, sans mouvement : le rappel « Solde à vérifier » s'éteint).
  const [confirmed, setConfirmed] = useState<Set<string>>(() => new Set());
  const toggleConfirmed = (id: string) => {
    setSaveError(null);
    setConfirmed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** Saisie en cours d'un compte ; à défaut, son brouillon frais (comme à l'affichage). */
  const draftOf = (drafts: Record<string, Draft>, id: string): Draft =>
    drafts[id] ??
    draftFrom(
      must(
        accounts.find(a => a.id === id),
        'compte du brouillon',
      ),
    );
  const patchDraft = (id: string, patch: Partial<Draft>) => {
    setSaveError(null);
    setUpdates(prev => ({ ...prev, [id]: { ...draftOf(prev, id), ...patch } }));
  };
  const handleOwnedChange = (id: string, val: string) => patchDraft(id, { owned: val, bankTotal: undefined });
  const handleParentalChange = (id: string, val: string) => patchDraft(id, { parental: val, bankTotal: undefined });
  const handleDepositsChange = (id: string, val: string) => patchDraft(id, { deposits: val });
  const handleDateChange = (id: string, val: string) => patchDraft(id, { date: val });
  const handleInterestChange = (id: string, val: string | undefined) => patchDraft(id, { interest: val });
  const handleCashChange = (id: string, val: string | undefined) => patchDraft(id, { cash: val });

  // --- AJUSTEMENT RAPIDE : « +/- x € sur ma part / celle des parents » ---
  // Évite de recalculer soi-même le nouveau solde : l'écart est appliqué au montant en
  // cours de saisie (et donc cumulable), puis enregistré avec le reste via « Tout
  // enregistrer ». Le récapitulatif de la ligne montre le résultat avant validation.
  const [adjusts, setAdjusts] = useState<Record<string, Adjust>>({});
  const [adjustErrors, setAdjustErrors] = useState<Record<string, string | null>>({});
  const adjustFor = (id: string): Adjust => adjusts[id] ?? DEFAULT_ADJUST;
  const patchAdjust = (id: string, patch: Partial<Adjust>) => {
    // Fusion sur l'état le plus RÉCENT (`prev`), pas sur celui du rendu courant : deux
    // clics rapprochés (« − » puis « Parents ») s'écrasaient sinon l'un l'autre.
    setAdjusts(prev => ({ ...prev, [id]: { ...(prev[id] ?? DEFAULT_ADJUST), ...patch } }));
    setAdjustErrors(prev => ({ ...prev, [id]: null }));
  };

  const applyAdjust = (id: string) => {
    const a = adjustFor(id);
    const amount = parseFrenchNumber(a.amount);
    if (amount === null || amount <= 0) {
      setAdjustErrors(prev => ({
        ...prev,
        [id]:
          a.amount.trim() === '' || amount !== null
            ? 'Saisissez un montant supérieur à 0.'
            : unreadableAmountMessage(a.amount, '250'),
      }));
      return;
    }
    const current = parseFrenchNumber(draftOf(updates, id)[a.target]);
    if (current === null) {
      setAdjustErrors(prev => ({ ...prev, [id]: "Corrigez d'abord le montant saisi plus haut." }));
      return;
    }
    const next = Math.round((current + a.sign * amount) * 100) / 100;
    if (next < 0) {
      setAdjustErrors(prev => ({
        ...prev,
        [id]: `Impossible : ${a.target === 'owned' ? 'votre part' : 'la part des parents'} deviendrait négative (${formatEUR(next)}).`,
      }));
      return;
    }
    const account = accounts.find(acc => acc.id === id);
    const draft = draftOf(updates, id);
    const deposits = parseDeposits(draft.deposits);
    const tracksCash =
      !!account && tracksDeposits(account.type) && typeof deposits === 'number' && a.isCash && a.target === 'owned';
    const valueBefore = (parseFrenchNumber(draft.owned) ?? 0) + (parseFrenchNumber(draft.parental) ?? 0);
    setUpdates(prev => ({
      ...prev,
      [id]: {
        ...draftOf(prev, id),
        [a.target]: toInputAmount(next),
        ...(tracksCash
          ? {
              cashFlow: draftOf(prev, id).cashFlow + a.sign * amount,
              cash: undefined,
              deposits: toInputAmount(
                Math.round(
                  (a.sign > 0 ? deposits + amount : depositsAfterWithdrawal(deposits, valueBefore, amount)) * 100,
                ) / 100,
              ),
            }
          : {}),
      },
    }));
    patchAdjust(id, { amount: '' });
  };

  const computeBreakdown = (account: SavingsAccount) =>
    breakdownDraft(account, updates[account.id] ?? draftFrom(account), fiscalConfig, { today, yearClosings });
  const breakdowns = new Map(accounts.map(account => [account.id, computeBreakdown(account)]));
  const breakdownOf = (account: SavingsAccount) => breakdowns.get(account.id) ?? computeBreakdown(account);
  const changedCount = accounts.filter(account => breakdownOf(account).changed).length;
  // Confirmés sans écart (une saisie l'emporte sur « Inchangé »).
  const confirmedCount = accounts.filter(account => confirmed.has(account.id) && !breakdownOf(account).changed).length;
  const pendingCount = changedCount + confirmedCount;
  // « Tout est inchangé » : les comptes qui restent à confirmer, sans ceux déjà modifiés.
  const unconfirmed = accounts.filter(
    a => !confirmed.has(a.id) && !breakdownOf(a).changed && canConfirmInBulk(a, parseISODate(today)),
  );
  const confirmRest = () => {
    setSaveError(null);
    setConfirmed(prev => new Set([...prev, ...unconfirmed.map(a => a.id)]));
  };

  // Saisie directe du total affiché par la banque : la part propre en est déduite, le
  // capital parental (qui ne bouge pas) restant tel quel.
  const handleBankTotalChange = (id: string, val: string) => {
    setSaveError(null);
    setUpdates(prev => {
      const u = draftOf(prev, id);
      const total = parseFrenchNumber(val);
      const parental = parseFrenchNumber(u.parental) ?? 0;
      // Total inférieur à la part des parents : saisie incohérente, la part propre n'est
      // pas touchée (message sous le champ).
      const owned = total === null || total < parental ? u.owned : toInputAmount(ownShare(total, parental));
      return { ...prev, [id]: { ...u, bankTotal: val, owned } };
    });
  };

  /** Tout revient aux soldes enregistrés ; la saisie conservée est effacée. */
  const resetDrafts = () => {
    setUpdatesRaw(Object.fromEntries(accounts.map(a => [a.id, draftFrom(a)])));
    setConfirmed(new Set());
    setRestoredIds([]);
    clearStoredDrafts();
  };

  /** `asked` : la question à laquelle on vient de répondre « Oui ». */
  const handleSaveAll = (asked?: string) => {
    const rows = accounts
      .map(account => ({ account, draft: updates[account.id] ?? draftFrom(account), b: breakdownOf(account) }))
      .filter(r => r.b.changed || confirmed.has(r.account.id));
    const invalid = rows.find(r => r.b.changed && Object.keys(r.b.errors).length > 0);
    if (invalid) {
      setSaveError(`${invalid.account.name} : ${Object.values(invalid.b.errors)[0]}`);
      setExpanded(prev => new Set(prev).add(invalid.account.id));
      return;
    }
    // Faute de frappe probable (un chiffre en trop) : une question avant d'enregistrer.
    const odd = rows.filter(
      r => r.b.owned !== null && isUnlikelyBalance(r.account.type, r.account.ownedAmount, r.b.owned),
    );
    if (odd.length > 0) {
      const doubt = withClearAmounts(() =>
        oddAmountsQuestion(
          odd.map(({ account, b }) => {
            const { days } = balanceFreshness(account, parseISODate(today));
            return {
              name: `${account.name}${account.parentalCapital > 0 ? ', votre part' : ''}`,
              amount: b.owned ?? 0,
              known: `Il y avait ${formatEUR(account.ownedAmount)}${days === null ? '' : ` (${describeCheckAge(days)})`}.`,
            };
          }),
        ),
      );
      if (asked === undefined) {
        setExpanded(prev => new Set([...prev, ...odd.map(r => r.account.id)]));
        // « Oui » enregistre sur les comptes du moment : un versement synchronisé entre-temps n'est pas perdu.
        setQuestion({ open: true, kind: 'confirm', ...doubt, onConfirm: () => saveRef.current(doubt.message) });
        return;
      }
      if (doubt.message !== asked) {
        setSaveError('Vos comptes ont changé pendant la question. Relisez, puis enregistrez de nouveau.');
        return;
      }
    }
    const error = onSave(
      rows.map(x => ({
        ...draftToUpdate(x.account, x.draft, x.b),
        ...(confirmed.has(x.account.id) ? { confirm: true } : {}),
      })),
    );
    if (error) {
      setSaveError(error);
      return;
    }
    setSaveError(null);
    markPending();
    // Brouillons remis à zéro : un second « Enregistrer » ne rejoue pas les versements
    // (le flux d'argent `cashFlow` aurait été compté deux fois).
    setUpdatesRaw(prev =>
      Object.fromEntries(
        Object.entries(prev).map(([id, d]) => [
          id,
          { ...d, cashFlow: 0, interest: undefined, cash: undefined, touched: [] },
        ]),
      ),
    );
    setConfirmed(new Set());
    setRestoredIds([]);
    clearStoredDrafts();
  };
  const saveRef = useRef(handleSaveAll);
  saveRef.current = handleSaveAll;

  if (accounts.length === 0) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Actualiser les soldes" />
        <Card>
          <EmptyState
            icon={Wallet}
            title="Ajoutez d'abord un compte"
            action={onAddAccount && <Button onClick={onAddAccount}>Ajouter un compte</Button>}
          >
            Ici, vous mettrez à jour vos soldes d'après vos relevés.
          </EmptyState>
        </Card>
      </div>
    );
  }

  const changedLabel = [
    changedCount > 0 &&
      `${changedCount} compte${changedCount > 1 ? 's' : ''} modifié${changedCount > 1 ? 's' : ''}${restoredIds.length > 0 ? ' (saisie restaurée)' : ''}`,
    confirmedCount > 0 &&
      `${confirmedCount} solde${confirmedCount > 1 ? 's' : ''} confirmé${confirmedCount > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const saved = saveStatus === 'saved' && (
    <span role="status" className="text-sm font-medium text-primary flex items-center gap-1">
      <CheckCircle className="w-4 h-4" aria-hidden="true" /> Enregistré sur Drive
    </span>
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Actualiser les soldes"
        subtitle="Indiquez vos nouveaux soldes et la date du constat. Vos graphiques s'adapteront automatiquement."
        actions={
          <>
            {saved}
            {onReadStatement && (
              <Button variant="tonal" onClick={onReadStatement}>
                <FileText className="w-4 h-4" aria-hidden="true" /> Lire un relevé
              </Button>
            )}
            {/* Bouton désactivé : on dit pourquoi (Button, état désactivé Material 3). */}
            {pendingCount === 0 && saveStatus === 'idle' && (
              <span id="update-save-why" className="text-sm text-on-surface-variant">
                Aucun solde modifié ni confirmé
              </span>
            )}
            <Button
              onClick={() => handleSaveAll()}
              isLoading={saveStatus === 'pending'}
              disabled={pendingCount === 0}
              aria-describedby={pendingCount === 0 && saveStatus === 'idle' ? 'update-save-why' : undefined}
            >
              <Save className="w-4 h-4" aria-hidden="true" /> Tout enregistrer
            </Button>
          </>
        }
      />

      {saveError && (
        <p role="alert" className="mb-4 rounded-xl bg-error-container text-on-error-container p-3 text-sm font-medium">
          {saveError}
        </p>
      )}

      <Dialog state={question} onClose={() => setQuestion(emptyDialog)} />

      {unconfirmed.length > 1 && (
        <Button variant="tonal" onClick={confirmRest} className="mb-4 max-sm:w-full max-sm:h-12">
          <CheckCheck className="w-4 h-4" aria-hidden="true" />{' '}
          {pendingCount > 0 ? 'Le reste est inchangé' : 'Tout est inchangé'}
        </Button>
      )}

      <Card padding="none" className="overflow-hidden">
        <ul className="divide-y divide-outline-variant" aria-label="Comptes à actualiser">
          {listed.map(account => (
            <AccountUpdateRow
              key={account.id}
              account={account}
              draft={updates[account.id] ?? draftFrom(account)}
              breakdown={breakdownOf(account)}
              adjust={adjustFor(account.id)}
              adjustError={adjustErrors[account.id]}
              today={today}
              expanded={expanded.has(account.id)}
              onToggle={() => toggle(account.id)}
              confirmed={confirmed.has(account.id)}
              onToggleConfirmed={() => toggleConfirmed(account.id)}
              onOwnedChange={val => handleOwnedChange(account.id, val)}
              onParentalChange={val => handleParentalChange(account.id, val)}
              onBankTotalChange={val => handleBankTotalChange(account.id, val)}
              onDepositsChange={val => handleDepositsChange(account.id, val)}
              onDateChange={val => handleDateChange(account.id, val)}
              onInterestChange={val => handleInterestChange(account.id, val)}
              onCashChange={val => handleCashChange(account.id, val)}
              onPatchAdjust={patch => patchAdjust(account.id, patch)}
              onApplyAdjust={() => applyAdjust(account.id)}
            />
          ))}
        </ul>
      </Card>

      {onRateChanged && (
        <Button variant="text" size="sm" onClick={onRateChanged} className="mt-2 -ml-3">
          <Percent className="w-4 h-4" aria-hidden="true" /> Un taux a changé ?
        </Button>
      )}

      {pendingCount > 0 && (
        <div className="fixed left-4 right-4 bottom-20 md:bottom-6 md:left-auto md:right-8 md:w-[28rem] z-30 flex items-center justify-between gap-2 p-3 pl-5 rounded-2xl bg-inverse-surface text-inverse-on-surface shadow-lg">
          <span className="text-sm font-medium">{changedLabel}</span>
          <span className="flex items-center gap-1 shrink-0">
            <Button
              variant="text"
              onClick={resetDrafts}
              className="text-inverse-primary! enabled:hover:bg-inverse-primary/10!"
            >
              Abandonner
            </Button>
            <Button
              onClick={() => handleSaveAll()}
              isLoading={saveStatus === 'pending'}
              className="bg-inverse-primary! text-inverse-surface!"
            >
              <Save className="w-4 h-4" aria-hidden="true" /> Enregistrer
            </Button>
          </span>
        </div>
      )}
      {pendingCount > 0 && <div className="h-24" aria-hidden />}
    </div>
  );
};
