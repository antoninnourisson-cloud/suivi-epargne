// « Rechercher » : écrans, réglages et gestes de l'app, avec les mots qu'on taperait pour les
// trouver (« verrou », « taux », « sombre »). Fonctions pures ; l'écran (search/SearchSheet)
// y ajoute les comptes et les mouvements.
import type { SettingsSection } from '../components/settings/sections';
import type { View } from '../navigation';
import { GLOSSARY, type WordId } from './glossary';
import { normalizeSearch } from './movementSearch';

export type SearchAction = 'quickadd' | 'transfer' | 'need' | 'advance' | 'pay' | 'ask';
export type SearchTarget =
  | { kind: 'view'; view: View }
  | { kind: 'section'; section: SettingsSection }
  | { kind: 'action'; action: SearchAction }
  | { kind: 'word'; word: WordId };
export interface SearchEntry {
  label: string;
  /** Où ça se trouve (« Pilotage », « Paramètres »). */
  where: string;
  words: string;
  target: SearchTarget;
  /** Seulement tant que les parents ont du capital. */
  parental?: boolean;
  /** Proposé avant de taper : ce qui se cherche le plus. */
  suggested?: boolean;
}
const suggest = (e: SearchEntry): SearchEntry => ({ ...e, suggested: true });
const view = (label: string, where: string, v: View, words: string, parental?: boolean): SearchEntry => ({
  label,
  where,
  words,
  target: { kind: 'view', view: v },
  ...(parental ? { parental } : {}),
});
const setting = (label: string, section: SettingsSection, words: string): SearchEntry => ({
  label,
  where: 'Paramètres',
  words,
  target: { kind: 'section', section },
});
const act = (label: string, action: SearchAction, words: string): SearchEntry => ({
  label,
  where: 'Ouvrir',
  words,
  target: { kind: 'action', action },
});

export const SEARCH_ENTRIES: readonly SearchEntry[] = [
  suggest(act("J'ai reçu ma paie", 'pay', 'paie salaire virement employeur repartir prime 13e mois')),
  act('Ajouter un mouvement', 'quickadd', 'depot retrait versement ajouter argent mouvement'),
  act('Faire un virement', 'transfer', 'virement transferer deplacer argent entre comptes'),
  act("J'ai besoin d'argent", 'need', 'retirer depense imprevu ou prendre argent besoin'),
  act("J'ai avancé de l'argent", 'advance', 'avance frais remboursement note de frais doit dette pret ami'),
  act('Demander à Pécule', 'ask', 'question ia gemini assistant chat aide'),
  view('Accueil', 'Écran', 'dashboard', 'patrimoine total a faire rappels'),
  suggest(
    view('Actualiser les soldes', 'Écran', 'update', 'solde mettre a jour releve banque capture inchange taux change'),
  ),
  view(
    'Mes comptes',
    'Comptes › Soldes',
    'accounts',
    'livret pea assurance vie ajouter un compte iban etiquette taux des livrets depot de garantie argent a recuperer',
  ),
  view(
    'Mouvements',
    'Comptes › Mouvements',
    'journal',
    'journal historique operations virements recurrents echeances tableur excel csv export sheets',
  ),
  view(
    'Part de vos parents',
    'Comptes › Parents',
    'parental',
    'parents capital restitution rembourser interets offerts',
    true,
  ),
  view(
    'Ce mois',
    'Pilotage',
    'pilot',
    'budget plaisir charges fixes loyer epargne du mois objectif reste a vivre avant la paie solde le plus bas plancher decouvert',
  ),
  suggest(
    view(
      'Abonnements',
      'Pilotage',
      'subscriptions',
      'abonnement netflix telephone internet assurance facture resilier preavis plusieurs fois credit frais de la banque prelevement',
    ),
  ),
  view(
    'Fiches de paie',
    'Pilotage',
    'payslips',
    'bulletin salaire brut net imposable pdf augmentation inflation pouvoir d achat',
  ),
  view('Envies', 'Pilotage', 'wishes', 'achat souhait liste cadeau prix categorie'),
  view(
    'Évolution',
    'Analyses',
    'history',
    'courbe graphique patrimoine historique bilan votre annee cloture mois par mois',
  ),
  view(
    'Rendement',
    'Analyses',
    'yield',
    'taux interets inflation performance livret a lep plafond projection retraite per',
  ),
  view('Agenda', 'Analyses', 'agenda', 'calendrier echeances dates prelevements a venir'),
  view(
    'Et si…',
    'Analyses',
    'simulator',
    'simulateur projection simulation avenir epargner plus bourse comparer emploi offre salaire job travail',
  ),
  view(
    'Dons et déclaration',
    'Impôts',
    'donations',
    'don association recu fiscal reduction impot declaration revenus cases impot a la source prelevement taux',
  ),
  view('Calendrier fiscal', 'Impôts', 'taxes', 'impot dates declaration avis solde prelevement'),
  suggest(
    setting('Affichage', 'display', 'theme sombre clair couleur montants masquer discret contraste animation police'),
  ),
  suggest(setting('Notifications', 'notifications', 'rappels alertes prevenir push heure silence')),
  suggest(setting("Verrou de l'appareil", 'lock', 'verrou code pin empreinte biometrie securite')),
  setting(
    'Sauvegardes et données',
    'data',
    'sauvegarde verifier mes donnees controle ecart solde historique exporter importer json drive restaurer version copie code de secours proche confiance deces urgence imprimer liste des comptes',
  ),
  setting('Compte et appareils', 'account', 'google deconnexion deconnecter appareils session serveur'),
  setting('Appareil', 'device', 'stockage hors ligne cache installer'),
  setting('Clés et services', 'keys', 'cle api gemini picker ia'),
  setting('Avantages salariaux', 'benefits', 'navigo transport ticket restaurant mutuelle teletravail'),
  setting('Fiscalité et barème', 'fiscal', 'bareme tranche impot parts abattement prelevements sociaux plafond'),
  setting("Avis d'imposition (LEP)", 'tax-notice', 'avis impot rfr revenu fiscal de reference lep'),
  setting('Veille fiscale', 'fiscal-watch', 'taux officiels nouveautes verifier plafonds'),
  setting('Motivation', 'motivation', 'bons mois jalons serie recompense'),
  setting('À propos', 'about', 'version nouveautes mises a jour quoi de neuf confidentialite'),
  ...GLOSSARY.map((w): SearchEntry => ({
    label: w.word,
    where: 'Mot expliqué',
    words: w.words,
    target: { kind: 'word', word: w.id },
  })),
];

/**
 * Entrées qui contiennent TOUS les mots tapés (chacun au début d'un mot). Celles dont le nom
 * répond passent avant celles trouvées par un mot associé.
 */
export const searchEntries = (query: string, withParents: boolean): SearchEntry[] => {
  const asked = normalizeSearch(query)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (asked.length === 0) return [];
  const starts = (text: string) => {
    const words = normalizeSearch(text).split(/[^a-z0-9]+/);
    return (q: string) => words.some(w => w.startsWith(q));
  };
  return SEARCH_ENTRIES.flatMap((entry, i) => {
    if (entry.parental && !withParents) return [];
    const inLabel = starts(entry.label),
      inAll = starts(`${entry.label} ${entry.where} ${entry.words}`);
    if (!asked.every(inAll)) return [];
    return [{ entry, rank: asked.filter(inLabel).length === asked.length ? 0 : asked.some(inLabel) ? 1 : 2, i }];
  })
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(r => r.entry);
};
