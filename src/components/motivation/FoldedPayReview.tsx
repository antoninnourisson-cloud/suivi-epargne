// Bilan du mois sur l'Accueil : une ligne (« Bilan de novembre : 620 € mis de côté »), qui s'ouvre
// sur la carte complète. Le bilan se lit d'ordinaire dans le rituel de paie.
import React from 'react';
import { ChevronDown, ClipboardCheck } from 'lucide-react';
import type { PayReview } from '../../lib/motivation';
import { elideDe, formatEUR, formatMonth } from '../../lib/format';
import { PayReviewCard } from './PayReviewCard';

interface FoldedPayReviewProps {
  review: PayReview;
  open: boolean;
  onOpen: () => void;
  lines?: React.ComponentProps<typeof PayReviewCard>['lines'];
  onValidate: () => void;
  onAction?: React.ComponentProps<typeof PayReviewCard>['onAction'];
}

export const FoldedPayReview: React.FC<FoldedPayReviewProps> = ({
  review,
  open,
  onOpen,
  onValidate,
  onAction,
  lines,
}) =>
  open ? (
    <PayReviewCard review={review} lines={lines} onAction={onAction} onValidate={onValidate} />
  ) : (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="w-full min-h-14 flex items-center gap-3 px-5 py-3 rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low text-left hover:bg-on-surface/8 transition-colors"
    >
      <ClipboardCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1 min-w-0 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-base font-medium text-on-surface">Bilan {elideDe(formatMonth(review.key))}</span>
        <span className="text-sm text-on-surface-variant">
          {formatEUR(review.saved, 0)} mis de côté{review.loan ? ` · ${formatEUR(review.loan, 0)} de prêt` : ''}
          {review.good ? ' · bon mois' : ''}
        </span>
      </span>
      <ChevronDown className="w-5 h-5 shrink-0 text-on-surface-variant" aria-hidden="true" />
    </button>
  );
