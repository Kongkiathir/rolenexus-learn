// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
import { uploadCourseThumbnail } from '@/lib/course-thumbnail.functions';

type Context = { userId: string; supabase: { from: ReturnType<typeof vi.fn>; storage: { from: ReturnType<typeof vi.fn> } } };
const handler = uploadCourseThumbnail as unknown as (args: { data: File; context: Context }) => Promise<{ url: string }>;
function fixture(roles: string[], fail = false) {
  const roleRead = vi.fn().mockResolvedValue({ data: roles.map(role => ({ role })), error: fail ? new Error('read_denied') : null });
  const upload = vi.fn().mockResolvedValue({ error: null });
  const storage = vi.fn().mockReturnValue({ upload, getPublicUrl: () => ({ data: { publicUrl: 'https://example.invalid/storage/v1/object/public/course-thumbnails/test.png' } }) });
  const context: Context = { userId: '11111111-0000-0000-0000-000000000001', supabase: { from: vi.fn().mockReturnValue({ select: () => ({ eq: roleRead }) }), storage: { from: storage } } };
  const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
  return { context, storage, upload, file: new File([bytes], 'cover.png', { type: 'image/png' }) };
}
describe('course thumbnail upload server handler', () => {
  it.each([{ roles: ['learner'] }, { roles: ['observer'] }, { roles: [] }])('rejects non-manager roles $roles before writing storage', async ({ roles }) => {
    const f = fixture(roles);
    await expect(handler({ data: f.file, context: f.context })).rejects.toThrow('forbidden');
    expect(f.storage).not.toHaveBeenCalled(); expect(f.upload).not.toHaveBeenCalled();
  });
  it('fails closed when server role lookup fails', async () => {
    const f = fixture(['admin'], true);
    await expect(handler({ data: f.file, context: f.context })).rejects.toThrow('forbidden');
    expect(f.upload).not.toHaveBeenCalled();
  });
  it.each(['admin', 'faculty_admin', 'instructor'])('allows %s and uses the authenticated owner folder', async role => {
    const f = fixture([role]); await handler({ data: f.file, context: f.context });
    expect(f.upload).toHaveBeenCalledOnce();
    expect(f.upload.mock.calls[0]?.[0]).toMatch(new RegExp(`^${f.context.userId}/[0-9a-f-]{36}\\.png$`));
    expect(f.upload.mock.calls[0]?.[2]).toEqual({ contentType: 'image/png', upsert: false });
  });
  it('propagates storage permission denial without returning an image URL', async () => {
    const f = fixture(['instructor']); f.upload.mockResolvedValue({ error: new Error('RLS denied') });
    await expect(handler({ data: f.file, context: f.context })).rejects.toThrow('image_upload_failed');
  });
});