// Écran « Mes comptes » (Material 3) : liste, filtres par étiquette (total par projet),
// fraîcheur du solde et performance de chaque compte, mouvements, création et modification.
// Les calculs viennent de lib (freshness, performance, accountTypes, finance).
import React, { useMemo, useState } from 'react';
import { AccountMovement, AccountType, FiscalConfig, SavingsAccount } from '../types';
import type { View } from '../navigation';
import type { RateChangesInput } from '../lib/commands/rates';
import { AccountForm, type AccountSaveMeta } from './AccountForm';
import { AccountDetails } from './accounts/AccountDetails';
import { ReconcileLine } from './accounts/ReconcileLine';
import type { CommandResult, CommandState } from '../lib/commands';
import { RegulatedRatesEditor } from './RegulatedRatesEditor';
import { AccountMovementList, type DisplayMovement } from './AccountMovementList';
import { AccountTotal } from './AccountTotal';
import { columnDecimals, elideDe, formatEUR, formatSignedEUR } from '../lib/format';
import { PlusCircle, Pencil, Trash2, ChevronDown, Tag, CheckCircle2, FileText, Wallet } from 'lucide-react';
import { bankTotal } from '../lib/accountSplit';
import { signedAmount } from '../lib/money';
import { clockDate } from '../lib/clock';
import { withBalanceCheck } from '../lib/commands/accounts';
import { localTodayISO } from '../lib/dates';
import { balanceFreshness, describeCheckAge, offersBalanceCheck } from '../lib/freshness';
import { accountTotals, ACCOUNT_TYPE_LABELS, totalsForTag } from '../lib/accountTypes';
import { Button, Card, Chip, EmptyState, MoneyText, OverflowMenu, PageHeader, Section } from './ui';
import { QuickAddPageButton } from './QuickAddFab';

