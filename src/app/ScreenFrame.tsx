import { type Place, type ScreenTab, tabsOf, SCREEN_LABELS } from '../navigation';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ViewLoader } from './screens';
import { skeletonOf } from './skeletons';
import { useSwipeTabs } from './useSwipeTabs';
import { PageHeader, Tabs, InTabPanelContext } from '../components/ui';
import { Suspense, type ReactNode } from 'react';

/**
 * Cadre d'un écran à onglets : titre de l'écran (h2, cible du focus à chaque changement
 * d'écran), onglets (tablist, flèches au clavier) et le contenu de l'onglet. Une erreur ou un
 * chargement dans l'onglet laisse les onglets en place. Écran sans onglets : le contenu seul.
 */
export const ScreenFrame = ({
  place,
  hiddenTabs,
  onSelectTab,
  children,
}: {
  place: Place;
  hiddenTabs: readonly ScreenTab[];
  onSelectTab: (t: ScreenTab) => void;
  children: ReactNode;
}) => {
  const content = (
    <ErrorBoundary resetKey={`${place.screen}/${place.tab ?? ''}`}>
      <Suspense fallback={<ViewLoader kind={skeletonOf(place)} />}>{children}</Suspense>
    </ErrorBoundary>
  );
  const tabs = tabsOf(place.screen).filter(t => !hiddenTabs.includes(t.key));
  const swipe = useSwipeTabs(
    tabs.map(t => t.key),
    place.tab,
    onSelectTab,
  );
  if (!place.tab || tabs.length === 0) return content;
  const label = SCREEN_LABELS[place.screen];
  return (
    <div className="animate-fade-in" {...swipe}>
      <PageHeader title={label} />
      <Tabs
        fill
        label={label}
        tabs={tabs.map(t => ({ value: t.key, label: t.label }))}
        value={place.tab}
        onChange={onSelectTab}
      >
        <InTabPanelContext.Provider value>{content}</InTabPanelContext.Provider>
      </Tabs>
    </div>
  );
};
