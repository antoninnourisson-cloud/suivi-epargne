/** Contenu d'un fichier de l'appareil, en adresse `data:` (affichable dans une image). */
export const fileToDataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Le même en base64, sans l'en-tête `data:`, tel que l'attend Gemini. */
export const fileToBase64 = async (file: Blob): Promise<string> => (await fileToDataUrl(file)).split(',')[1] ?? '';
