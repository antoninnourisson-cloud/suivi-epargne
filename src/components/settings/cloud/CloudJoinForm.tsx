// Mode « rejoindre » : activer cet appareil avec un code déjà existant.
import React from 'react';
import { Button, WhyDisabled } from '../../ui';
import { CloudCodeForm, type CodeFormProps } from './CloudCodeForm';

export const CloudJoinForm: React.FC<CodeFormProps> = ({ onSubmit, ...form }) => (
  <CloudCodeForm
    {...form}
    supporting="Le code montré lors de l'activation sur un autre appareil."
    action={
      <WhyDisabled reason={!form.busy && !form.codeInput.trim() && 'Tapez votre code pour activer.'}>
        <Button
          onClick={onSubmit}
          disabled={form.busy || !form.codeInput.trim()}
          isLoading={form.busy}
          loadingLabel="Activation…"
        >
          Activer avec ce code
        </Button>
      </WhyDisabled>
    }
  />
);
