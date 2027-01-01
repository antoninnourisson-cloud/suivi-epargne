// Forme de l'attente de chaque écran (AUDIT-UX-31) : tout nouvel écran choisit la sienne ici.
import type { SkeletonKind } from '../components/ScreenSkeleton';
import type { Place, Screen, ScreenTab } from '../navigation';

const SKELETONS: Record<ScreenTab, SkeletonKind> & Partial<Record<Screen, SkeletonKind>> = {
  dashboard: 'figure',
  update: 'list',
  settings: 'form',
  balances: 'list',
  movements: 'list',
  parents: 'figure',
  month: 'figure',
  subscriptions: 'list',
  payslips: 'list',
  wishes: 'list',
  evolution: 'figure',
  yield: 'figure',
  simulator: 'form',
  calendar: 'list',
  agenda: 'list',
  donations: 'list',
};
export const skeletonOf = (place: Place): SkeletonKind => SKELETONS[place.tab ?? place.screen] ?? 'figure';
