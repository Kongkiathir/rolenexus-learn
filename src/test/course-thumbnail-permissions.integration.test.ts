// @vitest-environment node
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';

const url = process.env['SUPABASE_URL'];
const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
const service = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const enabled = Boolean(url && key && service);
function client(k: string) {
  if (!url) throw new Error('missing_test_configuration');
  return createClient(url, k, { auth: { persistSession: false, autoRefreshToken: false }, global: {
    fetch: (input, init) => { const h = new Headers(init?.headers); if (k.startsWith('sb_') && h.get('Authorization') === `Bearer ${k}`) h.delete('Authorization'); h.set('apikey', k); return fetch(input, { ...init, headers: h }); },
  } });
}
describe.skipIf(!enabled)('cover permissions (live server enforcement)', () => {
  let admin: SupabaseClient;
  let anonymous: SupabaseClient;
  const users = new Map<string, { id: string; client: SupabaseClient }>();
  const courses: string[] = [];
  const files: string[] = [];
  const original = '/__l5e/assets-v1/6053d058-7c13-46d8-94a3-aebb208f1d05/assessment.jpg';
  const replacement = '/__l5e/assets-v1/97ccaf41-a888-4521-b09a-0ab515fb1903/marketing.jpg';
  const eng = '11111111-0000-0000-0000-000000000001';
  const bus = '11111111-0000-0000-0000-000000000002';
  function actor(name: string) { const found = users.get(name); if (!found) throw new Error('missing_fixture'); return found; }
  function course(index: number) { const id = courses[index]; if (!id) throw new Error('missing_course_fixture'); return id; }
  beforeAll(async () => {
    if (!service || !key) throw new Error('missing_test_configuration');
    admin = client(service); anonymous = client(key);
    const tag = crypto.randomUUID().slice(0, 8).toUpperCase();
    for (const [i, faculty_id] of [eng, bus].entries()) {
      const row = await admin.from('courses').insert({ faculty_id, code: `TCOVER-${tag}-${i}`, title_th: 'DEMO ทดสอบสิทธิ์ภาพ', title_en: 'DEMO cover permissions', is_demo: true, thumbnail_url: original }).select('id').single();
      if (row.error || !row.data) throw new Error('course_fixture_failed'); courses.push(row.data.id);
    }
    for (const [name, role, faculty_id, course_id, status] of [
      ['root', 'admin', null, null, 'active'], ['faculty', 'faculty_admin', eng, null, 'active'],
      ['instructor', 'instructor', null, course(0), 'active'], ['other_instructor', 'instructor', null, course(1), 'active'],
      ['learner', 'learner', null, course(0), 'active'], ['observer', 'observer', null, course(0), 'active'],
      ['unassigned', null, null, null, 'active'], ['pending', 'instructor', null, course(0), 'pending'],
      ['suspended', 'instructor', null, course(0), 'suspended'],
    ] as const) {
      const password = `Test-${crypto.randomUUID()}`;
      const email = `test-cover-${name}-${tag.toLowerCase()}@test.invalid`;
      const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (made.error || !made.data.user) throw new Error('user_fixture_failed');
      const id = made.data.user.id; const signed = client(key); users.set(name, { id, client: signed });
      const profile = await admin.from('profiles').update({ status, is_demo: true }).eq('id', id);
      if (profile.error) throw new Error('profile_fixture_failed');
      const cleared = await admin.from('user_roles').delete().eq('user_id', id); if (cleared.error) throw cleared.error;
      if (role) { const assigned = await admin.from('user_roles').insert({ user_id: id, role, faculty_id, course_id }); if (assigned.error) throw assigned.error; }
      const login = await signed.auth.signInWithPassword({ email, password }); if (login.error) throw new Error('sign_in_fixture_failed');
    }
  }, 120_000);
  afterAll(async () => {
    if (!admin) return;
    if (files.length) { const removed = await admin.storage.from('course-thumbnails').remove(files); expect(removed.error).toBeNull(); }
    for (const id of courses) { const removed = await admin.from('courses').delete().eq('id', id); expect(removed.error).toBeNull(); }
    for (const user of users.values()) { const removed = await admin.auth.admin.deleteUser(user.id); expect(removed.error).toBeNull(); }
  }, 120_000);

  it('persists descriptions and rejects oversized descriptions on the server', async () => {
    const write = await actor('instructor').client.from('courses').update({ thumbnail_alt: 'ผู้เรียนประกอบวงจรไฟฟ้า' }).eq('id', course(0)).select('thumbnail_alt').single();
    expect(write.error).toBeNull(); expect(write.data?.thumbnail_alt).toBe('ผู้เรียนประกอบวงจรไฟฟ้า');
    const read = await actor('instructor').client.from('courses').select('thumbnail_alt').eq('id', course(0)).single();
    expect(read.data?.thumbnail_alt).toBe('ผู้เรียนประกอบวงจรไฟฟ้า');
    const invalid = await actor('instructor').client.from('courses').update({ thumbnail_alt: 'ก'.repeat(501) }).eq('id', course(0));
    expect(invalid.error?.code).toBe('23514');
  });
  it.each(['learner','observer','unassigned','pending','suspended','other_instructor'])('%s cannot change descriptions through the direct API', async name => {
    const write = await actor(name).client.from('courses').update({ thumbnail_alt: 'Unauthorized' }).eq('id', course(0)).select('id');
    expect(write.data ?? []).toEqual([]);
    const read = await admin.from('courses').select('thumbnail_alt').eq('id', course(0)).single();
    expect(read.data?.thumbnail_alt).toBe('ผู้เรียนประกอบวงจรไฟฟ้า');
  });
  it('stores all nine focus positions and rejects invalid values on the server', async () => {
    for (const thumbnail_focus of ['top-left','top','top-right','left','center','right','bottom-left','bottom','bottom-right']) {
      const write = await actor('instructor').client.from('courses').update({ thumbnail_focus }).eq('id', course(0)).select('thumbnail_focus').single();
      expect(write.error).toBeNull(); expect(write.data?.thumbnail_focus).toBe(thumbnail_focus);
      const read = await actor('instructor').client.from('courses').select('thumbnail_focus').eq('id', course(0)).single();
      expect(read.data?.thumbnail_focus).toBe(thumbnail_focus);
    }
    const invalid = await actor('instructor').client.from('courses').update({ thumbnail_focus: 'invalid' }).eq('id', course(0));
    expect(invalid.error?.code).toBe('23514');
    const reset = await admin.from('courses').update({ thumbnail_focus: 'center' }).eq('id', course(0)); expect(reset.error).toBeNull();
  });
  it.each(['learner','observer','unassigned','pending','suspended','other_instructor'])('%s cannot change focus through the direct API', async name => {
    const write = await actor(name).client.from('courses').update({ thumbnail_focus: 'bottom' }).eq('id', course(0)).select('id');
    expect(write.data ?? []).toEqual([]);
    const read = await admin.from('courses').select('thumbnail_focus').eq('id', course(0)).single(); expect(read.data?.thumbnail_focus).toBe('center');
  });
  it.each(['root', 'faculty', 'instructor'])('%s can upload an image to their own storage folder', async name => {
    const user = actor(name); const path = `${user.id}/${crypto.randomUUID()}.png`; files.push(path);
    const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
    const result = await user.client.storage.from('course-thumbnails').upload(path, bytes, { contentType: 'image/png' });
    expect(result.error).toBeNull(); expect(result.data?.path).toBe(path);
  });
  it.each(['learner', 'observer', 'unassigned', 'pending', 'suspended'])('%s cannot upload even with a valid own-folder path', async name => {
    const user = actor(name); const path = `${user.id}/${crypto.randomUUID()}.png`; files.push(path);
    const result = await user.client.storage.from('course-thumbnails').upload(path, new Uint8Array([1,2,3]), { contentType: 'image/png' });
    expect(result.error).not.toBeNull(); expect(result.data).toBeNull();
  });
  it('anonymous upload is denied', async () => {
    const path = `${actor('root').id}/${crypto.randomUUID()}.png`; files.push(path);
    const result = await anonymous.storage.from('course-thumbnails').upload(path, new Uint8Array([1]), { contentType: 'image/png' });
    expect(result.error).not.toBeNull();
  });
  it('an instructor cannot upload into another user folder', async () => {
    const path = `${actor('root').id}/${crypto.randomUUID()}.png`; files.push(path);
    const result = await actor('instructor').client.storage.from('course-thumbnails').upload(path, new Uint8Array([1]), { contentType: 'image/png' });
    expect(result.error).not.toBeNull();
  });
  it.each(['root', 'faculty', 'instructor'])('%s can replace and remove a managed course cover', async name => {
    for (const thumbnail_url of [replacement, null, original]) {
      const write = await actor(name).client.from('courses').update({ thumbnail_url }).eq('id', course(0)).select('id, thumbnail_url');
      expect(write.error).toBeNull(); expect(write.data).toEqual([{ id: course(0), thumbnail_url }]);
      const read = await admin.from('courses').select('thumbnail_url').eq('id', course(0)).single();
      expect(read.error).toBeNull(); expect(read.data?.thumbnail_url).toBe(thumbnail_url);
    }
  });
  it.each(['learner', 'observer', 'unassigned', 'pending', 'suspended', 'other_instructor'])('%s cannot replace or remove an unmanaged cover through the direct API', async name => {
    for (const thumbnail_url of [replacement, null]) {
      const write = await actor(name).client.from('courses').update({ thumbnail_url }).eq('id', course(0)).select('id');
      expect(write.data ?? []).toEqual([]);
      const read = await admin.from('courses').select('thumbnail_url').eq('id', course(0)).single();
      expect(read.error).toBeNull(); expect(read.data?.thumbnail_url).toBe(original);
    }
  });
  it('faculty admin cannot change a cover in another faculty', async () => {
    const write = await actor('faculty').client.from('courses').update({ thumbnail_url: replacement }).eq('id', course(1)).select('id');
    expect(write.data ?? []).toEqual([]);
    const read = await admin.from('courses').select('thumbnail_url').eq('id', course(1)).single();
    expect(read.data?.thumbnail_url).toBe(original);
  });
  it('anonymous cannot change a course cover', async () => {
    const write = await anonymous.from('courses').update({ thumbnail_url: replacement }).eq('id', course(0)).select('id');
    expect(write.data ?? []).toEqual([]);
    const read = await admin.from('courses').select('thumbnail_url').eq('id', course(0)).single(); expect(read.data?.thumbnail_url).toBe(original);
  });
});