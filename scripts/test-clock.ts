// Horloge décalée pour les tests : TEST_NOW=2027-01-04T09:00 npm test. Sans TEST_NOW, rien ne change.
// Elle avance normalement (seule la date de départ bouge) ; un test qui fige sa propre date
// (vi.setSystemTime) garde la sienne. Sert à trouver les défauts de date AVANT le jour dit :
// les tests qui supposaient l'année 2026 auraient bloqué les mises en ligne au 1er janvier 2027.
const target = process.env.TEST_NOW;
const scope = globalThis as typeof globalThis & { __testClock?: boolean };
let offset = 0;
if (target && !scope.__testClock) {
  const RealDate = Date;
  const start = new RealDate(target).getTime();
  if (Number.isNaN(start)) throw new Error(`TEST_NOW illisible : ${target}`);
  offset = start - RealDate.now();
  scope.Date = new Proxy(RealDate, {
    construct: (D, args: unknown[], self) => Reflect.construct(D, args.length > 0 ? args : [D.now() + offset], self),
    apply: D => new D(D.now() + offset).toString(),
    get: (D, key) => (key === 'now' ? () => D.now() + offset : Reflect.get(D, key)),
  });
  scope.__testClock = true;
}
/** Décalage en millisecondes (0 sans TEST_NOW), pour la page des tests de bout en bout. */
export const testClockOffset = offset;
