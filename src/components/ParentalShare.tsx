// ================================================
// FILE: src/components/ParentalShare.tsx
// Part parentale : la réponse d'abord (votre capital et celui de vos parents, compte par
// compte), puis la restitution et le plan solo, replié. Couleur des parents : rôle « parents » (or), réservé à leur argent dans toute l'app.
// ================================================
import React, { useMemo } from 'react';
import { SavingsAccount, ParentalRestitution, type FiscalConfig } from '../types';
import { RestitutionPanel } from './RestitutionPanel';
import { Users, User, Wallet } from 'lucide-react';
import { columnDecimals, formatEUR } from '../lib/format';
import { wholeShares } from '../lib/homeSeries';
import { typeBesideName } from '../lib/accountTypeNames';
import { AccountTotal } from './AccountTotal';
import { KeepParentalCard } from './KeptParentalMoney';
import type { LoanOutflows } from '../lib/loan';
import { Button, Card, EmptyState, MoneyText, PageHeader, StatTile, Section } from './ui';

interface ParentalShareProps {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  restitution?: ParentalRestitution;
  monthPlan?: number;
  /** Vos mensualités de prêt étudiant à venir (lib/loan, loanOutflows). */
  loanOut?: LoanOutflows;
  hasCustomSplit?: boolean;
  onPlanRestitution: (date: string | undefined) => void;
  onRestitute: (date: string) => boolean;
  onUndoRestitution: () => void;
  /** Vos parents vous laissent leur part (KeepParentalCard). */
  onKeepMoney?: () => void;
  /** Argent gardé et aucun prêt noté : ouvrir la fiche du prêt (Pilotage). */
  onOpenLoan?: () => void;
  soloPlanSlot?: React.ReactNode;
  /** État vide : ouvre Mes comptes, où l'on indique la part des parents compte par compte. */
  onOpenAccounts?: () => void;
}

/** Barre « votre part / vos parents » : la répartition est aussi écrite à côté (la couleur ne porte pas seule l'information). */
const SplitBar: React.FC<{ ownedPct: number; className?: string }> = ({ ownedPct, className = 'h-3' }) => (
  <div
    className={`w-full rounded-full overflow-hidden flex gap-0.5 bg-surface-container-highest ${className}`}
    aria-hidden="true"
  >
    {ownedPct > 0 && <div className="h-full bg-primary rounded-full" style={{ width: `${ownedPct}%` }} />}
    {ownedPct < 100 && <div className="h-full bg-parents rounded-full flex-1" />}
  </div>
);

