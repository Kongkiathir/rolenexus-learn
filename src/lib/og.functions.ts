import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const inspectOg = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ url: z.string().trim().min(1).max(2048) }))
  .handler(async ({ data }) => {
    const { inspectPublished } = await import('./og-fetch.server');
    try { return await inspectPublished(data.url); }
    catch (error) {
      const allowed = ['invalid_url', 'project_url_only', 'fragment_url', 'invalid_redirect', 'empty_response', 'response_too_large', 'too_many_redirects', 'not_html'];
      const code = error instanceof Error ? error.message : '';
      throw new Error(allowed.includes(code) ? code : 'fetch_failed');
    }
  });
