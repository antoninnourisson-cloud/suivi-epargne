// ================================================
// FILE: src/changelog.ts
// Historique des mises à jour, du plus récent au plus ancien. À CHAQUE mise à jour visible
// pour l'utilisateur, ajouter une entrée en tête : l'app affiche alors une fois « Quoi de
// neuf » (voir WhatsNew.tsx), et l'historique complet reste consultable dans Paramètres.
// `version` : AAAA.MM.JJ (suffixe -2, -3… pour plusieurs mises à jour le même jour).
// ================================================

export interface ChangelogEntry {
  version: string;
  date: string;   // 'YYYY-MM-DD'
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2026.12.25',
    date: '2026-12-25',
    title: "Clôture de l'année : seulement ce que vous confirmez",
    items: [
      "Rien ne s'enregistre sans vous : un montant proposé se tape, ou se coche (« C'est juste », « Inchangé »). Un champ vidé ne compte plus pour 0 €.",
      "Les intérêts ne sont plus comptés deux fois : ceux notés en janvier sont reconnus, « Ce sont ces intérêts » range un mouvement noté sous un autre nom, et « Lire un relevé » ne les ajoute pas une seconde fois.",
      "Un solde relu à la banque en janvier ne bouge plus quand vous saisissez celui du 31 décembre. Un virement de janvier est déjà noté ? La feuille annonce le solde d'aujourd'hui, à comparer avec votre banque.",
      "Livret bancaire, CEL et PEL : les intérêts proposés le sont après impôt et prélèvements sociaux, comme la banque les crédite. Lu sur un relevé, l'impôt retenu ne compte plus comme un retrait.",
      "Placements : les retraits de l'année sont affichés à part, sans être déduits des versements.",
      "Feuille fermée en cours de route : votre saisie est rendue. Un solde ramené à 0 € ou dix fois trop grand pose une question avant d'enregistrer.",
    ],
  },
  {
    version: '2026.12.24-13',
    date: '2026-12-24',
    title: "Défilement réparé, le mois en bref, une sauvegarde essayée pour de vrai",
    items: [
      "Le défilement au doigt remarche sur tous les écrans : « tirer pour synchroniser » le bloquait depuis la version 8 du jour.",
      "Bilan du mois : comparé à d'habitude, intérêts gagnés, plus gros retrait et prochaine date, en quelques lignes.",
      "Sauvegarde de secours : une fois par mois, Pécule vérifie que la copie du serveur est intacte, sans rien vous demander.",
      "Paramètres › Données : « Essayer la sauvegarde » ouvre la dernière copie avec votre code et la compare à vos données, sans rien remplacer.",
      "Notification de paie : un bouton « Me le rappeler demain », sans ouvrir l'app.",
    ],
  },
  {
    version: '2026.12.24-12',
    date: '2026-12-24',
    title: "Mois de répit, une pousse qui grandit, votre année à partager",
    items: [
      "Mois de répit : deux fois par an, mettez un mois entre parenthèses. La série continue, le joker reste intact et les rappels d'épargne se taisent.",
      "Une feuille par bon mois : la pousse de la carte « Bons mois » grandit avec vous.",
      "Votre année se lit en plein écran, page par page.",
      "Partager votre année : une image sans aucun montant, dont vous choisissez les lignes.",
      "Près du logo, un flocon en décembre et une fleur au printemps. Se coupe dans Paramètres › Affichage.",
    ],
  },
  {
    version: '2026.12.24-11',
    date: '2026-12-24',
    title: "La courbe raconte, les dates dans votre agenda",
    items: [
      "Analyses › Évolution : des numéros sur la courbe expliquent chaque saut (gros retrait, livret plein, prime, capital rendu à vos parents).",
      "« Il y a un an » : votre part d'alors et celle d'aujourd'hui, seulement quand elle a grandi.",
      "Analyses › Agenda : touchez une date pour l'ouvrir déjà remplie dans Google Agenda. Les montants restent dans Pécule.",
      "Vos jalons en euros ont une date estimée (« vers mars 2028 »).",
    ],
  },
  {
    version: '2026.12.24-10',
    date: '2026-12-24',
    title: "Comparer deux emplois, mots expliqués",
    items: [
      "Analyses › Et si… : comparez votre emploi à une offre. Salaire, tickets-restaurant, mutuelle, transport : Pécule dit ce qu'il reste chaque mois.",
      "Les mots compliqués sont soulignés en pointillé : touchez-les pour une explication avec vos chiffres. La loupe les trouve aussi (« décote », « quinzaine »).",
      "Jour de paie un week-end, à Noël ou un autre jour sans virement : Pécule attend la paie le jour ouvré d'avant. Celle du samedi 27 février 2027 est donc attendue le vendredi 26.",
      "Paramètres › Sauvegardes et données : une page pour un proche, avec vos banques et vos comptes, à imprimer ou à confier. Sans mot de passe ni numéro de compte.",
    ],
  },
  {
    version: '2026.12.24-9',
    date: '2026-12-24',
    title: "Impôt à la source et augmentation",
    items: [
      "Impôts › Dons et déclaration : l'impôt retenu sur vos fiches de paie, comparé à celui que vous devrez vraiment. Pécule dit ce qu'il manquera, ou ce qui vous sera rendu.",
      "L'Accueil vous prévient au printemps et à l'automne si l'écart dépasse 100 €.",
      "Pilotage › Fiches de paie : votre salaire face aux prix de l'INSEE, et ce qu'une augmentation vous laisserait vraiment.",
      "Une fois vos livrets bien remplis, un rappel unique : les avantages du PEA et de l'assurance vie dépendent de la date du premier versement.",
      "En octobre, un lien vers le simulateur officiel des aides.",
      "Glisser d'un onglet à l'autre marche aussi quand l'écran est encore en train de charger.",
    ],
  },
  {
    version: '2026.12.24-8',
    date: '2026-12-24',
    title: "Gestes, couleurs et contraste",
    items: [
      "Glissez vers la gauche ou la droite pour passer d'un onglet à l'autre. Les bords de l'écran restent au geste Retour du téléphone.",
      "Tirez l'Accueil vers le bas pour synchroniser avec Drive tout de suite.",
      "Paramètres › Affichage : six couleurs pour l'app, en clair et en sombre.",
      "Au même endroit : un contraste renforcé ou maximal, plus lisible en plein soleil, et un interrupteur pour calmer les animations.",
      "Le bouton pour valider reste visible en bas de chaque feuille, sans tout faire défiler.",
      "« Ajouter un mouvement » : Dépôt, Retrait, Virement et Envie ne bougent plus quand vous passez de l'un à l'autre.",
    ],
  },
  {
    version: '2026.12.24-7',
    date: '2026-12-24',
    title: "Tout trouver, plus vite",
    items: [
      "La loupe, en haut de l'écran : tapez « verrou », « facture », le nom d'un compte ou un montant, et le bon endroit s'ouvre.",
      "Comptes : une ligne courte par compte (nom, montant, état du solde). Touchez-le pour le reste ; modifier et supprimer sont dans « ⋮ ». La recherche de mouvements passe dans l'onglet Mouvements.",
      "Évolution : la courbe arrive tout de suite, et « Votre année » passe dessous (devant en janvier et février).",
      "Évolution, mois par mois : la colonne « Variation tout compris » est expliquée, et les centimes s'affichent comme ailleurs.",
      "Envies : une icône par catégorie, « Possible sans toucher à la précaution » sous chaque envie à votre portée, et un tri par ancienneté ou par prix.",
    ],
  },
  {
    version: '2026.12.24-6',
    date: '2026-12-24',
    title: "Relevés, captures et factures",
    items: [
      "« Lire un relevé » dit ce qu'il a remarqué : un abonnement que vous ne suivez pas, un prix qui a augmenté, les frais de la banque, votre paie. Un toucher suffit pour chaque ligne, et « Annuler » revient en arrière.",
      "Paie vue dans un relevé : « J'ai reçu ma paie » s'ouvre avec le montant et la date. Un montant inhabituel est signalé.",
      "Pilotage › Abonnements : le total des frais pris par votre banque cette année, d'après les relevés lus.",
      "Partagez vers Pécule une capture de l'app de votre banque : Actualiser se remplit, vous relisez et validez. Coupez d'abord votre nom et votre IBAN, ils ne quittent pas le téléphone.",
      "Une facture d'internet ou d'assurance remplit un abonnement, prêt à valider.",
      "Comptes › Mouvements : « Vers un tableur » crée un fichier pour Excel ou Google Sheets.",
    ],
  },
  {
    version: '2026.12.24-5',
    date: '2026-12-24',
    title: "Avant la paie, argent avancé, argent à récupérer",
    items: [
      "Pilotage › Ce mois : « Avant la paie » annonce le solde le plus bas de votre compte courant d'ici la prochaine paie. Choisissez votre plancher : Pécule vous prévient avant de passer dessous.",
      "Bouton « Mouvement » : « J'ai avancé de l'argent » note des frais pour le travail, ou ce que quelqu'un vous doit.",
      "Paie plus grosse à cause de frais remboursés ? Cochez-les dans « J'ai reçu ma paie » : ils ne comptent pas comme du salaire. S'ils ne reviennent pas, Pécule vous le rappelle.",
      "Comptes : qui vous doit quoi, avec un message prêt à envoyer. Les prénoms ne partent jamais chez Gemini.",
      "Nouveau type de compte « Argent à récupérer » pour un dépôt de garantie : dans votre patrimoine, jamais dans l'argent disponible, avec un rappel.",
    ],
  },
  {
    version: '2026.12.24-4',
    date: '2026-12-24',
    title: "Abonnements partagés et paiements en plusieurs fois",
    items: [
      "Abonnement partagé : notez le prélèvement entier et votre part. Le budget compte votre part, l'agenda et le rappel annoncent le vrai montant.",
      "Paiement en plusieurs fois : « 4 fois, encore 2 », avec la date de fin. La charge sort du budget toute seule après la dernière.",
      "Envies : le prix est aussi dit en temps de travail. Une semaine après l'avoir notée, Pécule demande une seule fois « Encore envie ? ».",
      "Nouvelle notification, dix jours avant la paie, seulement si l'épargne du mois est en retard. Elle se coupe dans Paramètres › Notifications.",
    ],
  },
  {
    version: '2026.12.24-3',
    date: '2026-12-24',
    title: "Un Accueil plus court, qui suit le mois",
    items: [
      "Accueil : l'ordre suit le moment. Jour de paie, la paie passe en tête ; une échéance à dix jours ou moins, c'est « À faire ». Le bilan du mois tient sur une ligne, les prélèvements rejoignent l'agenda, l'épargne de précaution est dans « Plus de détails ».",
      "« À faire » est rangé par date : d'ici la fin du mois, le mois prochain, quand vous voulez. « Plus tard » vous laisse choisir : demain, la semaine prochaine ou le mois prochain.",
      "L'essentiel à la première ouverture du jour : votre épargne, la semaine, et ce qu'il y a à faire, en une phrase. Elle se coupe dans Paramètres › Affichage.",
      "Actualiser : « Tout est inchangé » confirme vos livrets d'un seul toucher, et les soldes les plus anciens passent en premier. Un zéro de trop ? Pécule demande avant d'enregistrer.",
      "« J'ai besoin d'argent » : montants rapides, et ce qu'il vous restera après le retrait.",
      "Paie répartie : un dernier écran résume ce que vous venez de faire. Le grand chiffre monte jusqu'à son nouveau total, et des vibrations discrètes s'activent dans Paramètres › Affichage. Sur téléphone, le dernier bouton d'une fenêtre ne touche plus le bord de l'écran.",
    ],
  },
  {
    version: '2026.12.24-2',
    date: '2026-12-24',
    title: 'Petites corrections avant janvier',
    items: [
      "Rendement : de janvier à mars, les intérêts de l'année passée restent affichés, compte par compte. Ils servent à la clôture.",
      "Clé Gemini bloquée par Google : Pécule le dit clairement et donne le lien pour en créer une nouvelle. La limite de temps couvre maintenant toute la lecture d'un document.",
      "« Valider », « Continuer », « Enregistrer mes saisies » et « Analyser avec l'IA » passent en vert foncé : ils avaient l'air éteints. Hors de l'Accueil, « Mouvement » se réduit à son « + ».",
      "Après la restitution à vos parents, une page s'affiche une seule fois : cette épargne est entièrement la vôtre.",
      "Impôts : en mai et juin, le rappel de déclaration parle de la date limite, plus de l'ouverture en avril. Tant que le barème 2027 n'est pas dans Pécule, les estimations le disent.",
      "Après une panne du serveur, la relance de paie et le bilan du mois sont renvoyés. Et jusqu'au 28 décembre, l'Accueil annonce « Votre année 2026 ».",
    ],
  },
  {
    version: '2026.12.24',
    date: '2026-12-24',
    title: "Prêt pour le changement d'année",
    items: [
      "« J'ai reçu ma paie » commence par la date où elle est arrivée : le bilan du mois s'arrête à ce jour-là. Une paie notée en retard ne gonfle plus le mois qui se termine avec les virements du suivant.",
      "Remboursement, vente ou cadeau reçu avant la paie : « Ce n'est pas ma paie » passe directement à la suite, sans clore le mois en cours.",
      "Du 29 au 31 décembre, l'Accueil rappelle de noter vos soldes : la clôture de l'année part de là. L'Agenda l'annonce désormais au 1er janvier.",
      "Restitution : après la date prévue, les conseils ne parlent plus d'elle au futur tant qu'elle n'est pas enregistrée.",
      "Une paie passée depuis plus de cinq jours n'est plus « attendue » : « Paie du 27 novembre pas encore notée ». En janvier, la paie de décembre reste estimée avec les règles de 2026.",
      "Téléphone : changer d'écran ramène bien en haut de la page. On arrivait parfois au milieu, à la hauteur de l'écran précédent.",
    ],
  },
  {
    version: '2026.12.16',
    date: '2026-12-16',
    title: 'Mises à jour de fond',
    items: [
      "Lecteur d'écran et commande vocale : le bouton de synchronisation annonce ce qu'il affiche (« À jour »), suivi du détail.",
      "Coulisses : bibliothèques de l'app et du serveur mises à jour, dont deux correctifs de sécurité d'outils de développement.",
    ],
  },
  {
    version: '2026.11.26',
    date: '2026-11-26',
    title: 'Lecture des documents plus rapide',
    items: [
      "Fiches de paie, relevés et avis d'impôt : Gemini les lit en réfléchissant moins longtemps (réglage conseillé par Google pour relever des chiffres), donc plus vite.",
      "Si Gemini tarde, Pécule passe tout de suite à un autre modèle et s'arrête au bout de 2 minutes et demie au plus pour une fiche de paie, avec un message clair, au lieu d'attendre plusieurs minutes sans rien afficher.",
      "Bons mois : la veille de la paie, après un mois de 31 jours, le mois d'épargne en cours n'est plus compté comme terminé (ni « raté »), et votre série ne retombe plus à zéro pour la journée.",
    ],
  },
  {
    version: '2026.11.24',
    date: '2026-11-24',
    title: 'Paie en avance',
    items: [
      "Paie reçue quelques jours avant son jour habituel : « J'ai reçu ma paie » commence par le bilan du mois qu'elle termine, au lieu de le laisser revenir ensuite en carte sur l'Accueil.",
    ],
  },
  {
    version: '2026.11.08-2',
    date: '2026-11-08',
    title: 'Vérifications de fond',
    items: [
      "Texte agrandi à 200 % dans Android : la barre du bas, l'en-tête et les choix du mouvement rapide restent dans l'écran.",
      "Code PIN encore plus long à deviner hors de l'app (600 000 tours de calcul) : votre code est ré-enregistré tout seul au prochain déverrouillage.",
      "Importer une sauvegarde : un fichier de plus de 10 Mo est refusé tout de suite, avec un message clair.",
      "Nouvelle page « Mentions légales » (connexion, Paramètres › À propos, présentation) et page d'erreur en français pour une adresse qui n'existe pas.",
      "Coulisses : les données fictives de la démo ne sont plus livrées avec l'app, le serveur impose aussi HTTPS, et la veille fiscale a un plafond par jour.",
    ],
  },
  {
    version: '2026.11.08',
    date: '2026-11-08',
    title: 'Ménage et documentation',
    items: [
      "Fichier partagé vers Pécule et jamais ouvert : le message dit bien qu'il est effacé au bout de 10 minutes.",
      "Coulisses : ménage du code (exports et champs inutilisés retirés), aide, wiki et page de confidentialité relus et mis à jour, alertes de sécurité de GitHub corrigées, outils du serveur à jour.",
    ],
  },
  {
    version: '2026.11.07-3',
    date: '2026-11-07',
    title: 'Taux d’août et finitions',
    items: [
      "Livret A et LDDS : la comparaison des placements au Livret A tient compte du passage à 1,7 % au 1er août 2026 ; la démo aussi. Vérifiez que vos livrets portent bien 1,7 % depuis cette date.",
      "LEP : de janvier à juillet, l'estimation de vos revenus reste sur l'année écoulée tant que son avis d'impôt n'est pas arrivé, au lieu de passer trop tôt à l'année nouvelle.",
      "« Plus tard » sur « Avant le 31 décembre » la masque jusqu'au 15 décembre, puis un dernier rappel. Un nouveau message de confirmation remplace le précédent au lieu de s'empiler.",
      "Fenêtre de conflit : les boutons disent ce qu'ils font pendant l'attente (« Envoi… », « Chargement… »). En coulisses : un bug n'est plus jamais pris pour une coupure réseau à la connexion ni pour la sauvegarde de secours.",
    ],
  },
  {
    version: '2026.11.07-2',
    date: '2026-11-07',
    title: 'Fin d’année répétée et corrigée',
    items: [
      "Clôture de l'année : des intérêts crédités différents du calcul sont enregistrés tels quels, sans écart reproposé ; le solde de l'étape 1 suit la correction. L'objectif de l'année suivante est prérempli d'après votre plan, avec ce que vous avez mis de côté en repère.",
      "La feuille de clôture replie les étapes faites, reste ouverte après « Enregistrer mes saisies », compte ses 9 étapes en direct et n'ouvre plus le clavier d'office ; « Clôturer » est le seul bouton plein.",
      "Décembre : « Préparer la restitution du 1er janvier » et les intérêts de vos parents (à ce jour et au 31 décembre) passent en tête de l'À faire ; une restitution prévue et pas encore enregistrée est rappelée au passé.",
      "Tâches de l'Accueil : l'action principale est un bouton plein, « Plus tard » est plus discret ; le bouton « Mouvement » se réduit à son icône quand on fait défiler.",
    ],
  },
  {
    version: '2026.11.07',
    date: '2026-11-07',
    title: 'Avant le 31 décembre',
    items: [
      "Du 15 novembre au 31 décembre, une tâche de l'Accueil chiffre ce qu'un versement sur votre PER ou un don ferait économiser d'impôt cette année, et ce que vos dons de l'année vous rapportent déjà.",
      "Copie mensuelle sur Drive : si elle échoue, Pécule réessaie une fois par jour ; sans copie depuis 45 jours, les Paramètres le disent, avec « Réessayer maintenant ».",
      "Un bug n'est plus présenté comme une coupure réseau. Hors réseau, un écran pas encore gardé sur le téléphone dit qu'il a besoin du réseau la première fois, au lieu d'annoncer une nouvelle version.",
    ],
  },
  {
    version: '2026.11.06-2',
    date: '2026-11-06',
    title: 'Une envie à la volée',
    items: [
      "Appui long sur l'icône de Pécule, « Ajouter », puis « Envie » : il suffit d'un nom, le clavier s'ouvre tout de suite. Le prix, le lien et la catégorie sont facultatifs.",
      "Une envie sans prix affiche « Prix à compléter » et ne compte pas dans les totaux ; une tâche « Envies à compléter » apparaît sur l'Accueil tant qu'il en reste.",
    ],
  },
  {
    version: '2026.11.06',
    date: '2026-11-06',
    title: 'Vos envies d’achats',
    items: [
      "Nouvel onglet « Envies » dans le Pilotage : vos achats envisagés avec leur prix, la date du prix, un lien et une catégorie (Maison, Livres, Gros projets, Loisirs, Tech, à votre goût).",
      "Totaux par catégorie, comparés à ce que vous pouvez dépenser sans toucher à votre épargne de précaution. Un prix vieux de plus de 3 mois est signalé « à revérifier ».",
      "« Je l'achète » ouvre « J'ai besoin d'argent » avec le prix et le nom déjà remplis ; une fois le retrait fait ou prévu, l'envie passe dans « Achetées ». Vos envies ne sont jamais envoyées à Gemini.",
    ],
  },
  {
    version: '2026.11.05-3',
    date: '2026-11-05',
    title: 'Mises à jour plus légères',
    items: [
      "Mises à jour plus légères : React et les graphiques ont désormais leur propre fichier, gardé d'une version à l'autre. Une mise à jour fait retélécharger environ 0,8 Mo au lieu de 1,4 Mo.",
      "Coulisses : accessibilité vérifiée sur 14 écrans et les feuilles principales, notifications du téléphone testées, seuils de tests relevés ; serveur et service Drive rangés en plus petits fichiers, sans changement ; aide au dépannage et au changement des clés du serveur dans la documentation.",
    ],
  },
  {
    version: '2026.11.05-2',
    date: '2026-11-05',
    title: 'Retour qui ferme, rappels fiscaux au bon moment',
    items: [
      "Le geste Retour du téléphone ferme la fenêtre ou la feuille ouverte, puis revient à l'écran précédent, au lieu de quitter Pécule. Le bas des feuilles remonte au-dessus du clavier.",
      "Fichier Pécule introuvable sur Drive (mis à la corbeille, par exemple) : Pécule ne repart plus d'un fichier vide. Il propose de restaurer la copie du téléphone, une copie mensuelle, ou de chercher à nouveau.",
      "Rappels fiscaux : la déclaration est rappelée début mai et la semaine de la date limite (sauf si « C'est déclaré » a été touché), l'avis d'impôt en août et septembre, et le jour où une assurance vie atteint 8 ans ou un PEA 5 ans.",
      "Avec une clé Gemini : la lecture de l'avis d'impôt garde le reste à payer ou le remboursement, et la clôture de l'année sait lire le relevé annuel d'un placement.",
      "Mouvement rapide : vos trois derniers libellés du compte sont proposés en premier, avec leur montant. « Demander à Pécule » propose des questions de saison.",
      "Les messages d'erreur restent affichés plus longtemps, les boutons en attente disent ce qu'ils font (« Lecture… », « Vérification… »), et TalkBack lit « montant masqué » en mode discret. Un ancien code de 4 ou 5 chiffres propose de passer à 6.",
    ],
  },
  {
    version: '2026.11.05',
    date: '2026-11-05',
    title: 'Fenêtres plus sûres, veille relancée',
    items: [
      "Supprimer un compte : la confirmation dit ce qui sera effacé, par exemple « Livret A : 4 200 € et 37 mouvements seront effacés ».",
      "Fenêtres : quand une confirmation s'ouvre sur une feuille, Échap ne ferme plus que la confirmation. Avec TalkBack, la page derrière une fenêtre ouverte n'est plus lue. La ligne de version du menu est un peu plus grande.",
      "Fichier partagé vers Pécule et jamais ouvert : effacé de l'appareil au bout de 10 minutes au lieu d'une heure.",
      "Veille fiscale : si l'essai du lundi échoue, elle est relancée chaque jour jusqu'à ce qu'elle réussisse.",
      "Coulisses : le serveur est vérifié juste après chaque mise en ligne et remis à la version précédente s'il ne répond pas. Nouveaux tests sur les calculs d'argent, les vieilles sauvegardes et la copie faite quand l'app passe en arrière-plan.",
    ],
  },
  {
    version: '2026.11.04-12',
    date: '2026-11-04',
    title: 'Relevés mieux lus, sauvegarde surveillée',
    items: [
      "Relevé OFX : les montants avec un point (« -45.000 ») sont lus comme des euros et des centimes, et un fichier OFX est reconnu même sans extension. Dans un CSV, un montant ambigu comme « 12.500 » n'est plus deviné : l'étape « Colonnes du fichier » s'affiche.",
      "Sauvegarde de secours : si le dernier envoi date de plus de 30 jours, ou a échoué récemment, une tâche apparaît sur l'Accueil.",
      "Retrait prévu dont le compte a été supprimé : l'Accueil ne propose plus que « Supprimer ».",
      "Sans capital de vos parents, plus aucune phrase sur eux dans « J'ai besoin d'argent ». Les petits boutons font 48 px de haut sur téléphone.",
      "Rappels : une notification prévient quelques jours avant la fin de votre connexion (60 jours au plus), pour vous reconnecter à temps. Un simple incident passager chez Google n'envoie plus « Reconnectez-vous ».",
    ],
  },
  {
    version: '2026.11.04-11',
    date: '2026-11-04',
    title: 'Partager un relevé OFX ou CSV',
    items: [
      "« Partager vers Pécule » accepte aussi un relevé OFX ou CSV, depuis l'app Fichiers ou celle de votre banque : « Lire un relevé » s'ouvre directement, sans clé Gemini, et le fichier est lu sur votre téléphone. Après la mise à jour, Android peut mettre un moment à proposer Pécule pour ces fichiers.",
    ],
  },
  {
    version: '2026.11.04-10',
    date: '2026-11-04',
    title: 'Relevé en OFX ou CSV',
    items: [
      "« Lire un relevé » accepte maintenant un fichier OFX ou CSV de votre banque, en plus du PDF et de la capture d'écran. Le fichier est lu sur votre téléphone : rien n'est envoyé, et aucune clé Gemini n'est nécessaire.",
      "Pour un CSV dont les colonnes ne sont pas évidentes, une étape « Colonnes du fichier » vous laisse choisir la date, le libellé et le montant. Sans colonne de solde, seules les opérations sont proposées.",
    ],
  },
  {
    version: '2026.11.04-9',
    date: '2026-11-04',
    title: 'Déclaration : le compte-titres',
    items: [
      "Aide à la déclaration : avec un compte-titres, deux lignes rappellent le relevé fiscal de la banque (IFU). Dividendes (2DC), intérêts (2TR) et acompte (2CK) sont en principe pré-remplis, à comparer à l'IFU ; les plus-values (3VG) ou moins-values (3VH) ne le sont jamais et se reportent à la main.",
    ],
  },
  {
    version: '2026.11.04-8',
    date: '2026-11-04',
    title: 'Option pour le barème : calcul exact',
    items: [
      "Rendement › option pour le barème (case 2OP) : l'impôt se calcule maintenant au barème complet, décote comprise, et non plus avec une seule tranche. Avec la décote, un euro de plus dans la tranche à 11 % coûte en fait environ 16 %, plus que le taux forfaitaire de 12,8 % : l'option n'est alors plus conseillée.",
    ],
  },
  {
    version: '2026.11.04-7',
    date: '2026-11-04',
    title: 'Comparaison au Livret A sur de longues périodes',
    items: [
      "La comparaison d'un placement au Livret A (Analyses › Rendement) prend les taux officiels depuis 2014 (par exemple 0,5 % en 2021, 3 % en 2023, 1,7 % depuis août 2026) avant le plus ancien changement de taux noté sur votre Livret A. Ce que vous avez noté sur le compte reste prioritaire.",
    ],
  },
  {
    version: '2026.11.04-6',
    date: '2026-11-04',
    title: 'PER : plafond 2027',
    items: [
      "Sans avis d'impôt saisi, le plafond de déduction du PER est aussi estimé pour les versements de 2027 : 10 % de vos revenus d'activité de 2026, entre 4 806 € et 38 448 € (d'après le plafond de la Sécurité sociale 2026, 48 060 €).",
    ],
  },
  {
    version: '2026.11.04-5',
    date: '2026-11-04',
    title: "La clôture de l'année en une feuille",
    items: [
      "En janvier, « Ouvrir la clôture » (Accueil ou Historique) ouvre une seule feuille : soldes au 31 décembre, intérêts crédités, relevés de l'assurance vie et du PEA se saisissent sur place, et un seul « Enregistrer » fait tout, avec un seul « Annuler ».",
      "Pour chaque livret, « Calculé par Pécule » à côté de ce que la banque a crédité, et l'écart en euros, par exemple « 2,30 € de moins que prévu ».",
      "Une ligne « Objectif 2027 », préremplie avec ce que vous avez mis de côté dans l'année : elle s'affiche ensuite sur l'Accueil, dans la carte de l'objectif du mois.",
      "Avant la restitution : le capital de vos parents compte par compte, le total, et les intérêts de l'année qui vous restent. La restitution se fait toujours à la main.",
    ],
  },
  {
    version: '2026.11.04-4',
    date: '2026-11-04',
    title: 'Les taux ont changé',
    items: [
      "Quand la veille fiscale relève un nouveau taux officiel, une tâche de l'Accueil le montre, avec l'ancien et le nouveau taux et leur date d'effet (1er février ou 1er août). Vous pouvez corriger le taux ou la date avant d'appliquer : rien ne change sans un clic.",
      "« Appliquer » change le taux de tous les comptes concernés (le LDDS avec le Livret A), à la date d'effet, avec un seul « Annuler ». « Ignorer ces taux » écarte la proposition.",
      "Dans la même feuille, « Vos autres comptes » : le taux de vos livrets bancaires et de votre assurance vie se corrige si la banque ou l'assureur l'a changé. Aussi dans Actualiser, avec le lien « Un taux a changé ? ».",
    ],
  },
  {
    version: '2026.11.04-3',
    date: '2026-11-04',
    title: "J'ai besoin d'argent : où le prendre ?",
    items: [
      "Dans le bouton « Mouvement » (et dans Comptes › Mouvements), le lien « J'ai besoin d'argent : où le prendre ? » : indiquez le montant et le jour, Pécule propose où le prendre en coûtant le moins, vos livrets d'abord, le LEP en dernier, puis seulement l'assurance vie et le PEA. La part de vos parents n'est jamais touchée.",
      "Chaque ligne dit ce qu'elle coûte en euros : « Prendre 800 € sur le Livret A : environ 2 € d'intérêts perdus d'ici la fin de l'année », l'impôt pour un placement. Si votre épargne de précaution passe sous son objectif, Pécule le dit.",
      "Pour aujourd'hui, tout est viré sur le compte courant en une fois, avec un seul « Annuler ». Pour plus tard, Pécule choisit le meilleur jour (le 1er ou le 16 pour un livret) et vous le rappelle ce jour-là dans « À faire » sur l'Accueil.",
    ],
  },
  {
    version: '2026.11.04-2',
    date: '2026-11-04',
    title: 'Autre argent reçu : remboursement, vente ou cadeau',
    items: [
      "« Autre argent reçu » demande d'abord de quel argent il s'agit : remboursement, vente, cadeau ou autre.",
      "Un remboursement reste sur le compte courant : un ami qui vous rend 40 € avancés, c'est de l'argent plaisir, rien n'est placé (vous pouvez quand même en placer une partie). Une vente ou un cadeau part en épargne, comme avant.",
      "Pour un cadeau, Pécule demande s'il est fait pour une occasion (anniversaire, fêtes, mariage) : si oui, rien à déclarer s'il reste raisonnable ; sinon, le don se déclare en ligne, même sans impôt à payer, avec le lien vers impots.gouv.fr.",
      "« Voir le détail » de « Ma paie » et le Journal montrent la nature de chaque versement : « Cadeau reçu le 2 novembre : 150 € ».",
    ],
  },
  {
    version: '2026.11.04',
    date: '2026-11-04',
    title: 'Pilotage : « Ma paie » et ses réglages',
    items: [
      "Pilotage › Ce mois tient en deux cartes : « Ma paie », avec la barre en quatre parts, « À faire », « Modifier la paie » et « Autre argent reçu », puis « Réglages de la paie », où tous les réglages sont regroupés dans l'ordre de la barre.",
      "« Budget argent plaisir » devient « Solde de départ du mois » : c'est ce que le compte courant doit avoir au début du mois, paie répartie.",
      "La pastille de l'icône, la routine du mois et le rappel du jour de paie ne comptent plus l'argent plaisir comme un virement à faire : il reste simplement sur le compte courant.",
      "La « Durée de survie » est passée à l'Accueil, dans l'Épargne de précaution, avec le même chiffre qu'avant : votre épargne disponible, placements compris, sur vos seules charges fixes.",
    ],
  },
  {
    version: '2026.11.03',
    date: '2026-11-03',
    title: "Ma paie : je fais quoi de toute ma paie ?",
    items: [
      "« J'ai reçu ma paie » répartit maintenant toute la paie, dans l'ordre des virements : virements fixes, épargne, épargne projets, puis l'argent plaisir qui reste sur le compte courant. Une barre en quatre parts montre le découpage.",
      "Le rituel demande le solde de votre compte courant, paie comprise (prérempli si Pécule le connaît, ou « Je ne sais pas ») : ce qui restait du mois dernier est compté, et ce qui dépasse votre solde de départ du mois part en épargne.",
      "Si la paie ne suffit pas, le plaisir baisse d'abord, sans jamais descendre sous les deux tiers du solde de départ, puis l'épargne projets, puis l'épargne. Les virements fixes ne bougent jamais, et la prime reste placée.",
      "Les montants se corrigent ligne par ligne ; le plaisir s'ajuste tout seul. Après « Tout est fait comme conseillé », Pécule note le solde de votre compte courant.",
      "Dans le Pilotage, « D'où vient ce chiffre » devient « Comment c'est calculé ».",
    ],
  },
  {
    version: '2026.11.02',
    date: '2026-11-02',
    title: 'Des menus plus simples',
    items: [
      "Moins de menus : la barre du bas garde Accueil, Actualiser, Comptes et Pilotage, et « Plus » ne propose plus que quatre entrées (Demander à Pécule, Analyses, Impôts, Paramètres). Le menu de l'ordinateur tient en six écrans, sans défiler.",
      "Comptes, Pilotage, Analyses et Impôts s'ouvrent sur des onglets. Comptes : Soldes, Mouvements, Parents. Pilotage : Ce mois, Abonnements, Fiches de paie. Analyses : Évolution, Rendement, Agenda, Et si…. Impôts : Dons et déclaration, Calendrier fiscal. Chaque écran rouvre le dernier onglet regardé.",
      "Le virement entre deux comptes se fait maintenant dans le bouton « Mouvement » : choisissez Virement, à côté de Dépôt et Retrait. L'écran Virements n'existe plus ; « Faire un virement » reste dans Comptes › Mouvements.",
      "Où trouver quoi : le Journal et les Récurrents sont dans Comptes › Mouvements, la Part parentale dans Comptes › Parents, l'Historique dans Analyses › Évolution, l'Horloge fiscale dans Impôts › Calendrier fiscal.",
      "Les anciens liens, notifications et raccourcis fonctionnent toujours : ils ouvrent directement le bon onglet.",
    ],
  },
  {
    version: '2026.10.30-4',
    date: '2026-10-30',
    title: "« J'ai reçu ma paie »",
    items: [
      "Nouveau : dans le Pilotage, « J'ai reçu ma paie » ouvre un rituel en quelques étapes. Vous indiquez le montant reçu et sa date (et la part de prime) ; Pécule vous conseille la répartition pour ce montant exact, ligne par ligne. Vous corrigez ce qui a été réellement fait, puis tout s'enregistre d'un coup, avec un seul « Annuler ».",
      "La fiche de paie s'importe dans le rituel : le net payé préremplit le montant reçu, et la fiche rejoint l'écran Fiches de paie. Importée plus tard depuis cet écran, elle se rattache à la paie du mois et propose d'ajuster le montant.",
      "Nouveau : le mois d'épargne. Une paie reçue à partir du 15 compte pour le mois suivant (paie du 27 octobre : « Épargne de novembre »). Vous pouvez le changer paie par paie. La jauge de l'Accueil, les bons mois, « Votre année » et l'Agenda suivent ce mois.",
      "« Capacité d'épargne du mois » et « Somme en plus » quittent Mes paramètres : ils deviennent « À placer sur cette paie » et « Dont prime » dans le rituel. La routine de l'Accueil passe à trois étapes, et le point de paie s'affiche au début du rituel.",
      "La notification du jour de paie demande « Paie reçue ? » et ouvre le rituel ; trois jours après, une relance selon l'état de la paie. Le bilan du mois n'est plus envoyé s'il est déjà validé dans l'app.",
    ],
  },
  {
    version: '2026.10.30-3',
    date: '2026-10-30',
    title: 'Mode discret et routine du mois',
    items: [
      "Nouveau : le bouton œil, en haut de l'écran et dans le menu, masque tous les montants d'un geste (« •••• € »). Le réglage se retrouve dans Paramètres, Affichage ; il est propre à l'appareil et coupé par défaut.",
      "Nouveau : l'Accueil propose une « Routine du mois » en quatre étapes (fiche de paie, virements de la paie, soldes à jour, point de paie). Chaque étape se coche toute seule quand c'est fait, puis la carte se replie.",
      "Dans le Pilotage, « paie − dépenses = à placer » s'affiche avec la même précision partout. Le simulateur « Et si… » indique le résultat probable à votre rythme et où se situe votre plan.",
      "Une carte « Appareil » dans Paramètres montre si le stockage est protégé et garde les dernières erreurs, sans aucune donnée personnelle, avec « Copier » et « Effacer ». Si l'app plante, un écran propose de la recharger.",
      "Le menu de l'ordinateur reste en place quand on fait défiler la page, et les textes disent « Paie d'octobre » ou « l'Assurance vie » au lieu de « de octobre ».",
      "La date du jour se met à jour à minuit et au retour sur l'app : agenda, échéances et objectif du mois restent justes.",
    ],
  },
  {
    version: '2026.10.30-2',
    date: '2026-10-30',
    title: 'Verrou plus souple, soldes et fiches de paie',
    items: [
      "Verrou : vous choisissez maintenant après combien de temps il se remet (Immédiatement, 1, 5 ou 15 minutes ; 5 par défaut). Il se pose par-dessus ce que vous faisiez, sans effacer une saisie en cours, et ne se déclenche pas pendant un choix de fichier. À l'ouverture de l'app, il reste toujours verrouillé.",
      "« Se déconnecter » se trouve désormais dans Paramètres sur téléphone. L'état de synchronisation, qui indique « À jour », se touche pour voir la dernière écriture sur votre Drive et réessayer.",
      "Actualiser : chaque compte indique depuis quand son solde est vérifié, et « Inchangé » confirme un solde tel quel sans créer de mouvement. Le bouton « Solde vérifié » devient « Confirmer le solde ».",
      "Les mouvements d'un compte sont plus lisibles sur téléphone, et l'Historique y montre la variation de votre part.",
      "Fiches de paie : « Choisir sur l'appareil » importe un PDF ou une image sans passer par Drive. Un avertissement signale des montants qui ne se recoupent pas, et pour un mois déjà présent, vous choisissez de remplacer la fiche ou d'en ajouter une seconde.",
      "Quand un fichier est partagé vers Pécule, l'app affiche son nom, sa taille et son heure d'arrivée avant de le lire, avec la possibilité d'annuler.",
    ],
  },
  {
    version: '2026.10.30',
    date: '2026-10-30',
    title: 'Des calculs plus justes',
    items: [
      "Les intérêts ajoutés par la puce « Intérêts » de l'ajout rapide ne comptent plus comme de l'épargne. Ceux déjà saisis avant cette mise à jour se corrigent au Journal avec « Pas de l'épargne ».",
      "Prélèvements sociaux : 17,2 % seulement pour l'assurance vie, les CEL ouverts avant 2018 et les PEL d'avant 2018 pendant 12 ans ; 18,6 % pour les autres comptes, PEL et CEL récents compris.",
      "Votre rythme d'épargne et la projection à 6 et 12 mois reposent sur ce que vous avez versé moins retiré, sans les intérêts ni les variations de valeur.",
      "En janvier, les intérêts de l'année proposés dans Actualiser sont datés du 31 décembre.",
      "Un montant écrit « 12.500 » est refusé comme ambigu au lieu d'être lu 12,5 : écrivez 12 500 ou 12,5.",
      "Restitution aux parents : les intérêts offerts sont calculés avec les taux de chaque période de l'année et la date de chaque versement de vos parents, comme le reste de l'app, et non plus au seul taux du jour.",
    ],
  },
  {
    version: '2026.10.28-3',
    date: '2026-10-28',
    title: 'Demander à Pécule, et partager un document vers Pécule',
    items: [
      "Nouveau : « Demander à Pécule » répond à vos questions sur vos comptes, votre épargne et vos échéances, avec Gemini et votre propre clé. On l'ouvre depuis l'Accueil, le menu sur ordinateur ou le panneau « Plus » sur téléphone.",
      "Gemini reçoit seulement un résumé chiffré de vos données (ni e-mail, ni clé, ni notes). La conversation n'est jamais enregistrée : elle s'efface à la fermeture, au verrouillage et à la déconnexion, et l'assistant ne modifie rien.",
      "Sur Android, avec l'app installée : un PDF ou une image envoyé à Pécule depuis Fichiers (« Partager ») ou Drive (« Envoyer une copie ») ouvre l'app, qui vous demande s'il s'agit d'une fiche de paie, d'un relevé bancaire ou d'un avis d'imposition.",
      "Une fiche de paie partagée est lue depuis votre appareil, sans être copiée sur votre Drive. Le fichier partagé est effacé de l'appareil dès sa lecture.",
    ],
  },
  {
    version: '2026.10.28-2',
    date: '2026-10-28',
    title: 'Virements simplifiés, démarrage plus rapide',
    items: [
      "Virements : l'onglet « Dépôt » laisse place au bouton « Dépôt ou retrait », qui ouvre la même fenêtre que l'ajout rapide.",
      "L'Accueil ne répète plus dans « Prochaines échéances » un prélèvement déjà affiché dans « Prélèvements des 7 prochains jours ».",
      "L'application démarre un peu plus vite : le verrou, la lecture de documents par Gemini et une partie de l'import de relevé ne se chargent que quand vous en avez besoin.",
    ],
  },
  {
    version: '2026.10.28',
    date: '2026-10-28',
    title: 'Plan de placement et comparaison au Livret A',
    items: [
      "Le plan de placement automatique remplit maintenant aussi votre CEL et vos livrets bancaires plafonnés, après les livrets réglementés et jusqu'à leur plafond. Un livret bancaire sans plafond ne reçoit le reste que si vous n'avez ni assurance vie ni PEA.",
      "Dans votre répartition personnalisée, un CEL ne dépasse plus son plafond légal de 15 300 € : le surplus va sur vos autres comptes.",
      "Dans Rendement, chaque placement est comparé à ce qu'aurait rapporté le Livret A sur la même période, d'après les taux notés sur votre Livret A.",
      "L'estimation de l'option pour le barème (case 2OP) précise clairement que ce n'est qu'une approximation.",
      "En janvier et en février, la « Clôture de l'année » passe en tête de la liste « À faire » de l'Accueil.",
    ],
  },
  {
    version: '2026.10.23-4',
    date: '2026-10-23',
    title: 'Sécurité renforcée : reconnectez-vous une fois',
    items: [
      "Après cette mise à jour, reconnectez-vous une fois sur chaque appareil : votre session est désormais liée à l'appareil, et un jeton de connexion copié ailleurs ne sert plus à rien.",
      "Paramètres liste vos appareils connectés, avec « Déconnecter » pour fermer une session que vous ne reconnaissez pas.",
      "Quand « Code oublié » est utilisé sur un appareil, vos autres appareils sont prévenus par notification.",
      "Désactiver la sauvegarde de secours n'efface plus les copies sur-le-champ : elles le sont 7 jours plus tard, et vous pouvez annuler. Le serveur garde aussi des copies sur toute l'année.",
      "Avant d'activer la sauvegarde de secours, vous recopiez deux morceaux du code de secours, et une fois par an l'Accueil vous invite à vérifier que vous l'avez toujours.",
      "La clé Gemini et les traces d'usage sont effacées à la déconnexion, et le serveur n'enregistre plus aucune adresse IP.",
    ],
  },
  {
    version: '2026.10.23-3',
    date: '2026-10-23',
    title: "Clôture de l'année et lecture des relevés",
    items: [
      "Nouvelle « Clôture de l'année », en tête de l'Historique et sur l'Accueil en janvier et février : soldes au 31 décembre, intérêts, relevés annuels, restitution, « Votre année », déclaration, paramètres fiscaux et archive, en une seule liste au lieu de rappels séparés.",
      "« Lire un relevé » (dans Actualiser et sur chaque compte) lit le relevé de votre banque, PDF ou capture, avec Gemini et votre clé. Pécule propose le solde et les opérations, écarte les doublons, vérifie les totaux, et rien n'est enregistré avant « Importer ». L'import s'annule.",
      "Vous pouvez télécharger l'archive d'une année : vos données réimportables et un fichier des mouvements lisible dans Excel.",
      "Après la restitution du capital de vos parents, l'app passe d'elle-même à des textes sans eux.",
    ],
  },
  {
    version: '2026.10.23-2',
    date: '2026-10-23',
    title: 'Nouveaux comptes et calculs plus fins',
    items: [
      "Nouveaux types de comptes : livret bancaire, CEL, PEL, compte à terme et compte-titres, avec leur fiscalité expliquée simplement. Un compte « Autre » peut être marqué « Argent bloqué ».",
      "PEA, assurance vie, compte-titres et crypto : « Mes comptes » et « Rendement » montrent le gain et le rendement annuel réellement obtenus.",
      "Chaque compte a sa date de dernier solde vérifié, avec un bouton « Solde vérifié » ; le rappel nomme les comptes à revérifier.",
      "« Rendement » montre aussi le taux après inflation (chiffre de l'INSEE), l'impôt en moins grâce au PER, et quand l'option pour le barème (case 2OP) pourrait coûter moins.",
      "Calculs plus justes : plafonds des dons 2025 (1 000 € jusqu'au 13 octobre, 2 000 € sur l'année), seuil de 305 € des cryptos sur toutes les ventes de l'année, remboursement de transport au-delà de 50 % limité à 75 % pour 2026, intérêts acquis sans la quinzaine en cours.",
      "L'argent qui dort sur le compte courant est chiffré de la même façon partout, seulement si son solde a été vérifié récemment.",
    ],
  },
  {
    version: '2026.10.23',
    date: '2026-10-23',
    title: 'Toute l\'app en Material, Accueil plus clair',
    items: [
      "Tous les écrans ont le même style, en clair comme en sombre, et ne défilent plus sur le côté même sur un petit téléphone. Le Journal se lit enfin bien sur mobile.",
      "L'Accueil montre un seul chiffre pour le mois en cours. Le taux d'épargne ne tombe plus à 0 % quand de l'argent a été placé, et « Reste à vivre » s'appelle partout « Paie nette après impôt ».",
      "Nouvelle carte « Affichage » dans Paramètres : Automatique, Clair ou Sombre. Le mode Automatique suit votre appareil, sans éclair blanc au démarrage.",
      "Un ajout rapide ou un virement entre vos comptes s'annule depuis le message de confirmation, et un toucher hors de la fenêtre n'efface plus votre saisie.",
      "Exports CSV lisibles directement dans Excel en français, et l'export de l'Accueil suit la période choisie.",
      "L'app réagit plus vite et s'ouvre plus légère, avec de plus grandes zones de toucher et des boutons mieux nommés pour les lecteurs d'écran.",
    ],
  },
  {
    version: '2026.10.20-2',
    date: '2026-10-20',
    title: 'Déclaration complète et calculs plus justes',
    items: [
      "Aide à la déclaration complète : intérêts (2TR, 2CK), PER (6NS), comptes à l'étranger (8UU, 3916) et ventes de crypto (2086), avec les montants et les liens officiels. Nouvelle question « Compte détenu à l'étranger ? » dans la fiche d'un compte, et un rappel de déclaration pour tout le monde au printemps.",
      "Calculs : le PEE se débloque versement par versement, 5 ans après chacun. Les taux nets déduisent l'impôt pour la crypto, un PEA de moins de 5 ans et une assurance vie de moins de 8 ans. Les badges fiscaux disent ce qui reste dû (prélèvements sociaux).",
      "« Et si… » reste fluide pendant le calcul. Dans toutes les projections, les intérêts des livrets sont ajoutés une fois par an, au 31 décembre, comme à la banque.",
      "Pilotage : la capacité d'épargne du mois et la somme en plus sont gardées jusqu'à la prochaine paie, et l'Accueil les utilise. Annuler une restitution demande une confirmation et peut se rétablir. Plusieurs textes et boutons sont plus lisibles, en clair comme en sombre.",
    ],
  },
  {
    version: '2026.10.20',
    date: '2026-10-20',
    title: 'Plusieurs appareils, hors ligne et verrou renforcé',
    items: [
      "Vos données ont changé sur un autre appareil ? Une fenêtre compare les deux versions (date, appareil, montants, différences) : vous choisissez, puis confirmez. L'autre version est gardée de côté dans Paramètres, Sauvegardes, et peut être exportée. Au retour dans l'app, Pécule vérifie tout seul si Drive a changé.",
      "Pécule s'ouvre sans réseau avec vos dernières données, et vous pouvez continuer à saisir : tout part sur Drive au retour du réseau. Le démarrage est plus rapide, et les nouvelles versions de l'app arrivent quand vous y revenez, sans interrompre une saisie.",
      "Déconnexion : « Envoyer puis se déconnecter » ou « Se déconnecter sans envoyer ». Après une restauration ou un import, « Annuler » ramène vos données d'avant. Un problème durable avec Drive (espace plein, droits) s'affiche clairement.",
      "Verrou : « Code oublié » ne déverrouille plus l'app. Le retrait n'est possible que 24 heures après la demande, puis après une reconnexion à Google ; déverrouiller normalement annule la demande. L'écran de verrouillage est aussi plus accessible.",
      "Le serveur efface votre jeton Google et votre e-mail à la déconnexion de votre dernier appareil, et au plus tard 61 jours après leur dernière utilisation.",
    ],
  },
  {
    version: '2026.10.14',
    date: '2026-10-14',
    title: 'Données mieux protégées et calculs justes',
    items: [
      "Vos données ne peuvent plus être écrasées par erreur : « Réessayer » recharge Drive au lieu d'y enregistrer, une déconnexion avec des modifications pas encore envoyées demande confirmation et les garde en copie, deux onglets ouverts ne s'écrasent plus.",
      "Après une coupure réseau, l'envoi vers Drive reprend tout seul (et un bouton « Réessayer » est là si besoin).",
      "Paramètres : une modification ne peut plus annuler une proposition de la veille fiscale ou votre avis d'imposition appliqués juste avant.",
      "Actualiser : en début d'année, les intérêts des livrets sont proposés à part et ne comptent plus comme de l'épargne ; pour l'assurance vie et le PEA, vous indiquez ce qui a été versé. Votre saisie est gardée si vous changez d'écran, une saisie illisible est refusée, et l'enregistrement peut être annulé.",
      "Calculs : le Navigo désactivé n'est plus compté, le taux d'impôt forcé s'applique comme le vrai prélèvement à la source, et le plan de placement n'envoie plus le surplus vers un compte bloqué ou volatil sans votre accord.",
    ],
  },
  {
    version: '2026.10.08-3',
    date: '2026-10-08',
    title: 'Finitions',
    items: [
      "Simulateur « Et si… » : le résultat est annoncé une seule fois quand vous arrêtez de taper, et une date effacée est signalée au lieu de revenir en arrière.",
      "Petites améliorations d'accessibilité : boutons de fermeture plus grands, jauge des bons mois lue en euros, titres mieux ordonnés.",
      "Ménage interne et mises à jour de sécurité des outils de développement : rien ne change dans votre utilisation.",
    ],
  },
  {
    version: '2026.10.08-2',
    date: '2026-10-08',
    title: 'Paramètres plus simples',
    items: [
      "Les Paramètres sont rangés en cartes dépliables par thème (salaire et impôts, préférences, sécurité et données, à propos), chacune avec un résumé d'une ligne.",
      "Les liens vers un réglage (par exemple « Importer mon avis ») ouvrent directement la bonne carte. Pécule se souvient des cartes que vous laissez ouvertes.",
      "Nouvelle carte « À propos » : version, historique des mises à jour, confidentialité, wiki, licence et contact.",
    ],
  },
  {
    version: '2026.10.08',
    date: '2026-10-08',
    title: 'Veille fiscale : correctif',
    items: [
      "La veille du serveur se lance bien à l'ouverture de l'app, même avec une clé Gemini : le « Détail du relevé » apparaît dans Paramètres, « Veille fiscale ».",
    ],
  },
  {
    version: '2026.10.07-8',
    date: '2026-10-07',
    title: 'Veille fiscale sans clé Gemini',
    items: [
      "La veille fiscale tourne désormais chaque semaine sur le serveur, avec l'IA de Cloudflare : plus besoin de clé Gemini pour qu'elle fonctionne. Gemini reste utilisé en secours si vous avez une clé.",
      "Paramètres, « Veille fiscale » : « Détail du relevé » montre chaque valeur lue, la phrase exacte de la page officielle, et si elle correspond à celle de l'app. Comme avant, rien n'est modifié sans votre accord.",
    ],
  },
  {
    version: '2026.10.07-7',
    date: '2026-10-07',
    title: 'Sauvegarde de secours et site mieux protégé',
    items: [
      "Paramètres : nouvelle « Sauvegarde de secours chiffrée ». Une copie de vos données part chaque semaine sur le serveur, chiffrée avec un code de secours que vous seul détenez : le serveur ne peut pas la lire.",
      "En cas de problème avec votre fichier Drive, « Restaurer » remet une de ces copies (les 8 dernières sont gardées).",
      "Le site envoie désormais des protections de sécurité supplémentaires à votre navigateur, et sa disponibilité est vérifiée chaque jour.",
      "Une adresse de contact : contact@pecule-app.com.",
    ],
  },
  {
    version: '2026.10.07-6',
    date: '2026-10-07',
    title: 'Et si…, alertes en euros et votre année',
    items: [
      "Nouvel écran « Et si… » (Analyses) : simulez un achat, une pause ou un autre montant d'épargne, et voyez votre épargne dans 1 à 5 ans, avec une fourchette tirée de vos propres mois passés.",
      "« À faire » chiffre ce que vous gagneriez : argent qui dort sur le compte courant, compte mieux rémunéré qui a de la place, livret bientôt plein, place libérée après la restitution.",
      "Historique : « Votre année » raconte votre année d'épargne en quelques pages (mis de côté, intérêts, bons mois, meilleur mois, jalons, cap sur l'année suivante).",
    ],
  },
  {
    version: '2026.10.07-5',
    date: '2026-10-07',
    title: 'Plus sûr entre deux appareils',
    items: [
      "Si deux appareils enregistrent au même moment, Pécule s'en aperçoit et vous demande quelle version garder : plus aucune modification ne peut être écrasée en silence.",
      "Après une reconnexion, vos modifications faites hors connexion vous sont proposées au lieu d'être abandonnées.",
      "Restitution : une date de retrait vide est refusée (elle pouvait effacer la part de vos parents sans possibilité d'annuler), et la date prévue est proposée si elle est passée.",
      "Les opérations sur les soldes (ajout, suppression, restitution, annulation) sont vérifiées par des centaines de tests automatiques.",
    ],
  },
  {
    version: '2026.10.07-4',
    date: '2026-10-07',
    title: 'Bons mois, jalons et point de paie',
    items: [
      "Accueil : une carte « Bons mois » suit ce que vous mettez de côté depuis la paie (500 € par défaut), votre série de bons mois et votre joker de l'année, qui couvre un mois plus difficile.",
      "Vos jalons (premier bon mois, épargne de précaution, 10 000 € d'épargne…) sont réunis dans « Voir vos jalons » ; chaque nouveau jalon est signalé une seule fois.",
      "Après chaque paie, un « Point de paie » résume le mois écoulé : versements, retraits, compte par compte. Validez-le pour le ranger.",
      "Fiches de paie : une fiche nettement différente des précédentes est signalée, pour vérifier une prime, des heures supplémentaires ou une absence.",
      "Paramètres, « Motivation » : activez ou non les bons mois et jalons, et choisissez le seuil d'un bon mois.",
      "Notifications : le bilan du 1er du mois devient le « point de paie », envoyé le jour de la paie suivante et regroupé avec le rappel de paie pour ne pas en recevoir deux.",
    ],
  },
  {
    version: '2026.10.07-3',
    date: '2026-10-07',
    title: 'Actualiser : plus simple',
    items: [
      "La part des parents n'apparaît plus que sur les comptes qui en ont une.",
    ],
  },
  {
    version: '2026.10.07-2',
    date: '2026-10-07',
    title: 'Accueil, Pilotage et Actualiser redessinés',
    items: [
      "Accueil : votre épargne en grand, avec sa variation sur 30 jours et sa courbe sur un an, puis une barre « disponible / avec impôt / bloqué ». Les détails moins utiles sont repliés dans « Plus de détails ».",
      "Pilotage : « À placer ce mois » d'abord, puis où le placer et d'où vient ce chiffre ; vos réglages sont rangés plus bas, par thème.",
      "Actualiser les soldes : une ligne par compte, à déplier ; la variation s'affiche dès la saisie, et « Tout enregistrer » n'est actif qu'après une modification.",
      "Graphiques redessinés, chacun avec une phrase de synthèse et un bouton « Voir les données ». « Par établissement » précise qu'il montre votre part, et suit maintenant les mêmes chiffres que les cartes.",
    ],
  },
  {
    version: '2026.10.07',
    date: '2026-10-07',
    title: 'Nouveau look Material',
    items: [
      "Pécule adopte Material 3, le style des applications Google : couleurs douces tirées du vert sapin, formes arrondies, police Google Sans Flex.",
      "Nouvelle navigation : menu latéral et barre du bas avec repère de l'écran actif, bouton « Ajouter » plus visible.",
      "Fenêtres et messages redessinés ; en mode sombre, les boutons principaux passent en vert clair pour mieux ressortir.",
    ],
  },
  {
    version: '2026.10.02-9',
    date: '2026-10-02',
    title: 'Connexion Google sans avertissement',
    items: [
      "La connexion ne redemande plus d'anciennes autorisations : Google n'affiche plus « application non validée ».",
      "L'écran de connexion mène à la présentation de Pécule et aux règles de confidentialité.",
    ],
  },
  {
    version: '2026.10.02-8',
    date: '2026-10-02',
    title: "Plus d'e-mails, plus de garde-fous",
    items: [
      "Pécule n'envoie plus aucun e-mail : la connexion Google ne demande plus que l'accès à Drive. Reconnectez-vous une fois sur chaque appareil.",
      "Un virement entre vos comptes ne peut plus jamais entamer la part de vos parents, quel que soit l'écran d'où il part.",
      "Un fichier de données abîmé est réparé à l'ouverture (montants illisibles, mouvements incomplets) au lieu de fausser les calculs, y compris pour les notifications.",
    ],
  },
  {
    version: '2026.10.02-7',
    date: '2026-10-02',
    title: 'Plus lisible, au clavier comme à l\'écran',
    items: [
      "Gains, pertes et alertes en couleurs plus contrastées, plus faciles à lire.",
      "Chiffres alignés en colonnes, et pourcentages à la française (« 22,3 % »).",
      "Au clavier : lien « Aller au contenu », onglets au flèches, focus sur le titre à chaque changement d'écran, import de fichier accessible.",
      "Le message « Annuler » reste affiché 10 secondes, et ne disparaît pas tant que la souris ou le focus est dessus.",
      "Les animations se coupent si votre appareil demande de réduire les mouvements.",
    ],
  },
  {
    version: '2026.10.02-6',
    date: '2026-10-02',
    title: 'Pécule a sa propre adresse',
    items: [
      "Pécule déménage sur pecule-app.com. Vos données restent sur votre Google Drive : il suffit de vous reconnecter.",
      "Sur chaque appareil, réactivez ensuite les notifications, le verrou et la clé Gemini, et réinstallez l'app sur téléphone.",
      "La police de l'app est maintenant incluse : affichage plus net, même hors ligne.",
      "Confidentialité : la page détaille aussi ce qui est envoyé à Gemini pour l'avis d'imposition et la veille fiscale.",
    ],
  },
  {
    version: '2026.10.02-5',
    date: '2026-10-02',
    title: 'Chiffres réels et réglages fins',
    items: [
      "Avantages salariaux : bouton « Utiliser mes fiches de paie » (Navigo et titres-restaurant à 50 %, mutuelle retenue sur la paie).",
      "Notifications : choisissez type par type celles que vous recevez (Paramètres → Notifications).",
      "Assurance vie : indiquez la part en fonds euros, les prélèvements sociaux déjà payés ne sont plus comptés au retrait. Crypto : cession de 305 € au plus exonérée.",
      "Sécurité : nouveau code PIN de 6 chiffres minimum, copie locale de secours chiffrée, règles du navigateur durcies.",
    ],
  },
  {
    version: '2026.10.02-4',
    date: '2026-10-02',
    title: 'LEP : alerte avant fermeture',
    items: [
      "Pécule vous prévient si vos revenus dépassent le plafond du LEP, et annonce la date de fermeture probable (deux années de suite au-dessus du plafond).",
      "Paramètres : importez votre avis d'imposition (PDF ou photo), Gemini en relève le revenu fiscal de référence et le nombre de parts.",
      "Une notification est envoyée une fois à chaque changement de situation, et la fermeture apparaît dans l'Agenda.",
    ],
  },
  {
    version: '2026.10.02-3',
    date: '2026-10-02',
    title: 'Veille fiscale plus fiable',
    items: [
      "Veille fiscale : la réponse de Gemini est mieux comprise, et en cas d'échec la raison s'affiche (clé refusée, quota, recherche indisponible…).",
      "Paramètres : la date de la dernière vérification réussie est affichée, avec un message pendant la recherche.",
      "La veille fonctionne avec une clé Gemini gratuite : le serveur lit les pages officielles de service-public.gouv.fr et Gemini en relève les chiffres.",
      "Dons : le plafond à 75 % passe à 2 000 € (règle en vigueur depuis le 14 octobre 2025).",
    ],
  },
  {
    version: '2026.10.02-2',
    date: '2026-10-02',
    title: 'Accueil repensé et nouveaux outils',
    items: [
      "Accueil : un « À faire » plus clair (les 3 plus importants, une action, « Plus tard »), l'épargne de précaution, les prochaines échéances et des chiffres plus lisibles.",
      "Plan solo 2027-2030 (Part parentale) : votre épargne année par année après la restitution, avec les étapes clés.",
      "Dons et impôts : aide à la déclaration case par case (1AJ, 8HV, 7UD, 7UF…).",
      "Abonnements : revue annuelle (coût, hausses de prix, date limite de résiliation, « toujours utile ? »).",
      "Menus regroupés par thème, mode sombre corrigé partout, saisie au clavier et lecteurs d'écran mieux pris en charge.",
    ],
  },
  {
    version: '2026.10.02',
    date: '2026-10-02',
    title: 'Sécurité, impôts 2026 et veille fiscale',
    items: [
      "Impôt plus juste : décote, CSG non déductible, abattement de 10 % 2026, prélèvements sociaux à 18,6 % (17,2 % sur l'assurance vie), PEE toujours exonéré d'impôt, plafond LEP 2026, dons plafonnés à votre impôt.",
      "Veille fiscale : chaque semaine, Gemini vérifie sur les sites officiels les taux, plafonds et barèmes, et vous propose les changements avec leur source. Rien ne change sans votre accord.",
      "Sécurité : « Code oublié » vous déconnecte au lieu d'ouvrir l'app ; sessions limitées à 60 jours ; « Déconnecter tous les appareils » et « Supprimer mes données serveur » dans Paramètres ; notifications discrètes possibles.",
      "Votre clé Gemini reste désormais sur cet appareil (à ressaisir une fois sur vos autres appareils).",
      "Données : une copie mensuelle sur Drive (12 mois restaurables), plus aucune réécriture inutile à l'ouverture, et un fichier importé ne peut plus changer l'adresse de vos parents.",
    ],
  },
  {
    version: '2026.10.01-4',
    date: '2026-10-01',
    title: 'Suivi Épargne devient Pécule',
    items: [
      "Nouveau nom, nouveau logo (une pousse qui sort d'une pièce) et nouvelles couleurs : vert sapin, or et crème.",
      "Le numéro de version est affiché sur l'écran de connexion, en bas du menu et dans Paramètres.",
      "Vos données ne changent pas : même fichier Drive, même adresse.",
      "Sur iPhone, pour voir la nouvelle icône, supprimez l'app de l'écran d'accueil puis ajoutez-la de nouveau depuis Safari.",
    ],
  },
  {
    version: '2026.10.01-3',
    date: '2026-10-01',
    title: 'Suivi de l\'épargne plus juste',
    items: [
      'Journal : un mouvement peut être marqué « Pas de l\'épargne » (correction, intérêts, argent en transit). Il reste dans vos soldes mais sort de « Placé » et des bilans.',
      'Journal : « Repartir de zéro » à partir d\'une date pour le suivi de l\'épargne, sans rien effacer.',
      'Journal : les mouvements de test qui s\'annulent sont repérés et supprimables en un clic.',
      'Correction : le graphique du taux d\'épargne de l\'accueil s\'affiche de nouveau.',
      'Nouveautés : cette fenêtre, et l\'historique des mises à jour dans Paramètres.',
    ],
  },
  {
    version: '2026.10.01-2',
    date: '2026-10-01',
    title: 'Fiabilité et rapidité',
    items: [
      'Tous les changements de solde passent par un seul calcul vérifié : annulations exactes, part des parents toujours juste.',
      'Tableau de bord plus rapide : les graphiques se chargent après les cartes.',
      'Meilleur contraste des petits textes en mode clair.',
      'Nombreuses corrections : répartition personnalisée, projection, Actualiser, e-mails aux parents, annulation d\'un taux.',
    ],
  },
  {
    version: '2026.10.01-1',
    date: '2026-10-01',
    title: 'Journal et paie',
    items: [
      'Journal des modifications : mouvements, part des parents, taux, restitution.',
      '« Placé depuis la paie » : la jauge suit votre paie, du 27 au 26.',
      'Taux des livrets mis à jour avec leur date d\'effet (ex. 1,7 % au 1er août).',
      'Répartition personnalisée de l\'épargne (ex. 50 % Livret A, 50 % Assurance Vie), à partir d\'une date.',
      'Pastille sur l\'icône, hausse de salaire repérée, rendement net et projection selon la répartition.',
    ],
  },
  {
    version: '2026.09.30',
    date: '2026-09-30',
    title: 'Agenda, bilan et restitution',
    items: [
      'Agenda des douze prochains mois et bilan annuel (notification chaque début janvier).',
      'Restitution du capital de vos parents : date conseillée, rappels, enregistrement en un clic, puis mode solo.',
      'Liste des virements de paie à cocher, relance trois jours après la paie.',
      'Barème de l\'impôt 2026, vérification des paramètres fiscaux en janvier.',
    ],
  },
  {
    version: '2026.09.15',
    date: '2026-09-15',
    title: 'Abonnements, dons et fiscalité',
    items: [
      'Abonnements avec rappels avant prélèvement, comptés dans les charges fixes.',
      'Dons aux associations pour la déclaration de revenus, reçus joints depuis Drive.',
      'Versements cumulés et plus-values latentes des placements.',
      'Notifications : jour de paie, bilan du mois, liens directs vers le bon écran.',
    ],
  },
];

export const LATEST_VERSION = CHANGELOG[0].version;
