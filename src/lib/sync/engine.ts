// Cœur de la synchronisation, sans React ni réseau : ce que cet appareil sait de Drive, le document
// affiché, la session en cours et la file d'accès à Drive.
//
// Trois passages obligés, et aucun autre chemin (les gestes de hooks/portfolio les appellent) :
//  - `adopt` : « Drive est maintenant à cet état ». Fichier, révision, contenu, signature et dates
//    changent ensemble, jamais l'un sans l'autre.
//  - `showDrive` et `replace` : « afficher un autre document ». Le premier refuse tant que des saisies
//    affichées ne sont nulle part ailleurs ; le second met d'abord l'état affiché de côté.
//  - `exclusive` et `live` : rien de ce qu'une session a commencé n'agit après sa fin.
import type { AppDoc } from '../../types';
import { localMonthKey } from '../dates';
import { canonicalize } from '../schema';
import { readWriteStamp, type WriteStamp } from '../writeStamp';
import { ignore } from '../ignore';

// Forme canonique par version du document : l'état React n'est jamais modifié en place (chaque
// modification crée un nouvel objet), la chaîne calculée pour un objet reste donc valable.
const canonicalCache = new WeakMap<object, string>();

/**
 * `canonicalize` d'un état du DOCUMENT (état React, jamais modifié en place), calculée une
 * seule fois par version : sans ce cache, la comparaison à Drive serait refaite 3 à 4 fois
 * par saisie (sauvegarde auto, miroir, écriture, fin d'écriture), avec un tri récursif des clés.
 * Égale à `canonicalize(currentData())` : la vue affichée, la signature d'écriture et la clé
 * Gemini ne comptent pas dans la forme canonique.
 */
export const canonicalDoc = (doc: object): string => {
  let c = canonicalCache.get(doc);
  if (c === undefined) {
    c = canonicalize(doc);
    canonicalCache.set(doc, c);
  }
  return c;
};

/** Contenu comparable sans l'écran affiché (changer d'écran hors ligne n'est pas une modification). */
export const canonicalWithoutView = (data: unknown): string =>
  data && typeof data === 'object' ? canonicalize({ ...data, lastView: undefined }) : '';

/**
 * Forme canonique sans les points du mois en cours (patrimoine, charges fixes) : l'app les calcule toute
 * seule, chaque appareil à son heure. Ils partent sur Drive, mais ne sont pas une saisie à protéger ni à
 * départager. Ceux des mois passés, eux, ne se recalculent plus : ils comptent. Travaille sur le texte déjà
 * calculé : refaire toute la forme canonique à chaque saisie coûterait trop cher sur un gros fichier.
 */
export const withoutMonthPoints = (canon: string, month: string): string => {
  // Recherche de texte, sans expression régulière, et un seul assemblage à la fin : dix fois plus rapide sur
  // un document de plusieurs Mo.
  const lists: { open: number; end: number }[] = [];
  for (const key of ['"history":[', '"expensesHistory":['])
    for (let at = canon.indexOf(key); at !== -1; at = canon.indexOf(key, at + key.length)) {
      const open = at + key.length - 1;
      const close = canon.indexOf(']', open);
      if (close !== -1) lists.push({ open, end: close + 1 });
    }
  let text = '';
  let done = 0;
  for (const { open, end } of lists.sort((x, y) => x.open - y.open)) {
    text += canon.slice(done, open) + pastPoints(canon.slice(open, end), month);
    done = end;
  }
  return text + canon.slice(done);
};
const pastPoints = (list: string, month: string): string => {
  let points: unknown;
  // Liste d'une forme inattendue : laissée telle quelle, donc comptée comme une différence (rien n'est ignoré à tort).
  try {
    points = JSON.parse(list);
  } catch (e) {
    return ignore('liste illisible : laissée telle quelle, donc comptée comme une différence', list)(e);
  }
  const isPast = (p: unknown) =>
    !(p && typeof p === 'object' && 'date' in p && typeof p.date === 'string' && p.date.slice(0, 7) >= month);
  return JSON.stringify(Array.isArray(points) ? points.filter(isPast) : points);
};

