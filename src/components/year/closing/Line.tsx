// Ligne d'un compte dans une étape de la clôture.
import React from 'react';
import { StepStatus } from './StepStatus';

/** Ligne d'un compte : nom, état, puis ses champs. */
export const Line: React.FC<{ name: string; done: boolean; status?: string; children?: React.ReactNode }> = ({
  name,
  done,
  status,
  children,
}) => (
  <li className="py-3 first:pt-1" data-account={name}>
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <StepStatus done={done} small />
      <span className="font-medium text-on-surface">{name}</span>
      {status && <span className="basis-full pl-6 text-on-surface-variant">{status}</span>}
    </p>
    {children && <div className="mt-2 space-y-2">{children}</div>}
  </li>
);
