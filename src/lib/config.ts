/** The API this build talks to: VITE_API_URL when set, the Render API in production, the Vite /api proxy locally. */
export const API_BASE = String(import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? 'https://cook-api-atci.onrender.com' : '')).replace(/\/+$/, '');

/** Render's free plan sleeps when idle, so the first request can take close to a minute. */
export const REQUEST_TIMEOUT_MS = 70_000;
/** Uploads of big videos on a phone connection need longer. */
export const UPLOAD_TIMEOUT_MS = 5 * 60_000;

// Cloudinary's free plan takes photos up to 10 MB and video / audio up to 100 MB.
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Why this file can't be uploaded, or null when it can. */
export function uploadProblem(file: Blob): string | null {
  const image = file.type.startsWith('image/');
  const limit = image ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
  if (file.size <= limit) return null;
  return `${image ? 'Photos' : 'Video and audio files'} can be up to ${limit / 1024 / 1024} MB.`;
}