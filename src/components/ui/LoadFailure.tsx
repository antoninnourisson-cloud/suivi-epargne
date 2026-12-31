// Lecture ratée dans un écran : ce qui n'a pas pu être lu, et « Réessayer ». Jamais « il n'y a rien ».
import React from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { Button } from '../Button';

export const LoadFailure: React.FC<{ children: React.ReactNode; onRetry: () => unknown; className?: string }> = ({
  children,
  onRetry,
  className = 'mt-3',
}) => (
  <div className={className}>
    <p role="status" className="flex items-start gap-2 text-sm text-on-surface">
      <CloudOff className="w-4 h-4 mt-0.5 shrink-0 text-on-surface-variant" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
    <Button
      variant="tonal"
      className="mt-2"
      onClick={() => {
        void onRetry();
      }}
    >
      <RefreshCw className="w-4 h-4" aria-hidden="true" /> Réessayer
    </Button>
  </div>
);
