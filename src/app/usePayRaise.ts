// Hausse de salaire repérée sur les fiches de paie : proposée une seule fois par fiche sur
// l'Accueil (« Épargner la différence »), tous appareils confondus : la fiche traitée est notée dans
// le fichier (config.payRaiseSeen), en même temps que le montant qu'elle change.
import { useCallback, useMemo, useState } from 'react';
import { detectPayRaise } from '../lib/projection';
import { formatEUR } from '../lib/format';
import type { AppDoc } from '../types';
import type { PortfolioData } from '../hooks/usePortfolioData';
import type { AddToast } from './UiProviders';
import { hasMark, MARK } from '../lib/storageKeys';

export const usePayRaise = (
  doc: AppDoc,
  setters: Pick<PortfolioData, 'patchConfig' | 'setActivePayslipId'>,
  addToast: AddToast,
) => {
  const { paydayAmount, payRaiseSeen } = doc.config;
  const payRaise = useMemo(() => {
    const r = detectPayRaise(doc.payslips);
    // Le repère de l'appareil date d'avant celui du fichier : il vaut encore pour les fiches déjà traitées.
    if (!r || r.latest.id === payRaiseSeen || hasMark(MARK.payRaiseSeen(r.latest.id))) return null;
    return r;
  }, [doc.payslips, payRaiseSeen]);
  // Fiche dont la hausse vient d'être traitée ici : une autre fiche, ajoutée ensuite, est proposée à son tour.
  const [handled, setHandled] = useState<string | null>(null);
  const { patchConfig, setActivePayslipId } = setters;
  const { activePayslipId } = doc;

  const dismiss = useCallback(() => {
    if (!payRaise) return;
    patchConfig({ payRaiseSeen: payRaise.latest.id });
    setHandled(payRaise.latest.id);
  }, [payRaise, patchConfig]);
  const accept = useCallback(() => {
    if (!payRaise) return;
    const raised = paydayAmount === undefined ? undefined : Math.round(paydayAmount + Math.round(payRaise.delta));
    patchConfig({
      payRaiseSeen: payRaise.latest.id,
      ...(raised !== undefined ? { paydayAmount: raised } : {}),
    });
    if (activePayslipId !== payRaise.latest.id) setActivePayslipId(payRaise.latest.id);
    addToast({
      message:
        raised !== undefined
          ? `Épargne mensuelle portée à ${formatEUR(raised)}`
          : 'Pilotage basé sur votre nouvelle fiche de paie',
      kind: 'success',
    });
    setHandled(payRaise.latest.id);
  }, [payRaise, paydayAmount, activePayslipId, patchConfig, setActivePayslipId, addToast]);

  // Ce que la carte de l'Accueil affiche (null : rien à proposer).
  const shown = useMemo(
    () =>
      payRaise && handled !== payRaise.latest.id
        ? {
            delta: payRaise.delta,
            period: payRaise.latest.extracted.period || '',
            hasFixedAmount: paydayAmount !== undefined,
          }
        : null,
    [payRaise, handled, paydayAmount],
  );
  return { payRaise: shown, accept, dismiss };
};