/** La session a pris fin (déconnexion) pendant une attente : plus rien ne doit être appliqué ni écrit. */
export class SessionClosed extends Error {
  constructor() {
    super('SESSION_CLOSED');
    this.name = 'SessionClosed';
  }
}

/** Référence d'une version locale qui a divergé de Drive : jamais égale à une vraie révision, donc toujours comparée. */
export const DIVERGED_BASE = 'divergente';

/** Dernier état de Drive connu de cet appareil : lu, écrit, ou retenu pour le hors ligne. */
export interface DriveState {
  readonly fileId: string | null;
  /** Empreinte du compte Google de ce fichier ; `null` : inconnue. */
  readonly account: string | null;
  /** Révision de ce contenu ; `null` : inconnue, la prochaine écriture compare d'abord le contenu. */
  readonly revision: string | null;
  /** Contenu canonique : aucune écriture tant que l'état affiché n'en diffère pas. */
  readonly canon: string;
  /** Signature et date de cette version (montrées pour un doublon). */
  readonly stamp: WriteStamp | null;
  readonly savedAt: string | null;
  /** Dernière lecture ou écriture qui l'a confirmé (ms). */
  readonly checkedAt: number;
}
const NO_DRIVE: DriveState = {
  fileId: null,
  account: null,
  revision: null,
  canon: '',
  stamp: null,
  savedAt: null,
  checkedAt: 0,
};

/** Une version de Drive à adopter. */
export interface DriveVersion {
  /** Absent : le fichier déjà ouvert. */
  fileId?: string;
  /** Absent ou inconnu : celui déjà noté, si le fichier est le même. */
  account?: string | null;
  revision: string | null;
  content: unknown;
  /** Forme canonique de `content`, si elle est déjà connue. `''` : contenu à réécrire quoi qu'il arrive. */
  canon?: string;
  /** Signature, si `content` ne la porte pas (version qui vient d'être écrite). */
  stamp?: WriteStamp;
  savedAt: string | null;
}

/** Copie hors ligne affichée en attendant Drive : le contenu de Drive qu'elle reflète. */
export interface OfflineBase {
  readonly fileId: string;
  readonly base: string;
  readonly baseWithoutView: string;
  /** Révision de ce contenu, si elle est connue. */
  readonly revision: string | null;
}

/** Version mise de côté avant un remplacement (30 jours, chiffrée). */
export interface AsideEntry {
  reason: 'conflict' | 'restore' | 'import' | 'recover' | 'unsent';
  label: string;
  savedAt: string | null;
  fileId?: string;
  data: unknown;
}

/**
 * `not-loaded` : rien n'est affiché (fichier Drive pas lu), un remplacement ne pourrait pas être enregistré.
 */
export type ReplaceResult =
  { ok: true; /** Pour « Annuler ». */ undoId?: string } | { ok: false; why: 'set-aside-failed' | 'not-loaded' };

export interface EnginePorts {
  /** Document affiché, le plus récent. */
  shown: () => object;
  /** Le même, prêt à être gardé ou envoyé (sans secret d'appareil). */
  content: () => AppDoc;
  /** Affiche un autre document. Seul le moteur l'appelle. */
  show: (raw: unknown, opts?: { adoptLegacyGeminiKey?: boolean }) => void;
  /** Vide l'écran (déconnexion). */
  clear: () => void;
  /** Retient l'état de Drive sur l'appareil, pour le hors ligne. */
  remember: (fileId: string, content: unknown, revision: string | null, account: string | null) => void;
  /** Met une version de côté et rend son identifiant ; lève si c'est impossible. */
  setAside: (entry: AsideEntry) => Promise<string>;
  now: () => number;
}

