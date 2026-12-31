// Bandes du haut et du bas retirées d'une image, sur l'appareil, avant tout envoi.
/** Image réduite à la bande gardée (parts de 0 à 1). Rien à retirer : le fichier d'origine. */
export const cropImage = async (file: File, img: HTMLImageElement, top: number, bottom: number): Promise<File> => {
  if (top <= 0 && bottom <= 0) return file;
  const { naturalWidth: w, naturalHeight: h } = img;
  const height = Math.round(h * (1 - top - bottom));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || w === 0 || height < 1) throw new Error("Cette image n'a pas pu être recadrée.");
  ctx.drawImage(img, 0, Math.round(h * top), w, height, 0, 0, w, height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error("Cette image n'a pas pu être recadrée.");
  return new File([blob], 'image.jpg', { type: 'image/jpeg' });
};
