// Même chose que jsx-runtime.ts, pour le serveur de développement et les tests.
import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import { withGluedText } from './glue';

export type { JSX } from 'react/jsx-dev-runtime';
export { Fragment };
export const jsxDEV: typeof reactJsxDEV = (type, props, key, isStatic, source, self) =>
  reactJsxDEV(type, withGluedText(type, props), key, isStatic, source, self);