interface AccountsViewProps {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  /** Mise à jour des taux des livrets (à partir de l'état le plus récent). */
  /** Commande officielle pour mettre à jour les taux avec toast et « Annuler ». */
  onApplyRates: (input: RateChangesInput, onUndo?: () => void) => string | null;
  setView: (v: View) => void;
  editingAccount: SavingsAccount | undefined;
  setEditingAccount: (a: SavingsAccount | undefined) => void;
  showForm: boolean;
  setShowForm: (v: boolean) => void;
  handleSaveAccount: (acc: SavingsAccount, meta?: AccountSaveMeta) => void;
  handleDeleteAccount: (acc: SavingsAccount) => void;
  handleDeleteMovement: (accountId: string, movementId: string) => void;
  onEditMovement: (accountId: string, movementId: string) => void;
  /** Dit d'où vient un écart avec la banque ; `false` si rien n'a été fait. */
  onExplain: (explain: (state: CommandState) => CommandResult) => boolean;
  hasParental: boolean;
  /** « Lire un relevé » depuis la fiche d'un compte (proposé pour ce compte). */
  onReadStatement?: (accountId: string) => void;
  /** « Mouvement » à côté de « Ajouter un compte » (téléphone). */
  onAddMovement?: () => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  fiscalConfig,
  onApplyRates,
  setView,
  editingAccount,
  setEditingAccount,
  showForm,
  setShowForm,
  handleSaveAccount,
  handleDeleteAccount,
  handleDeleteMovement,
  onEditMovement,
  onExplain,
  hasParental,
  onReadStatement,
  onAddMovement,
}) => {
  const [groupSmallMovements, setGroupSmallMovements] = useState(true);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);

  // Regroupe les mouvements < 1€ (bruit typique des PEE) en une ligne synthétique.
  const buildDisplayMovements = (movements: AccountMovement[]): DisplayMovement[] => {
    const sorted = [...movements].sort((a, b) => b.date.localeCompare(a.date));
    if (!groupSmallMovements) return sorted;
    const small = sorted.filter(m => Math.abs(m.amount) < 1);
    const large = sorted.filter(m => Math.abs(m.amount) >= 1);
    const [firstSmall] = small;
    if (!firstSmall || small.length <= 1) return sorted;
    const total = small.reduce((s, m) => s + signedAmount(m), 0);
    const synthetic: DisplayMovement = {
      id: '__grouped_small__',
      date: firstSmall.date,
      amount: Math.abs(total),
      label: `${small.length} mouvements < 1 € (total ${formatSignedEUR(total, 2)})`,
      type: total >= 0 ? 'IN' : 'OUT',
      grouped: true,
    };
    return [...large, synthetic].sort((a, b) => b.date.localeCompare(a.date));
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    accounts.forEach(a => (a.tags || []).forEach(t => set.add(t)));
    return Array.from(set).sort();
  }, [accounts]);

  const effectiveTagFilter = activeTagFilter && allTags.includes(activeTagFilter) ? activeTagFilter : null;

  const filteredAccounts = useMemo(() => {
    if (!effectiveTagFilter) return accounts;
    return accounts.filter(a => (a.tags || []).includes(effectiveTagFilter));
  }, [accounts, effectiveTagFilter]);
  // Une seule écriture pour tout le tableau : des centimes partout, ou nulle part.
  const cents = columnDecimals(filteredAccounts.flatMap(a => [a.ownedAmount, a.parentalCapital]));
  const listTotal = accountTotals(filteredAccounts);
  const tagTotal = effectiveTagFilter ? totalsForTag(accounts, effectiveTagFilter) : null;

  const openForm = (acc?: SavingsAccount) => {
    setEditingAccount(acc);
    setShowForm(true);
  };
  // « Confirmer le solde » : le solde affiché est bien celui de la banque, aujourd'hui.
  const markChecked = (acc: SavingsAccount) =>
    handleSaveAccount(withBalanceCheck(acc, localTodayISO(), clockDate().toISOString()));

  if (accounts.length === 0 && !showForm)
    return (
      <div className="animate-fade-in">
        <PageHeader title="Mes comptes" />
        <Card>
          <EmptyState
            icon={Wallet}
            title="Ajoutez votre premier compte"
            action={
              <Button onClick={() => openForm(undefined)}>
                <PlusCircle className="w-4 h-4" aria-hidden="true" /> Ajouter un compte
              </Button>
            }
          >
            Livret, compte courant ou placement : son nom et son solde suffisent pour commencer.
          </EmptyState>
        </Card>
      </div>
    );

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Mes comptes"
        subtitle={
          <>
            {accounts.length} compte{accounts.length > 1 ? 's' : ''} ·{' '}
            <button
              type="button"
              onClick={() => setView('journal')}
              className="underline underline-offset-2 text-primary hover:no-underline"
            >
              voir les mouvements
            </button>
          </>
        }
        actions={
          !showForm ? (
            <>
              <Button onClick={() => openForm(undefined)}>
                <PlusCircle className="w-4 h-4" aria-hidden="true" /> Ajouter un compte
              </Button>
              {onAddMovement && accounts.length > 0 && <QuickAddPageButton onClick={onAddMovement} />}
            </>
          ) : undefined
        }
      />
      {showForm ? (
        <AccountForm
          onSave={handleSaveAccount}
          initialData={editingAccount}
          onCancel={() => {
            setShowForm(false);
            setEditingAccount(undefined);
          }}
          fiscalConfig={fiscalConfig}
          showParental={hasParental || !!editingAccount?.parentalCapital}
        />
      ) : (
        <>
          {allTags.length > 0 && (
            <div className="space-y-2">
              <div role="group" aria-label="Filtrer par étiquette" className="flex flex-wrap items-center gap-2">
                <Tag className="w-4 h-4 text-on-surface-variant" aria-hidden="true" />
                <Chip selected={!effectiveTagFilter} onClick={() => setActiveTagFilter(null)}>
                  Tous
                </Chip>
                {allTags.map(t => (
                  <Chip
                    key={t}
                    selected={effectiveTagFilter === t}
                    onClick={() => setActiveTagFilter(t === effectiveTagFilter ? null : t)}
                  >
                    {t}
                  </Chip>
                ))}
              </div>
              <p aria-live="polite" className="text-sm text-on-surface">
                {tagTotal && effectiveTagFilter && (
                  <>
                    Total « {effectiveTagFilter} » : <MoneyText value={tagTotal.owned} className="font-medium" /> de
                    votre part
                    {tagTotal.parental > 0.005 && (
                      <>
                        {' '}
                        (et <MoneyText value={tagTotal.parental} /> de vos parents)
                      </>
                    )}
                    , sur {tagTotal.count} compte{tagTotal.count > 1 ? 's' : ''}.
                  </>
                )}
              </p>
            </div>
          )}
          <Section>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm md:min-w-136">
                <caption className="sr-only">Vos comptes</caption>
                <thead className="border-b border-outline-variant">
                  <tr>
                    <th scope="col" className="py-3 text-xs font-medium text-on-surface-variant">
                      Compte
                    </th>
                    <th
                      scope="col"
                      className="pl-2 pr-1 md:px-6 py-3 text-xs font-medium text-on-surface-variant text-right"
                    >
                      Votre part
                    </th>
                    {/* Mode solo : plus de colonne des parents. */}
                    {hasParental && (
                      <th
                        scope="col"
                        className="hidden md:table-cell px-6 py-3 text-xs font-medium text-on-surface-variant text-right"
                      >
                        Parents
                      </th>
                    )}
                    <th scope="col" className="w-12 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {filteredAccounts.map(acc => {
                    const open = editingAccount?.id === acc.id && !showForm;
                    const fresh = balanceFreshness(acc);
                    const toCheck = fresh.limit !== null && offersBalanceCheck(acc.type, fresh);
                    return (
                      <React.Fragment key={acc.id}>
                        <tr className="hover:bg-on-surface/8 transition-colors">
                          <td className="py-2 align-middle">
                            <button
                              type="button"
                              onClick={() => setEditingAccount(open ? undefined : acc)}
                              aria-expanded={open}
                              className="min-h-12 w-full font-medium text-on-surface flex items-center gap-1 text-left hover:text-primary"
                            >
                              {acc.name}{' '}
                              <ChevronDown
                                className={`w-4 h-4 shrink-0 text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`}
                                aria-hidden="true"
                              />
                              <span className="sr-only">: voir les mouvements</span>
                            </button>
                            {/* Une seule ligne d'état ; banque, type, fiscalité et performance sont dans la fiche dépliée. */}
                            <div className="-mt-2 pb-2 flex flex-wrap items-center gap-x-2 text-xs text-on-surface-variant">
                              {fresh.limit !== null ? (
                                <span className={fresh.stale ? 'font-medium text-attention' : undefined}>
                                  Solde {describeCheckAge(fresh.days)}
                                </span>
                              ) : (
                                <span>{ACCOUNT_TYPE_LABELS[acc.type]}</span>
                              )}
                              {/* La banque ne connaît pas les deux parts : on confirme SON total, écrit ici aussi sur téléphone. */}
                              {toCheck && acc.parentalCapital > 0 && (
                                <span>{formatEUR(bankTotal(acc))} à la banque</span>
                              )}
                              {toCheck && (
                                <Button
                                  type="button"
                                  variant="text"
                                  size="sm"
                                  onClick={() => markChecked(acc)}
                                  className="-ml-3 -mb-2"
                                >
                                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />{' '}
                                  {acc.parentalCapital > 0
                                    ? `Confirmer ${formatEUR(bankTotal(acc))}`
                                    : 'Confirmer le solde'}{' '}
                                  <span className="sr-only">{elideDe(acc.name)} : il est à jour aujourd'hui</span>
                                </Button>
                              )}
                            </div>
                          </td>
                          <td className="pl-2 pr-1 md:px-6 py-2 text-right align-middle">
                            <div className="text-base font-medium text-on-surface whitespace-nowrap tabular-nums">
                              {formatEUR(acc.ownedAmount, cents)}
                            </div>
                            <AccountTotal account={acc} decimals={cents} className="max-sm:hidden" />
                          </td>
                          {hasParental && (
                            <td className="hidden md:table-cell px-6 py-2 text-right align-middle font-medium text-parents tabular-nums">
                              {formatEUR(acc.parentalCapital, cents)}
                            </td>
                          )}
                          <td className="w-12 py-2 align-middle">
                            <OverflowMenu
                              label={`Actions pour ${acc.name}`}
                              actions={[
                                { label: 'Modifier', icon: Pencil, onClick: () => openForm(acc) },
                                ...(onReadStatement
                                  ? [
                                      {
                                        label: 'Lire un relevé',
                                        icon: FileText,
                                        onClick: () => onReadStatement(acc.id),
                                      },
                                    ]
                                  : []),
                                {
                                  label: 'Supprimer',
                                  icon: Trash2,
                                  tone: 'danger' as const,
                                  onClick: () => handleDeleteAccount(acc),
                                },
                              ]}
                            />
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-surface-container animate-in slide-in-from-top-2">
                            <td colSpan={hasParental ? 4 : 3} className="p-4">
                              <div className="space-y-2">
                                <AccountDetails account={acc} fiscalConfig={fiscalConfig} />
                                <ReconcileLine account={acc} onExplain={onExplain} />
                                {onReadStatement && (
                                  <Button
                                    variant="tonal"
                                    onClick={() => onReadStatement(acc.id)}
                                    aria-label={`Lire un relevé ${elideDe(acc.name)}`}
                                  >
                                    <FileText className="w-4 h-4" aria-hidden="true" /> Lire un relevé
                                  </Button>
                                )}
                                {acc.movements.filter(m => Math.abs(m.amount) < 1).length > 1 && (
                                  <label className="flex items-center gap-3 min-h-12 text-sm text-on-surface cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={groupSmallMovements}
                                      onChange={e => setGroupSmallMovements(e.target.checked)}
                                      className="w-5 h-5 accent-primary"
                                    />
                                    Regrouper les mouvements de moins de 1 €
                                  </label>
                                )}
                                <AccountMovementList
                                  key={acc.id}
                                  movements={buildDisplayMovements(acc.movements)}
                                  onEdit={id => onEditMovement(acc.id, id)}
                                  onDelete={id => handleDeleteMovement(acc.id, id)}
                                />
                                {acc.movements.length === 0 && (
                                  <p className="text-center text-on-surface-variant italic py-4">
                                    Aucun mouvement enregistré.
                                  </p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                {filteredAccounts.length > 1 && (
                  <tfoot className="border-t border-outline-variant">
                    <tr>
                      <th scope="row" className="py-3 text-left text-sm font-medium text-on-surface">
                        Total
                      </th>
                      <td className="pl-2 pr-1 md:px-6 py-3 text-right text-base font-medium text-on-surface tabular-nums">
                        <span className="whitespace-nowrap">{formatEUR(listTotal.owned, cents)}</span>
                        <AccountTotal
                          account={{ ownedAmount: listTotal.owned, parentalCapital: listTotal.parental }}
                          decimals={cents}
                          className="font-normal"
                        />
                      </td>
                      {hasParental && (
                        <td className="hidden md:table-cell px-6 py-3 text-right font-medium text-parents tabular-nums">
                          {formatEUR(listTotal.parental, cents)}
                        </td>
                      )}
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Section>
        </>
      )}
      {/* Après les comptes : un réglage de deux fois par an ne passe pas devant eux. */}
      {!showForm && accounts.some(a => [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP].includes(a.type)) && (
        <details className="rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low group">
          <summary className="list-none cursor-pointer px-5 min-h-12 flex items-center justify-between text-sm font-medium text-on-surface">
            Mettre à jour les taux des livrets
            <ChevronDown
              className="w-4 h-4 text-on-surface-variant transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="px-5 pb-5">
            <RegulatedRatesEditor accounts={accounts} onApplyRates={onApplyRates} />
          </div>
        </details>
      )}
    </div>
  );
};
