import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { checkThumbnail } from './course-thumbnail-rules';
export const uploadCourseThumbnail = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error('image_type');
    const file = data.get('file');
    if (!(file instanceof File)) throw new Error('image_type');
    const issue = checkThumbnail(file); if (issue) throw new Error(issue);
    return file;
  })
  .handler(async ({ data: file, context }) => {
    const { data: roles, error } = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
    if (error || !roles?.some(r => ['admin', 'faculty_admin', 'instructor'].includes(r.role))) throw new Error('forbidden');
    const { imageSize } = await import('image-size');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let kind: string | undefined;
    try { const image = imageSize(bytes); if (image.width && image.height) kind = image.type; } catch { throw new Error('image_type'); }
    const ext = kind === 'jpg' ? 'jpg' : kind === 'png' ? 'png' : kind === 'webp' ? 'webp' : null;
    if (!ext || file.type !== (ext === 'jpg' ? 'image/jpeg' : `image/${ext}`)) throw new Error('image_type');
    const path = `${context.userId}/${crypto.randomUUID()}.${ext}`;
    const bucket = context.supabase.storage.from('course-thumbnails');
    const result = await bucket.upload(path, bytes, { contentType: file.type, upsert: false });
    if (result.error) throw new Error('image_upload_failed');
    return { url: bucket.getPublicUrl(path).data.publicUrl };
  });