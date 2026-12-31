// Sous la courbe d'Évolution : ce que veut dire chaque numéro (textes et choix : lib/curveStory).
import React from 'react';
import type { CurveMark } from '../../lib/curveStory';
import { formatPeriod } from '../../lib/format';

export const CurveStory: React.FC<{ marks: CurveMark[] }> = ({ marks }) => (
  <section aria-label="Ce qui a marqué la courbe" className="mt-4 pt-4 border-t border-outline-variant">
    <h4 className="text-sm font-medium text-on-surface">Ce qui a marqué la courbe</h4>
    <ol className="mt-2 space-y-3">
      {marks.map(m => (
        <li key={m.month} className="flex items-start gap-3 text-sm">
          <span
            aria-hidden="true"
            className="w-6 h-6 shrink-0 rounded-full border-2 border-on-surface text-on-surface flex items-center justify-center text-xs font-medium tabular-nums"
          >
            {m.n}
          </span>
          <span className="min-w-0 pt-0.5">
            <span className="block text-xs text-on-surface-variant first-letter:uppercase">
              {formatPeriod(m.month)}
            </span>
            {m.texts.map(t => (
              <span key={t} className="block text-on-surface">
                {t}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  </section>
);