export const ParentalShare: React.FC<ParentalShareProps> = ({
  accounts,
  fiscalConfig,
  restitution,
  monthPlan,
  loanOut,
  hasCustomSplit,
  onPlanRestitution,
  onRestitute,
  onUndoRestitution,
  onKeepMoney,
  onOpenLoan,
  soloPlanSlot,
  onOpenAccounts,
}) => {
  const { totalOwned, totalParental, rows } = useMemo(() => {
    const rows = accounts
      .filter(a => a.parentalCapital > 0 || a.ownedAmount > 0)
      .map(a => ({
        id: a.id,
        name: a.name,
        type: typeBesideName(a),
        owned: a.ownedAmount,
        parental: a.parentalCapital,
        total: a.totalAmount,
      }))
      .sort((x, y) => y.parental - x.parental);
    return {
      totalOwned: accounts.reduce((s, a) => s + a.ownedAmount, 0),
      totalParental: accounts.reduce((s, a) => s + a.parentalCapital, 0),
      rows,
    };
  }, [accounts]);

  const grand = totalOwned + totalParental;
  const [ownedShare = 0, parentalShare = 0] = wholeShares([totalOwned, totalParental]);
  const cents = columnDecimals(rows.flatMap(r => [r.owned, r.parental]));
  // Après restitution il n'y a plus de part parentale : on ne garde que le relevé.
  const noParental = totalParental <= 0;
  const holding = accounts.filter(a => a.parentalCapital > 0).length;
  const ownedPct = grand > 0 ? (totalOwned / grand) * 100 : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Part parentale"
        subtitle={
          noParental
            ? restitution?.done
              ? restitution.done.kept
                ? 'Vos parents vous ont laissé leur capital : tout ce qui est sur vos comptes est à vous.'
                : 'Leur capital est rendu : tout ce qui reste sur vos comptes est à vous.'
              : "L'argent que vous gardez pour eux, séparé du vôtre."
            : `${formatEUR(totalParental)} sont à vos parents, sur ${holding > 1 ? `${holding} comptes` : 'un seul compte'}.`
        }
      />

      {noParental && !restitution?.done && (
        <Card variant="filled" padding="none">
          <EmptyState
            icon={Users}
            title="Aucun capital de vos parents sur vos comptes"
            action={
              onOpenAccounts && (
                <Button variant="tonal" onClick={onOpenAccounts}>
                  <Wallet className="w-4 h-4" aria-hidden="true" /> Ouvrir Mes comptes
                </Button>
              )
            }
          >
            Si une partie d'un compte appartient à vos parents, indiquez-la dans Mes comptes, compte par compte : elle
            sera suivie ici et jamais comptée comme votre épargne.
          </EmptyState>
        </Card>
      )}

      {!noParental && (
        <>
          <Card>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <StatTile
                label={
                  <span className="inline-flex items-center gap-2">
                    <User className="w-4 h-4 text-primary" aria-hidden="true" /> Votre part
                  </span>
                }
                value={<MoneyText value={totalOwned} className="text-primary" />}
                hint={`${ownedShare} % du total géré`}
              />
              <StatTile
                label={
                  <span className="inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-parents" aria-hidden="true" /> Capital de vos parents
                  </span>
                }
                value={<MoneyText value={totalParental} className="text-parents" />}
                hint={`${parentalShare} % du total géré`}
              />
            </div>
            <SplitBar ownedPct={ownedPct} className="h-3 mt-5" />
            <p className="text-xs text-on-surface-variant mt-2">
              Total géré : <MoneyText value={grand} />
            </p>
          </Card>

          <Section title="Compte par compte">
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <caption className="sr-only">Votre part et celle de vos parents, compte par compte</caption>
                <thead>
                  <tr className="border-y border-outline-variant">
                    <th scope="col" className="pr-3 py-2 text-left text-xs font-medium text-on-surface-variant">
                      Compte
                    </th>
                    <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-on-surface-variant">
                      Votre part
                    </th>
                    <th
                      scope="col"
                      className="pl-3 sm:pr-3 py-2 text-right text-xs font-medium text-on-surface-variant"
                    >
                      Parents
                    </th>
                    <th
                      scope="col"
                      className="hidden md:table-cell pl-3 py-2 text-left text-xs font-medium text-on-surface-variant w-1/3"
                    >
                      Répartition
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {rows.map(r => {
                    const pct = r.total > 0 ? (r.owned / r.total) * 100 : 0;
                    return (
                      <tr key={r.id}>
                        <th scope="row" className="pr-3 py-3 text-left align-top font-normal">
                          <div className="font-medium text-on-surface">{r.name}</div>
                          {r.type && <div className="text-xs text-on-surface-variant">{r.type}</div>}
                        </th>
                        <td className="px-3 py-3 text-right align-top">
                          <MoneyText value={r.owned} decimals={cents} className="text-primary font-medium" />
                          <AccountTotal
                            account={{ ownedAmount: r.owned, parentalCapital: r.parental }}
                            decimals={cents}
                          />
                        </td>
                        <td className="pl-3 sm:pr-3 py-3 text-right align-top">
                          <MoneyText value={r.parental} decimals={cents} className="text-parents font-medium" />
                        </td>
                        <td className="hidden md:table-cell pl-3 py-3 align-middle">
                          <SplitBar ownedPct={pct} className="h-2.5" />
                          <span className="sr-only">{pct.toFixed(0)} % à vous</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
          {onKeepMoney && !restitution?.done && <KeepParentalCard accounts={accounts} onKeep={onKeepMoney} />}
        </>
      )}

      <RestitutionPanel
        accounts={accounts}
        fiscalConfig={fiscalConfig}
        restitution={restitution}
        monthPlan={monthPlan}
        loanOut={loanOut}
        hasCustomSplit={hasCustomSplit}
        onPlan={onPlanRestitution}
        onRestitute={onRestitute}
        onUndo={onUndoRestitution}
        onOpenLoan={onOpenLoan}
      />

      {soloPlanSlot}
    </div>
  );
};
