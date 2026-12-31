// Vos données n'ont pas pu être lues (premier chargement raté, aucune copie sur cet appareil) : on le dit,
// au lieu d'afficher des écrans à 0 €. La cause et le geste utile (« Réessayer », « Se reconnecter ») sont
// dans le bandeau juste au-dessus (SyncBanners).
import React from 'react';
import { CloudOff } from 'lucide-react';
import { EmptyState } from '../components/ui';

export const NoDataScreen: React.FC = () => (
  <>
    <h2 className="sr-only">Données indisponibles</h2>
    <EmptyState icon={CloudOff} title="Vos données ne sont pas affichées">
      Pécule n'a pas encore pu les lire sur votre Drive. Rien n'a été modifié ni effacé : elles s'afficheront dès que la
      lecture aura réussi.
    </EmptyState>
  </>
);