export const createEngine = (ports: EnginePorts) => {
  let drive = NO_DRIVE;
  let loaded = false;
  let offline: OfflineBase | null = null;
  // Change à chaque déconnexion : ce qui a commencé avant ne doit plus rien appliquer.
  let session = 0;
  // L'écran montre une version qui ne part pas de la tête de Drive, et l'utilisateur n'a pas encore choisi.
  let diverged = false;
  let queue: Promise<unknown> = Promise.resolve();
  // Contenus envoyés depuis la dernière version confirmée (les plus récents). Si le réseau coupe pendant
  // l'envoi, Drive peut avoir reçu l'un d'eux sans que la réponse arrive : voir `wroteItself`.
  let attempts: string[] = [];

  /** L'état affiché diffère de Drive : quelque chose reste à écrire. */
  const hasLocalEdits = (): boolean => (loaded || offline !== null) && canonicalDoc(ports.shown()) !== drive.canon;
  // Contenu de Drive sans le point du mois, calculé au besoin, une fois par version et par mois.
  let driveWithoutPoints: { of: string; month: string; canon: string } | null = null;
  /** Rien de saisi ne manque à Drive dans ce contenu (forme canonique) : le point du mois, ajouté par l'app, n'est pas une saisie. */
  const nothingToKeep = (canon: string): boolean => {
    if (canon === drive.canon) return true;
    if (drive.canon === '') return false; // rien de connu sur Drive (ou contenu à réécrire quoi qu'il arrive)
    const month = localMonthKey(new Date(ports.now()));
    if (driveWithoutPoints?.of !== drive.canon || driveWithoutPoints.month !== month)
      driveWithoutPoints = { of: drive.canon, month, canon: withoutMonthPoints(drive.canon, month) };
    return withoutMonthPoints(canon, month) === driveWithoutPoints.canon;
  };
  /** Des SAISIES affichées ne sont pas sur Drive. */
  const hasUserEdits = (): boolean => (loaded || offline !== null) && !nothingToKeep(canonicalDoc(ports.shown()));

  /** `diverges` : l'écran garde une autre version, en attente du choix de l'utilisateur (jusqu'à la prochaine adoption). */
  const adopt = (v: DriveVersion, opts: { diverges?: boolean } = {}): void => {
    diverged = opts.diverges === true;
    const fileId = v.fileId ?? drive.fileId;
    drive = {
      fileId,
      account: v.account ?? (fileId === drive.fileId ? drive.account : null),
      revision: v.revision,
      canon: v.canon ?? canonicalize(v.content),
      stamp: v.stamp ?? readWriteStamp(v.content),
      savedAt: v.savedAt,
      checkedAt: ports.now(),
    };
    attempts = [];
    if (fileId) ports.remember(fileId, v.content, v.revision, drive.account);
  };

  /** Attend `work`, et s'arrête (SessionClosed) si la session a pris fin pendant ce temps, réussite ou échec. */
  const live = async <T>(work: Promise<T>): Promise<T> => {
    const mine = session;
    try {
      const result = await work;
      if (mine === session) return result;
    } catch (err) {
      if (mine === session) throw err;
    }
    throw new SessionClosed();
  };

  return {
    get drive() {
      return drive;
    },
    /** Un chargement de Drive a réussi : avant, rien n'est jamais écrit (un état vide écraserait un bon fichier). */
    get loaded() {
      return loaded;
    },
    get offline() {
      return offline;
    },
    get session() {
      return session;
    },
    /** Révision de Drive d'où partent les saisies affichées (copie hors ligne comprise), si elle est connue. */
    get baseRevision() {
      return diverged ? DIVERGED_BASE : (drive.revision ?? offline?.revision ?? null);
    },
    /** L'écran va montrer une version qui ne part pas de la tête de Drive : ses copies devront lui être comparées. */
    markDiverged() {
      diverged = true;
    },
    /** Des données sont affichées : fichier chargé ou copie hors ligne. */
    get hasData() {
      return loaded || offline !== null;
    },
    hasLocalEdits,
    hasUserEdits,
    nothingToKeep,
    adopt,
    live,

    /** Dernier contrôle de Drive (réussi ou en cours) : sert à ne pas le relire sans arrêt. */
    touch() {
      drive = { ...drive, checkedAt: ports.now() };
    },

    /** Drive porte déjà ce contenu, sous une autre révision. */
    confirmRevision(revision: string) {
      drive = { ...drive, revision, checkedAt: ports.now() };
      attempts = [];
    },

    /** Contenu sur le point de partir vers Drive, à partir de la version connue. */
    noteAttempt(canon: string) {
      attempts = [...attempts.filter(a => a !== canon), canon].slice(-5);
    },
    /** Ce contenu trouvé sur Drive est une écriture d'ici dont la réponse s'est perdue : pas un autre appareil. */
    wroteItself: (canon: string): boolean => attempts.includes(canon),

    /**
     * Adopte une version de Drive ET l'affiche. Refusé (`false`, rien ne change) s'il reste des saisies
     * pas encore sur Drive, sauf si l'appelant vient de les garder ailleurs (`kept`).
     */
    showDrive(v: DriveVersion, opts: { kept?: boolean; adoptLegacyGeminiKey?: boolean } = {}): boolean {
      if (!opts.kept && hasUserEdits()) return false;
      adopt(v);
      ports.show(v.content, { adoptLegacyGeminiKey: opts.adoptLegacyGeminiKey });
      return true;
    },

    /** Copie hors ligne affichée : ce qu'elle reflète sert de référence, sa révision reste inconnue. */
    showOffline(fileId: string, content: unknown, revision: string | null = null, account: string | null = null) {
      const base = canonicalize(content);
      ports.show(content);
      drive = { ...NO_DRIVE, fileId, account, canon: base };
      offline = { fileId, base, baseWithoutView: canonicalWithoutView(content), revision };
    },

    /** Données fictives (démo) : aucun fichier Drive, rien à retenir. */
    showDemo(content: unknown) {
      ports.show(content);
      drive = { ...NO_DRIVE, canon: canonicalize(content) };
      loaded = true;
    },

    /** Le chargement est terminé : les écritures deviennent possibles. */
    markLoaded() {
      loaded = true;
      offline = null;
    },

    /**
     * Remplace le document à la demande de l'utilisateur. L'état affiché est mis de côté d'abord : sans
     * cela, rien n'est remplacé (`set-aside-failed`), sauf `optional` (import d'un fichier). Refusé tant
     * qu'aucune donnée n'est affichée (`not-loaded`) : rien ne partirait sur Drive. Sinon, la sauvegarde
     * automatique envoie la nouvelle version.
     */
    async replace(
      content: unknown,
      aside: { reason: AsideEntry['reason']; label: string; optional?: boolean },
    ): Promise<ReplaceResult> {
      if (!loaded && !offline) return { ok: false, why: 'not-loaded' };
      let undoId: string | undefined;
      try {
        undoId = await live(
          ports.setAside({
            reason: aside.reason,
            label: aside.label,
            savedAt: new Date(ports.now()).toISOString(),
            fileId: drive.fileId ?? undefined,
            data: ports.content(),
          }),
        );
      } catch (err) {
        if (err instanceof SessionClosed) throw err;
        console.warn('Données actuelles non mises de côté', err);
        if (!aside.optional) return { ok: false, why: 'set-aside-failed' };
      }
      ports.show(content);
      return { ok: true, undoId };
    },

    /** Affiche une version que l'utilisateur a choisie dans l'écran de choix, l'autre ayant déjà été mise de côté. */
    showChosen(content: unknown) {
      ports.show(content);
    },

    /**
     * Un accès à Drive à la fois : sauvegarde, relecture au retour dans l'app et choix entre deux versions
     * ne s'entrelacent jamais. Une tâche dont la session a pris fin ne commence pas, ou ne rend rien.
     */
    exclusive<T>(fn: () => Promise<T>): Promise<T> {
      const mine = session;
      const run = () => (mine === session ? live(fn()) : Promise.reject(new SessionClosed()));
      const next = queue.then(run, run);
      queue = next.catch(ignore("l'échec est rendu à celui qui a demandé le chargement"));
      return next;
    },

    /** Déconnexion : tout est oublié, écran compris, et ce qui est en cours ne rendra plus rien. */
    close() {
      session += 1;
      drive = NO_DRIVE;
      loaded = false;
      offline = null;
      diverged = false;
      attempts = [];
      ports.clear();
    },
  };
};
export type SyncEngine = ReturnType<typeof createEngine>;
