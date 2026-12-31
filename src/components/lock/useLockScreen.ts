// État de l'écran de verrouillage : saisie du code, essais, attente, empreinte et « Code oublié ».
import { useEffect, useRef, useState } from 'react';
import {
  isBiometricEnabled,
  isPinEnabled,
  verifyBiometric,
  verifyPin,
  getPinCooldownSeconds,
  enablePin,
  shouldSuggestStrongerPin,
  markStrongerPinSuggested,
  PIN_MIN_DIGITS,
  type LockResetRequest,
} from '../../services/appLockService';
import { ignore } from '../../lib/ignore';
import { forgetFailureMessage, PIN_MAX_LENGTH, PIN_MIN_LENGTH, waitMessage, wrongPinMessage } from './lockText';

interface ForgotOptions {
  /** Effacer aussi les modifications pas encore sur Drive (choix explicite). */
  discardUnsynced: boolean;
}

export interface AppLockScreenProps {
  onUnlock: () => void;
  /**
   * Retrait confirmé, délai de la demande écoulé : ferme la session de l'appareil et efface
   * ce qu'il garde, puis suspend le verrou jusqu'à une reconnexion Google (voir useAppLock).
   * Rejette si la session n'a pas pu être fermée : le verrou reste alors affiché.
   */
  onForgot: (opts: ForgotOptions) => Promise<void>;
  /** Des modifications ne sont pas encore sur Drive : on le dit et on laisse choisir. */
  hasUnsyncedChanges?: boolean;
  /** Demande de retrait en cours (« Code oublié »), ou `null`. */
  resetRequest?: LockResetRequest | null;
  /** « Code oublié » : enregistre la demande de retrait. Peut lever (stockage refusé). */
  onRequestReset?: () => void;
  /** Annule la demande de retrait en cours. */
  onCancelRequest?: () => void;
}

