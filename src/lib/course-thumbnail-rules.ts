import { z } from 'zod';
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
export const thumbnailUrlSchema = z.string().max(2048).refine(value => /^\/__l5e\/assets-v1\/[0-9a-f-]+\/[^\s]+\.(jpg|png|webp)$/.test(value) || /^https:\/\/[^/\s@]+\/storage\/v1\/object\/public\/course-thumbnails\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(value), 'invalid_thumbnail_url');
export function checkThumbnail(file: { type: string; size: number }) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'image_type';
  if (file.size <= 0 || file.size > MAX_THUMBNAIL_BYTES) return 'image_size';
  return null;
}