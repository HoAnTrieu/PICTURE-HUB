/**
 * One allowlist used by the Customer Web, the upload API and the tests.
 * SVG/ICO/PDF and office/video files are intentionally absent.
 */
export interface ImageFormat {
  ext: string;
  mime: string;
  label: string;
}

export const IMAGE_FORMATS: ImageFormat[] = [
  { ext: 'jpg', mime: 'image/jpeg', label: 'JPG' },
  { ext: 'jpeg', mime: 'image/jpeg', label: 'JPG' },
  { ext: 'png', mime: 'image/png', label: 'PNG' },
  { ext: 'heic', mime: 'image/heic', label: 'HEIC' },
  { ext: 'heif', mime: 'image/heif', label: 'HEIF' },
  { ext: 'webp', mime: 'image/webp', label: 'WebP' },
  { ext: 'gif', mime: 'image/gif', label: 'GIF' },
  { ext: 'bmp', mime: 'image/bmp', label: 'BMP' },
  { ext: 'tif', mime: 'image/tiff', label: 'TIFF' },
  { ext: 'tiff', mime: 'image/tiff', label: 'TIFF' },
  { ext: 'avif', mime: 'image/avif', label: 'AVIF' },
];

export const ACCEPTED_EXTENSIONS = new Set(IMAGE_FORMATS.map((x) => x.ext));
export const ACCEPTED_MIME_TYPES = new Set(IMAGE_FORMATS.map((x) => x.mime));
export const ACCEPT_ATTRIBUTE = [
  ...new Set(IMAGE_FORMATS.map((x) => x.mime)),
  ...IMAGE_FORMATS.map((x) => `.${x.ext}`),
].join(',');
export const ACCEPTED_LABEL = 'JPG, PNG, HEIC/HEIF, WebP, GIF, BMP, TIFF, AVIF';

export function fileExtension(name: string): string {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? '';
  const index = base.lastIndexOf('.');
  return index > 0 ? base.slice(index + 1).toLowerCase() : '';
}

/** A declared name is acceptable only when its extension is in the allowlist. */
export function isAcceptedImageName(name: string): boolean {
  return ACCEPTED_EXTENSIONS.has(fileExtension(name));
}

export function isAcceptedMime(mime: string): boolean {
  return ACCEPTED_MIME_TYPES.has(String(mime ?? '').toLowerCase().split(';')[0].trim());
}

export function isAcceptedImageExt(ext: string): boolean {
  return ACCEPTED_EXTENSIONS.has(String(ext ?? '').toLowerCase());
}