export const useLockScreen = ({
  onUnlock,
  onForgot,
  hasUnsyncedChanges = false,
  resetRequest = null,
  onRequestReset,
  onCancelRequest,
}: AppLockScreenProps) => {
  const biometricOn = isBiometricEnabled();
  const pinOn = isPinEnabled();
  // unlock : code ou biométrie ; request : explication, puis demande de retrait ;
  // confirm : retrait (délai écoulé), avec le choix pour les modifications pas sur Drive.
  const [stage, setStage] = useState<'unlock' | 'request' | 'confirm' | 'strengthen'>('unlock');
  // Nouveau code saisi à l'étape « Renforcez votre code ».
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const hasRequest = !!resetRequest;
  // Message d'erreur annoncé (role="alert") ; vidé avant chaque essai pour qu'un même
  // message soit annoncé de nouveau.
  const [alert, setAlert] = useState('');
  const [info, setInfo] = useState('');
  const [checkingBiometric, setCheckingBiometric] = useState(false);
  const [pin, setPin] = useState('');
  const pinRef = useRef('');
  pinRef.current = pin;
  const [checkingPin, setCheckingPin] = useState(false);
  const [cooldown, setCooldown] = useState(() => getPinCooldownSeconds());
  const [discardUnsynced, setDiscardUnsynced] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const forgotTitleRef = useRef<HTMLHeadingElement>(null);
  const forgotButtonRef = useRef<HTMLButtonElement>(null);
  const requestTitleRef = useRef<HTMLHeadingElement>(null);

  // Focus : le titre à l'affichage (un lecteur d'écran annonce « Pécule verrouillé »), puis
  // le titre de chaque étape, puis, au retour, l'encadré de la demande s'il y en a une, sinon
  // le lien « Code oublié ». État précédent noté : un effet rejoué (StrictMode) ne déplace
  // pas le focus une 2e fois.
  const prevFocusRef = useRef<{ stage: typeof stage; hasRequest: boolean } | null>(null);
  useEffect(() => {
    const prev = prevFocusRef.current;
    prevFocusRef.current = { stage, hasRequest };
    if (prev && prev.stage === stage && prev.hasRequest === hasRequest) return;
    if (prev === null) titleRef.current?.focus();
    else if (stage !== 'unlock') forgotTitleRef.current?.focus();
    else (requestTitleRef.current ?? forgotButtonRef.current)?.focus();
  }, [stage, hasRequest]);

  const attemptBiometric = async () => {
    if (checkingBiometric) return;
    setCheckingBiometric(true);
    setAlert('');
    const ok = await verifyBiometric().catch(ignore("empreinte refusée ou annulée : l'écran reste verrouillé", false));
    setCheckingBiometric(false);
    if (ok) {
      onUnlock();
      return;
    }
    setAlert(
      pinOn
        ? 'Vérification annulée ou refusée. Réessayez, ou saisissez votre code.'
        : 'Vérification annulée ou refusée. Réessayez.',
    );
  };

  // Tentative automatique à l'affichage si la biométrie est configurée : Face ID/Touch ID
  // se déclenchent immédiatement la plupart du temps, évitant un clic superflu. Le PIN
  // reste disponible en repli si elle échoue ou est annulée.
  // Valeurs du premier rendu figées dans une ref : la tentative n'a lieu qu'au montage, une
  // seule fois (la ref est vidée : un effet rejoué par StrictMode ne relance rien).
  const autoAttemptRef = useRef(biometricOn ? attemptBiometric : null);
  useEffect(() => {
    const attempt = autoAttemptRef.current;
    autoAttemptRef.current = null;
    if (attempt) void attempt();
  }, []);

  const submitPin = async (value: string) => {
    if (checkingPin) return;
    const wait = getPinCooldownSeconds();
    setAlert('');
    if (wait > 0) {
      setCooldown(wait);
      setAlert(waitMessage(wait));
      return;
    }
    setCheckingPin(true);
    setInfo('');
    const ok = await verifyPin(value).catch(
      ignore('vérification impossible : le code compte comme faux, jamais comme bon', false),
    );
    setCheckingPin(false);
    if (ok) {
      // Ancien code court : on propose, une fois par jour au plus, d'en choisir un plus long
      // avant d'ouvrir l'app (le verrou reste affiché pendant ce temps).
      if (shouldSuggestStrongerPin()) {
        markStrongerPinSuggested();
        setPin('');
        setNewPin('');
        setAlert('');
        setInfo('');
        setStage('strengthen');
        return;
      }
      onUnlock();
      return;
    }
    const next = getPinCooldownSeconds();
    setCooldown(next);
    setPin('');
    setAlert(wrongPinMessage(next));
  };

  // Décompte visible du délai anti-essais (voir appLockService.getPinCooldownSeconds). La
  // fin du délai est annoncée une fois (région polie), pas chaque seconde.
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      const left = getPinCooldownSeconds();
      setCooldown(left);
      if (left === 0) setInfo('Vous pouvez réessayer.');
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const pressDigit = (d: string) => {
    if (checkingPin) return;
    setPin(p => (p.length >= PIN_MAX_LENGTH ? p : p + d));
  };
  const pressBackspace = () => {
    if (!checkingPin) setPin(p => p.slice(0, -1));
  };
  const canValidate = pin.length >= PIN_MIN_LENGTH && !checkingPin && cooldown <= 0;
  const pressValidate = () => {
    const value = pinRef.current;
    if (value.length >= PIN_MIN_LENGTH) void submitPin(value);
  };

  // Clavier physique : chiffres (rangée du haut ou pavé numérique), retour arrière, Entrée.
  // Entrée sur un bouton reste l'action de ce bouton ; les raccourcis (Ctrl, Cmd, Alt) ne
  // sont pas interceptés.
  useEffect(() => {
    if (!pinOn || stage !== 'unlock') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressBackspace();
      } else if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault();
        pressValidate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openForgot = () => {
    setAlert('');
    setInfo('');
    setStage('request');
  };
  const openConfirm = () => {
    setAlert('');
    setInfo('');
    setStage('confirm');
  };
  const closeForgot = () => {
    setAlert('');
    setStage('unlock');
  };

  const submitStrongerPin = async () => {
    if (savingPin) return;
    if (newPin.length < PIN_MIN_DIGITS || newPin.length > PIN_MAX_LENGTH) {
      setAlert(`Le code doit faire entre ${PIN_MIN_DIGITS} et ${PIN_MAX_LENGTH} chiffres.`);
      return;
    }
    setSavingPin(true);
    setAlert('');
    try {
      await enablePin(newPin);
      onUnlock();
    } catch {
      setAlert("Le code n'a pas pu être enregistré sur cet appareil. Réessayez, ou gardez votre code actuel.");
      setSavingPin(false);
    }
  };

  const submitRequest = () => {
    setAlert('');
    try {
      onRequestReset?.();
      setStage('unlock');
    } catch {
      setAlert("La demande n'a pas pu être enregistrée sur cet appareil. Réessayez, ou rechargez Pécule.");
    }
  };

  const cancelRequest = () => {
    setAlert('');
    onCancelRequest?.();
    setInfo('Demande de retrait annulée.');
  };

  const confirmForgot = async () => {
    if (forgetting) return;
    setForgetting(true);
    setAlert('');
    try {
      await onForgot({ discardUnsynced: hasUnsyncedChanges && discardUnsynced });
    } catch (e) {
      setAlert(forgetFailureMessage(e));
      setForgetting(false);
    }
  };

  return {
    biometricOn,
    pinOn,
    stage,
    newPin,
    setNewPin,
    savingPin,
    alert,
    info,
    checkingBiometric,
    pin,
    checkingPin,
    cooldown,
    discardUnsynced,
    setDiscardUnsynced,
    forgetting,
    hasUnsyncedChanges,
    resetRequest,
    titleRef,
    forgotTitleRef,
    forgotButtonRef,
    requestTitleRef,
    attemptBiometric,
    pressDigit,
    pressBackspace,
    canValidate,
    pressValidate,
    openForgot,
    openConfirm,
    closeForgot,
    submitStrongerPin,
    submitRequest,
    cancelRequest,
    confirmForgot,
  };
};
