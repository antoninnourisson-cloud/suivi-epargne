// Limite de taille des fichiers envoyés à Gemini, la même pour un fichier de l’appareil et un fichier de Drive.
/** 15 Mo (relevé, fiche de paie, avis d'impôt). */
export const FILE_MAX_BYTES = 15 * 1024 * 1024;

/** Fichier au-delà de FILE_MAX_BYTES : refusé avant d'être lu. */
export class FileTooLargeError extends Error {
  constructor() {
    super('FILE_TOO_LARGE');
    this.name = 'FileTooLargeError';
  }
}
