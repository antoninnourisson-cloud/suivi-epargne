// Mots et mises en forme partagés par les cartes de « Rendement ».
import { CRYPTO_EXEMPT_DISPOSALS, type CryptoThreshold } from '../../lib/finance';
import { formatEUR, formatRate, legalEUR } from '../../lib/format';
import { round2 } from '../../lib/money';

export const fmt = (n: number) => formatEUR(n);
export const cryptoThresholdNote = (t?: CryptoThreshold) =>
  t === 'already-past'
    ? ` · vos ventes de l'année dépassent déjà ${legalEUR(CRYPTO_EXEMPT_DISPOSALS)}`
    : t === 'with-this-sale'
      ? ` · avec vos ventes de l'année, ce retrait dépasserait le seuil de ${legalEUR(CRYPTO_EXEMPT_DISPOSALS)}`
      : '';
export const signedPct = (pctValue: number) => `${round2(pctValue) > 0 ? '+' : ''}${formatRate(round2(pctValue))}`;
