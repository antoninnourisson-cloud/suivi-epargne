// Bandeau : ce qu'il faut savoir ici et maintenant, en une phrase, et le geste qui va avec. Une seule forme ;
// le sens vient du ton, redit par l'icône et par les mots (docs/ARCHITECTURE.md).
import React from 'react';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';

type Icon = React.ComponentType<{ className?: string }>;
type NoticeTone = 'info' | 'good' | 'attention' | 'error';

const TONES: Record<NoticeTone, { colors: string; icon: Icon }> = {
  info: { colors: 'bg-surface-container text-on-surface', icon: Info },
  good: { colors: 'bg-secondary-container text-on-secondary-container', icon: Info },
  attention: { colors: 'bg-attention-container text-on-attention-container', icon: AlertTriangle },
  error: { colors: 'bg-error-container text-on-error-container', icon: AlertCircle },
};

interface NoticeProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: NoticeTone;
  /** Remplace l'icône du ton ; `null` : aucune. */
  icon?: Icon | null;
  title?: React.ReactNode;
  /** À droite du texte, dessous quand la place manque. */
  action?: React.ReactNode;
  /** `lg` : posé à même la page, et non dans une carte ou une feuille. */
  size?: 'md' | 'lg';
}

/** Une erreur est annoncée d'office (`role="alert"`) ; ailleurs, `role="status"` si le bandeau arrive après coup. */
export const Notice: React.FC<NoticeProps> = ({
  tone = 'info',
  icon,
  title,
  action,
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const Mark = icon === undefined ? TONES[tone].icon : icon;
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      data-notice={tone}
      className={`flex flex-wrap items-center gap-x-4 gap-y-3 text-sm ${size === 'lg' ? 'rounded-2xl p-4' : 'rounded-xl p-3'} ${TONES[tone].colors} ${className}`}
      {...rest}
    >
      <div className="grow basis-48 min-w-0 flex items-start gap-2">
        {Mark && <Mark className="w-5 h-5 shrink-0" aria-hidden="true" />}
        <div className="grow min-w-0 break-words space-y-1">
          {title && <div className="font-medium">{title}</div>}
          {typeof children === 'string' ? <p>{children}</p> : children}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
};
