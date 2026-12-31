// Carte « Affichage » des Paramètres : thème automatique (comme l'appareil), clair ou sombre,
// couleur de l'app, contraste, animations, et mode discret (montants masqués). Réglages propres à cet appareil (pas dans le fichier Drive).
import React, { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { SegmentedButton } from '../ui';
import { useAppearance } from '../../hooks/useAppearance';
import { useTheme } from '../../hooks/useTheme';
import { useDiscreetMode } from '../../hooks/useDiscreetMode';
import { PREFERENCE_LABEL, type ThemePreference } from '../../lib/theme';
import { APP_COLORS, CONTRASTS, type AppColor, type Contrast } from '../../lib/appearance';
import { DISCREET_AMOUNT } from '../../lib/format';
import { haptic, hapticsOn, setHaptics } from '../../lib/haptics';
import { seasonTouchOn, setSeasonTouch } from '../../lib/season';
import { dailyBriefOn, setDailyBrief } from '../dashboard/DailyBrief';
import { Hint } from './SettingsCard';
import { SwitchRow } from './fields';

const OPTIONS: { value: ThemePreference; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'system', label: PREFERENCE_LABEL.system, icon: Monitor },
  { value: 'light', label: PREFERENCE_LABEL.light, icon: Sun },
  { value: 'dark', label: PREFERENCE_LABEL.dark, icon: Moon },
];

const COLORS = Object.entries(APP_COLORS) as [AppColor, (typeof APP_COLORS)[AppColor]][];
const CONTRAST_OPTIONS = (Object.keys(CONTRASTS) as Contrast[]).map(value => ({
  value,
  label: CONTRASTS[value].label,
}));

/** Résumé de la carte. */
export const displaySummary = (preference: ThemePreference, discreet = false) =>
  `${preference === 'system' ? 'Thème automatique, comme cet appareil' : `Thème ${PREFERENCE_LABEL[preference].toLowerCase()}`}${discreet ? ' · montants masqués' : ''}`;

// L'écran est reconstruit au passage en mode discret (App) : l'interrupteur reprend alors le focus.
let refocusDiscreetSwitch = false;

export const DisplaySection: React.FC = () => {
  const { preference, setPreference } = useTheme();
  const { discreet, setDiscreet } = useDiscreetMode();
  const { color, contrast, calm, update } = useAppearance();
  const [brief, setBrief] = useState(dailyBriefOn);
  const [vibrate, setVibrate] = useState(hapticsOn);
  const [season, setSeason] = useState(seasonTouchOn);
  const discreetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!refocusDiscreetSwitch) return;
    refocusDiscreetSwitch = false;
    discreetRef.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
  }, []);
  return (
    <div className="space-y-3">
      <SegmentedButton label="Thème" options={OPTIONS} value={preference} onChange={setPreference} />
      <Hint>
        « Automatique » suit le réglage clair ou sombre de votre appareil, y compris quand il change dans la journée. Le
        bouton soleil ou lune de l'en-tête choisit directement l'autre thème. Ce réglage reste sur cet appareil.
      </Hint>
      <fieldset className="pt-2">
        <legend className="text-sm font-medium text-on-surface">Couleur de l'app</legend>
        <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-2">
          {COLORS.map(([value, c]) => (
            <label
              key={value}
              className="min-h-20 flex flex-col items-center gap-1 rounded-xl p-2 text-center text-xs text-on-surface cursor-pointer hover:bg-on-surface/8 has-focus-visible:outline-3 has-focus-visible:outline-primary has-checked:bg-secondary-container has-checked:text-on-secondary-container"
            >
              <input
                type="radio"
                name="app-color"
                className="sr-only"
                checked={color === value}
                onChange={() => update({ color: value })}
              />
              <span
                className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                style={{ backgroundColor: c.seed }}
                aria-hidden="true"
              >
                {color === value && <Check className="w-5 h-5" />}
              </span>
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pt-2 space-y-2">
        <p className="text-sm font-medium text-on-surface" aria-hidden="true">
          Contraste
        </p>
        <SegmentedButton
          label="Contraste"
          options={CONTRAST_OPTIONS}
          value={contrast}
          onChange={next => update({ contrast: next })}
        />
        <Hint>
          « Renforcé » et « Maximal » foncent les textes et les bordures{'\u00a0'}: plus lisible en plein soleil.
        </Hint>
      </div>
      <SwitchRow
        label="Calmer les animations"
        hint="Les écrans et les fenêtres apparaissent sans glisser. Déjà fait si votre appareil le demande partout."
        checked={calm}
        onChange={next => update({ calm: next })}
      />
      <div ref={discreetRef} className="pt-2">
        <SwitchRow
          label="Mode discret"
          hint={
            <>
              Remplace tous les montants affichés par « {DISCREET_AMOUNT} » (transports, écran partagé, capture). Les
              champs de saisie restent lisibles. Aussi avec le bouton œil de l'en-tête ; réglage de cet appareil.
            </>
          }
          checked={discreet}
          onChange={next => {
            refocusDiscreetSwitch = true;
            setDiscreet(next);
          }}
        />
      </div>
      <SwitchRow
        label="L'essentiel à l'ouverture"
        hint="À la première ouverture du jour, une phrase en tête de l'Accueil : votre épargne, la semaine, et ce qu'il y a à faire."
        checked={brief}
        onChange={next => {
          setDailyBrief(next);
          setBrief(next);
        }}
      />
      <SwitchRow
        label="Touche de saison"
        hint="Un flocon près du logo en décembre, une fleur au printemps."
        checked={season}
        onChange={next => {
          setSeasonTouch(next);
          setSeason(next);
        }}
      />
      <SwitchRow
        label="Vibrations"
        hint="Sur téléphone : un petit retour quand c'est enregistré, un peu plus marqué pour un nouveau jalon."
        checked={vibrate}
        onChange={next => {
          setHaptics(next);
          setVibrate(next);
          haptic('saved');
        }}
      />
    </div>
  );
};
