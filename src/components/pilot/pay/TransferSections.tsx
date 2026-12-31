// Étape 2 : les virements fixes et l'épargne projets.
import React from 'react';
import { MoneyText } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';
import { PayGroupHeading } from './PayGroupHeading';
import { PayLineItem } from './PayLineItem';

export const FixedSection: React.FC<{ plan: PayForm['plan']; ids: string }> = ({ plan, ids }) => {
  const { fixedLines, fixedSum, loanAmount } = plan;
  return (
    <section aria-labelledby={`${ids}-g-fixed`}>
      <PayGroupHeading ids={ids} part="fixed" label="Virements fixes" amount={fixedSum} />
      {fixedLines.length > 0 && (
        <ul className="divide-y divide-outline-variant">
          {fixedLines.map(l => (
            <PayLineItem key={l.key} line={l} plan={plan} ids={ids} />
          ))}
        </ul>
      )}
      {loanAmount > 0 && (
        <p className="mt-3 text-sm text-on-surface-variant">
          Dont <MoneyText value={loanAmount} /> de prêt étudiant : rien à virer, la banque les prélève sur le compte
          courant.
        </p>
      )}
    </section>
  );
};

export const ProjectsSection: React.FC<{ plan: PayForm['plan']; ids: string }> = ({ plan, ids }) => {
  const { projectLine, projectsSum, allocation } = plan;
  return (
    <section aria-labelledby={`${ids}-g-projects`}>
      <PayGroupHeading ids={ids} part="projects" label="Épargne projets" amount={projectsSum} />
      {projectLine ? (
        <ul className="divide-y divide-outline-variant">
          <PayLineItem key={projectLine.key} line={projectLine} plan={plan} ids={ids} />
        </ul>
      ) : (
        <p className="mt-3 text-sm text-on-surface-variant">
          Suspendue ce mois-ci : <MoneyText value={0} /> (prévu <MoneyText value={allocation.plannedProjects} />
          ).
        </p>
      )}
    </section>
  );
};
