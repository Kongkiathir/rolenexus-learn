import { z } from 'zod';
export const thumbnailAltSchema = z.string().trim().max(500).default('');
export function thumbnailAlt(value: string | null | undefined, title: string) { return value?.trim() || title; }
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
export const THUMBNAIL_FOCUS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const;
export const thumbnailFocusSchema = z.enum(THUMBNAIL_FOCUS);
export type ThumbnailFocus = z.infer<typeof thumbnailFocusSchema>;
export function thumbnailFocus(value?: string | null): ThumbnailFocus {
  const parsed = thumbnailFocusSchema.safeParse(value);
  return parsed.success ? parsed.data : 'center';
}
export const FOCUS_CLASSES: Record<ThumbnailFocus, string> = {
  'top-left': 'object-top-left', top: 'object-top', 'top-right': 'object-top-right',
  left: 'object-left', center: 'object-center', right: 'object-right',
  'bottom-left': 'object-bottom-left', bottom: 'object-bottom', 'bottom-right': 'object-bottom-right',
};
export const thumbnailUrlSchema = z.string().max(2048).refine(value => /^\/__l5e\/assets-v1\/[0-9a-f-]+\/[^\s]+\.(jpg|png|webp)$/.test(value) || /^https:\/\/[^/\s@]+\/storage\/v1\/object\/public\/course-thumbnails\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(value), 'invalid_thumbnail_url');
export function checkThumbnail(file: { type: string; size: number }) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'image_type';
  if (file.size <= 0 || file.size > MAX_THUMBNAIL_BYTES) return 'image_size';
  return null;
}