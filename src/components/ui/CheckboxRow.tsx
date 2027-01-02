// Case à cocher ou choix unique sur toute une ligne de 48 px : toucher le texte coche aussi, et deux
// lignes voisines ne se confondent pas sous le pouce (AUDIT-A11Y-01).
import React from 'react';

type Native = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'className' | 'children'>;

interface RowProps extends Native {
  checked: boolean;
  children: React.ReactNode;
  className?: string;
}

const Row: React.FC<RowProps & { type: 'checkbox' | 'radio'; onCheck: (on: boolean) => void }> = ({
  type,
  onCheck,
  children,
  className = '',
  ...input
}) => (
  <label
    className={`-mx-2 px-2 py-3.5 min-h-12 flex items-start gap-3 rounded-xl text-sm text-on-surface cursor-pointer hover:bg-on-surface/8 has-disabled:cursor-not-allowed ${className}`}
  >
    <input
      {...input}
      type={type}
      onChange={e => onCheck(e.target.checked)}
      className="w-5 h-5 shrink-0 accent-primary"
    />
    <span className="min-w-0 break-words">{children}</span>
  </label>
);

export const CheckboxRow: React.FC<RowProps & { onChange: (checked: boolean) => void }> = ({ onChange, ...rest }) => (
  <Row type="checkbox" onCheck={onChange} {...rest} />
);

/** Un choix parmi plusieurs : les lignes d'un même groupe partagent leur `name`. */
export const RadioRow: React.FC<RowProps & { name: string; onChoose: () => void }> = ({ onChoose, ...rest }) => (
  <Row type="radio" onCheck={onChoose} {...rest} />
);
