import { cleanup, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { VideoPlayer } from '@/components/VideoPlayer';

const hls = vi.hoisted(() => ({ instances: [] as Array<{ destroy: ReturnType<typeof vi.fn>; attachMedia: ReturnType<typeof vi.fn>; loadSource: ReturnType<typeof vi.fn> }> }));
vi.mock('hls.js', () => ({ default: class {
  static isSupported() { return true; }
  static Events = { ERROR: 'error' };
  destroy = vi.fn(); attachMedia = vi.fn(); loadSource = vi.fn(); on = vi.fn();
  constructor() { hls.instances.push(this); }
} }));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ locale: 'th' }), friendlyError: String }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/use-account', () => ({ useAccount: () => ({ data: null }) }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => ({ middleware() { return this; }, inputValidator() { return this; }, handler(fn: unknown) { return fn; } }) }));
afterEach(() => { cleanup(); hls.instances.length = 0; });

it('attaches the DLTV stream and destroys its player on unmount', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  const src = 'https://cdn-vod.dltv.ac.th/vod/upload/data/videos/26/video_67175-v-202307141405.mp4/master.m3u8';
  const view = render(<QueryClientProvider client={client}><VideoPlayer lessonId="dltv" src={src} isHls readOnly onEnded={() => {}} /></QueryClientProvider>);
  await waitFor(() => expect(hls.instances).toHaveLength(1));
  const instance = hls.instances[0];
  expect(instance?.loadSource).toHaveBeenCalledWith(src);
  expect(instance?.attachMedia).toHaveBeenCalledWith(view.container.querySelector('video'));
  view.unmount();
  expect(instance?.destroy).toHaveBeenCalledOnce();
});