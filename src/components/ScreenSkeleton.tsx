// Attente d'un écran entier, à la forme de ce qui arrive (AUDIT-UX-31) : un chiffre et ses cartes, une liste,
// ou un formulaire. Les vraies cartes (Card) portent les lignes grises : mêmes coins, mêmes marges.
import React from 'react';
import { Card } from './ui';

export type SkeletonKind = 'figure' | 'list' | 'form';

const Line: React.FC<{ className: string }> = ({ className }) => (
  <div className={`rounded-full bg-surface-container-high ${className}`} />
);
const times = (n: number, item: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => item(i));

const SHAPES: Record<SkeletonKind, React.ReactNode> = {
  figure: (
    <>
      <Card>
        <Line className="h-4 w-32" />
        <Line className="mt-4 h-9 w-52 max-w-full" />
        <Line className="mt-4 h-4 w-40" />
      </Card>
      {times(2, i => (
        <Card key={i}>
          <Line className="h-4 w-36" />
          <Line className="mt-5 h-4 w-full" />
          <Line className="mt-4 h-4 w-3/4" />
        </Card>
      ))}
    </>
  ),
  list: (
    <>
      <Line className="h-4 w-56 max-w-full" />
      <ul className="divide-y divide-outline-variant">
        {times(7, i => (
          <li key={i} className="h-18 flex items-center justify-between gap-6">
            <div className="flex-1 space-y-2">
              <Line className="h-4 w-2/3" />
              <Line className="h-3 w-1/3" />
            </div>
            <Line className="h-4 w-20" />
          </li>
        ))}
      </ul>
    </>
  ),
  form: times(3, i => (
    <Card key={i}>
      <Line className="h-4 w-40" />
      <div className="mt-4 h-14 rounded-xs border border-outline-variant" />
      <Line className="mt-4 h-3 w-3/4" />
    </Card>
  )),
};

/** Dessin seul, muet : l'attente est annoncée par ce qui l'entoure. */
export const ScreenSkeleton: React.FC<{ kind: SkeletonKind }> = ({ kind }) => (
  <div className="space-y-4 motion-safe:animate-pulse" aria-hidden="true" data-skeleton={kind}>
    {SHAPES[kind]}
  </div>
);
