import { imageSize } from 'image-size';
import { parseOg, publishedUrl, validateOg, type ImageCheck } from './og-inspector';
export async function fetchPublished(input: string, limit: number, accept: string, fetcher: typeof fetch = fetch) {
  let url = publishedUrl(input);
  const signal = AbortSignal.timeout(12000);
  for (let hop = 0; hop <= 4; hop++) {
    const response = await fetcher(url.href, { redirect: 'manual', signal, cache: 'no-store', headers: { Accept: accept, 'User-Agent': 'RUS-EdX-Metadata-Inspector/1.0' } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (!location) throw new Error('invalid_redirect');
      url = publishedUrl(new URL(location, url).href);
      continue;
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('empty_response');
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) throw new Error('response_too_large');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => undefined); }
    const body = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
    return { url: url.href, status: response.status, headers: response.headers, body };
  }
  throw new Error('too_many_redirects');
}
export async function inspectPublished(input: string, fetcher: typeof fetch = fetch) {
  const page = await fetchPublished(input, 2 * 1024 * 1024, 'text/html', fetcher);
  if (!(page.headers.get('content-type') || '').includes('text/html')) throw new Error('not_html');
  const metadata = parseOg(new TextDecoder().decode(page.body));
  let image: ImageCheck | null = null;
  if (metadata.image) {
    image = { url: '', ok: false, status: 0, bytes: 0, width: 0, height: 0, type: '' };
    try {
      const imageUrl = publishedUrl(metadata.image);
      const result = await fetchPublished(imageUrl.href, 5 * 1024 * 1024, 'image/*', fetcher);
      const type = result.headers.get('content-type') || '';
      const size = type.startsWith('image/') ? imageSize(result.body) : { width: 0, height: 0 };
      image = { url: result.url, ok: result.status === 200 && type.startsWith('image/') && size.width > 0 && size.height > 0, status: result.status, bytes: result.body.length, width: size.width, height: size.height, type };
    } catch { image.error = 'image_check_failed'; }
  }
  return { requestedUrl: publishedUrl(input).href, finalUrl: page.url, status: page.status, checkedAt: new Date().toISOString(), metadata, image, issues: validateOg(metadata, page.url, image, page.status, page.headers.get('x-robots-tag') || '') };
}
