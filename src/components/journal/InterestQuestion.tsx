// « Ce sont des intérêts, ou de l'argent que vous avez versé ? » : demandé une fois, pour un versement dont
// seul le nom parle d'intérêts. La réponse reste avec le mouvement (lib/commands : setMovementNature).
import React from 'react';
import { Percent } from 'lucide-react';
import type { MovementNature } from '../../lib/commands';
import { Button, Notice } from '../ui';

interface InterestQuestionProps {
  /** Le mouvement en question, quand il n'est pas déjà sous les yeux. */
  title?: React.ReactNode;
  onAnswer: (nature: MovementNature) => void;
  size?: 'md' | 'lg';
  className?: string;
}

export const InterestQuestion: React.FC<InterestQuestionProps> = ({ title, onAnswer, size, className }) => (
  <Notice
    icon={Percent}
    size={size}
    title={title}
    className={className}
    action={
      <>
        <Button variant="tonal" onClick={() => onAnswer('interest')}>
          Des intérêts
        </Button>
        <Button variant="tonal" onClick={() => onAnswer('savings')}>
          De l'argent versé
        </Button>
      </>
    }
  >
    Ce sont des intérêts de la banque, ou de l'argent que vous avez versé ? Sans réponse, il compte dans votre épargne.
  </Notice>
);
