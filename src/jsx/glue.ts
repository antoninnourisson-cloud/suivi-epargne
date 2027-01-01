// Ce que le JSX de l'app fait en plus de React : les textes écrits dans la page (balises et fragments) reçoivent
// leurs espaces insécables. Les composants reçoivent leurs textes tels quels ; ils passeront ici à leur tour.
import { Fragment } from 'react';
import { glueChildren } from '../lib/typography';

export const withGluedText = <P>(type: unknown, props: P): P => {
  if (typeof type !== 'string' && type !== Fragment) return props;
  if (typeof props !== 'object' || props === null || !('children' in props)) return props;
  const children = glueChildren(props.children);
  return children === props.children ? props : { ...props, children };
};
