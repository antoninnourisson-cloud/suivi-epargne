// ================================================
// FILE: src/components/AppLockScreen.tsx
// Écran plein écran affiché tant que le verrou de cet appareil (biométrie et/ou PIN) n'a
// pas été validé (voir src/services/appLockService.ts pour la nature exacte, et les
// limites, de ce verrou ; src/hooks/useAppLock.ts pour « Code oublié »).
//
// Accessibilité : repère <main>, touche « effacer » nommée, nombre de chiffres saisis
// annoncé (région polie), refus et délai d'attente annoncés (role="alert", présent dès
// l'affichage), saisie au clavier physique, focus déplacé à chaque étape, touches jamais
// désactivées (aria-disabled) pour que le focus ne se perde pas après un refus.
// ================================================
import React from 'react';
import { Fingerprint, Loader2, AlertTriangle, LockKeyhole } from 'lucide-react';
import { Button } from './ui';
import { useLockScreen, type AppLockScreenProps } from './lock/useLockScreen';
import { PinPad } from './lock/PinPad';
import { ResetRequestCard } from './lock/ResetRequestCard';
import { StrengthenPin } from './lock/StrengthenPin';
import { ForgotRequest } from './lock/ForgotRequest';
import { ForgotConfirm } from './lock/ForgotConfirm';

export const AppLockScreen: React.FC<AppLockScreenProps> = props => {
  const {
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
  } = useLockScreen(props);
  const { onUnlock } = props;

  return (
    <main className="min-h-screen bg-sapin flex flex-col items-center justify-center p-4" aria-labelledby="lock-title">
      <div className="bg-surface-container-low text-on-surface p-6 sm:p-8 rounded-3xl shadow-xl max-w-md w-full text-center">
        <div className="w-16 h-16 bg-sapin rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
          <LockKeyhole className="w-8 h-8 text-white" aria-hidden="true" />
        </div>
        <h1
          id="lock-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-2xl font-bold text-on-surface mb-2 outline-none"
        >
          Pécule verrouillé
        </h1>
        <p className="text-on-surface-variant mb-4">Vérifiez votre identité pour accéder à vos données.</p>

        {/* Toujours présente dans la page : un lecteur d'écran annonce chaque nouveau message. */}
        <p role="alert" className="min-h-5 mb-4 text-sm font-medium text-error flex items-center justify-center gap-2">
          {alert && (
            <>
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {alert}
            </>
          )}
        </p>
        <p role="status" className="sr-only">
          {info}
        </p>

        {stage === 'strengthen' ? (
          <StrengthenPin
            titleRef={forgotTitleRef}
            newPin={newPin}
            onChange={setNewPin}
            saving={savingPin}
            onSubmit={submitStrongerPin}
            onLater={onUnlock}
          />
        ) : stage === 'unlock' ? (
          <>
            {resetRequest && (
              <ResetRequestCard
                resetRequest={resetRequest}
                titleRef={requestTitleRef}
                onRemove={openConfirm}
                onCancel={cancelRequest}
              />
            )}

            {biometricOn && (
              <Button
                variant="filled"
                size="lg"
                className="w-full"
                onClick={() => {
                  void attemptBiometric();
                }}
                aria-busy={checkingBiometric || undefined}
              >
                {checkingBiometric ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Vérification…
                  </>
                ) : (
                  <>
                    <Fingerprint className="w-4 h-4" aria-hidden="true" /> Déverrouiller
                  </>
                )}
              </Button>
            )}

            {biometricOn && pinOn && (
              <div className="flex items-center gap-3 my-6" aria-hidden="true">
                <div className="flex-1 h-px bg-outline-variant" />
                <span className="text-xs font-medium text-on-surface-variant">ou code PIN</span>
                <div className="flex-1 h-px bg-outline-variant" />
              </div>
            )}

            {pinOn && (
              <PinPad
                pin={pin}
                checkingPin={checkingPin}
                cooldown={cooldown}
                canValidate={canValidate}
                onDigit={pressDigit}
                onBackspace={pressBackspace}
                onValidate={pressValidate}
              />
            )}

            {!resetRequest && (
              <div className="mt-6">
                <button
                  ref={forgotButtonRef}
                  type="button"
                  onClick={openForgot}
                  className="text-sm font-medium text-on-surface-variant hover:text-on-surface underline underline-offset-2"
                >
                  Code oublié ou biométrie indisponible ?
                </button>
              </div>
            )}
          </>
        ) : stage === 'request' ? (
          <ForgotRequest titleRef={forgotTitleRef} onCancel={closeForgot} onRequest={submitRequest} />
        ) : (
          <ForgotConfirm
            titleRef={forgotTitleRef}
            hasUnsyncedChanges={hasUnsyncedChanges}
            discardUnsynced={discardUnsynced}
            onDiscardChange={setDiscardUnsynced}
            forgetting={forgetting}
            onCancel={closeForgot}
            onConfirm={confirmForgot}
          />
        )}
      </div>
    </main>
  );
};
