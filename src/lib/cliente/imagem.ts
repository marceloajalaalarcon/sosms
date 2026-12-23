'use client';
// Comprime a foto NO CELULAR antes de enviar (economiza dado da vítima e cota do servidor).
// Redesenhar no canvas já descarta o EXIF/GPS; o servidor descarta de novo (não confia nisto).
export async function comprimirFoto(arquivo: File, lado = 1280, qualidade = 0.7): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('foto'))), 'image/jpeg', qualidade));
}
