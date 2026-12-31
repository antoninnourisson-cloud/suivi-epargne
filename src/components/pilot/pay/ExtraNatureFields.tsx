// Argent reçu en plus : sa nature, puis pour un cadeau l'occasion (faut-il le déclarer ?).
import React from 'react';
import { ExternalLink, Info } from 'lucide-react';
import { EXTRA_NATURES, EXTRA_NATURE_EXAMPLE, EXTRA_NATURE_LABEL } from '../../../lib/extraNature';
import type { PayForm } from '../usePayReceivedForm';

/** Page officielle du don manuel (déclaration en ligne d'un don d'argent). */
const GIFT_DECLARATION_URL = 'https://www.impots.gouv.fr/particulier/don-manuel';

export const ExtraNatureField: React.FC<{ pay: PayForm['pay']; ids: string }> = ({ pay, ids }) => {
  const { natureChoice, setNatureChoice, nature } = pay;
  return (
    <fieldset className="rounded-2xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-medium text-on-surface">Quel argent avez-vous reçu ?</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
        {EXTRA_NATURES.map(n => (
          <label key={n} className="flex items-start gap-3 min-h-12 py-2 text-sm text-on-surface cursor-pointer">
            <input
              type="radio"
              name={`${ids}-nature`}
              value={n}
              checked={natureChoice === n}
              onChange={() => setNatureChoice(n)}
              className="mt-0.5 w-5 h-5 shrink-0 accent-primary"
            />
            <span>
              <span className="block font-medium">{EXTRA_NATURE_LABEL[n]}</span>
              <span className="block text-xs text-on-surface-variant">{EXTRA_NATURE_EXAMPLE[n]}</span>
            </span>
          </label>
        ))}
      </div>
      {nature && (
        <p role="status" className="mt-2 text-sm text-on-surface flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-on-surface-variant" aria-hidden="true" />
          {nature === 'refund'
            ? "Conseil : il reste sur le compte courant, c'est de l'argent plaisir. Vous pouvez quand même en placer une partie."
            : "Conseil : tout va à l'épargne, réparti comme d'habitude entre vos livrets. Corrigeable ligne par ligne."}
        </p>
      )}
    </fieldset>
  );
};

export const GiftOccasionField: React.FC<{ pay: PayForm['pay']; ids: string }> = ({ pay, ids }) => {
  const { occasion, setOccasion } = pay;
  return (
    <fieldset className="rounded-2xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-medium text-on-surface">
        Pour une occasion (anniversaire, fêtes, mariage) ?
      </legend>
      <div className="flex flex-wrap gap-x-6">
        {(
          [
            [true, 'Oui'],
            [false, 'Non'],
          ] as const
        ).map(([v, label]) => (
          <label key={label} className="flex items-center gap-3 min-h-12 text-sm text-on-surface cursor-pointer">
            <input
              type="radio"
              name={`${ids}-occasion`}
              checked={occasion === v}
              onChange={() => setOccasion(v)}
              className="w-5 h-5 accent-primary"
            />
            {label}
          </label>
        ))}
      </div>
      {occasion !== undefined && (
        <p role="status" className="mt-1 text-sm text-on-surface">
          {occasion ? (
            "C'est un présent d'usage : rien à déclarer s'il reste raisonnable par rapport aux moyens de la personne qui donne."
          ) : (
            <>
              Un don d'argent se déclare en ligne par la personne qui le reçoit, même sans impôt à payer.{' '}
              <a
                href={GIFT_DECLARATION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:no-underline"
              >
                Don manuel sur impots.gouv.fr <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sr-only"> (nouvel onglet)</span>
              </a>
            </>
          )}
        </p>
      )}
    </fieldset>
  );
};
