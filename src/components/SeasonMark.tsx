// Petit flocon ou petite fleur posé au coin du logo ou de l'icône d'un écran vide (lib/season).
// Décor seulement : rien n'est annoncé, rien ne bouge.
import { clockDate } from '../lib/clock';
import React, { useSyncExternalStore } from 'react';
import { onSeasonTouchChange, seasonOf, seasonTouchOn } from '../lib/season';

const PETALS = [0, 72, 144, 216, 288];
const ARMS = [0, 60, 120];

export const SeasonMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => {
  const on = useSyncExternalStore(onSeasonTouchChange, seasonTouchOn);
  const season = on ? seasonOf(clockDate()) : null;
  if (!season) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      data-season={season}
      aria-hidden="true"
      className={`absolute -top-1 -right-1 ${className}`}
    >
      <circle cx="12" cy="12" r="12" className="fill-surface-container-lowest" />
      {season === 'snow' ? (
        <g className="stroke-primary" strokeWidth="1.8" strokeLinecap="round" fill="none">
          {ARMS.map(a => (
            <path
              key={a}
              transform={`rotate(${a} 12 12)`}
              d="M12 3.5V20.5M9.5 5.5 12 8l2.5-2.5M9.5 18.5 12 16l2.5 2.5"
            />
          ))}
        </g>
      ) : (
        <g>
          {PETALS.map(a => (
            <ellipse key={a} transform={`rotate(${a} 12 12)`} cx="12" cy="7" rx="3" ry="4" className="fill-secondary" />
          ))}
          <circle cx="12" cy="12" r="2.6" className="fill-or" />
        </g>
      )}
    </svg>
  );
};
