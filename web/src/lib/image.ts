// Phone photos are often 4-12 MB. Before uploading we redraw them as a JPEG no larger than
// MAX_SIDE pixels: uploads are faster on store Wi-Fi, and the vision model reads them faster.
const MAX_SIDE = 1600;

export async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // imageOrientation keeps phone photos the right way up
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error("This photo format can't be opened here. Please use a JPEG or PNG photo, or take a screenshot.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the photo'))), 'image/jpeg', 0.85),
  );
}
