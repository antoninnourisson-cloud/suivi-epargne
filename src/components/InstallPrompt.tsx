// ================================================
// FILE: src/components/InstallPrompt.tsx
// Encart « Installez l'app » sur téléphone, tant qu'elle s'ouvre dans le navigateur :
// les notifications (obligatoires sur iPhone) et l'ouverture en un geste en dépendent.
// Masquable 30 jours.
// ================================================
import { clockMs } from '../lib/clock';
import React, { useEffect, useState } from 'react';
import { lsSet } from '../lib/storage';
import { storageKey } from '../lib/storageKeys';
import { Smartphone, X } from 'lucide-react';
import { Button, IconButton, Notice } from './ui';
import {
  canPromptInstall,
  isStandalone,
  mobilePlatform,
  onInstallAvailabilityChange,
  promptInstall,
} from '../services/installPrompt';
import { ignore } from '../lib/ignore';

const DISMISS_KEY = storageKey('installPromptDismissedAt');
const DISMISS_DAYS = 30;

const recentlyDismissed = () => {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return clockMs() - at < DISMISS_DAYS * 86_400_000;
  } catch (e) {
    return ignore('stockage bloqué : la carte se montre', false)(e);
  }
};

export const InstallPrompt: React.FC = () => {
  const platform = mobilePlatform();
  const [hidden, setHidden] = useState(() => !platform || isStandalone() || recentlyDismissed());
  const [canInstall, setCanInstall] = useState(canPromptInstall());
  useEffect(() => onInstallAvailabilityChange(() => setCanInstall(canPromptInstall())), []);

  if (hidden) return null;
  const dismiss = () => {
    lsSet(DISMISS_KEY, String(clockMs()));
    setHidden(true);
  };

  return (
    <Notice
      tone="good"
      size="lg"
      icon={Smartphone}
      title="Installez l'app sur votre téléphone"
      action={<IconButton onClick={dismiss} label="Masquer pendant 30 jours" icon={X} className="-my-3 -mr-3" />}
    >
      <p>
        Pour recevoir les rappels (jour de paie, abonnements…) et l'ouvrir en un geste.{' '}
        {platform === 'ios' ? (
          <>
            Dans Safari : bouton <b>Partager</b>, puis <b>« Sur l'écran d'accueil »</b>. Les notifications ne marchent
            sur iPhone que dans l'app installée.
          </>
        ) : canInstall ? null : (
          <>
            Dans Chrome : menu <b>⋮</b>, puis <b>« Installer l'application »</b>.
          </>
        )}
      </p>
      {platform === 'android' && canInstall && (
        <Button
          onClick={async () => {
            if (await promptInstall()) setHidden(true);
          }}
          className="mt-3"
        >
          Installer
        </Button>
      )}
    </Notice>
  );
};
