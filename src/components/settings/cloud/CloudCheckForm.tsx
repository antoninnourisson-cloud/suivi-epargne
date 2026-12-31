// Mode « retaper le code » : essai réel de la dernière copie, sans rien remplacer.
import React from 'react';
import { Button } from '../../ui';
import { CloudCodeForm, type CodeFormProps } from './CloudCodeForm';

export const CloudCheckForm: React.FC<CodeFormProps> = ({ onSubmit, ...form }) => (
  <CloudCodeForm
    {...form}
    supporting="Retapez-le depuis votre note : la dernière copie est ouverte sur cet appareil et comparée à vos données. Rien n'est remplacé, le code n'est pas envoyé."
    action={
      <Button
        onClick={onSubmit}
        disabled={form.busy || !form.codeInput.trim()}
        isLoading={form.busy}
        loadingLabel="Ouverture de la copie…"
      >
        Essayer avec ce code
      </Button>
    }
  />
);
