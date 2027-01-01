// Appelé par le code compilé du JSX (`jsxImportSource`, vite.config.ts) : voir glue.ts.
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { withGluedText } from './glue';

export type { JSX } from 'react/jsx-runtime';
export { Fragment };
export const jsx: typeof reactJsx = (type, props, key) => reactJsx(type, withGluedText(type, props), key);
export const jsxs: typeof reactJsxs = (type, props, key) => reactJsxs(type, withGluedText(type, props), key);
