/** Ce que la loupe de l'en-tête demande au journal : un mouvement précis, ou une recherche à reprendre. */
export type JournalTarget =
  { kind: 'movement'; accountId: string; movementId: string } | { kind: 'search'; query: string };

/** `seq` change à chaque demande : le journal repart d'elle, même s'il est déjà à l'écran. */
export interface JournalRequest {
  seq: number;
  target: JournalTarget | null;
  /** Demande lue : revenir plus tard sur l'écran ne la rejoue pas. */
  taken: () => void;
}
