import { describe, expect, it, vi } from 'vitest';
import { parseOg, publishedUrl, validateOg, type ImageCheck } from '@/lib/og-inspector';
import { fetchPublished, inspectPublished } from '@/lib/og-fetch.server';
const url = 'https://rus-edx.site/';
const html = `<html><head><title>RUS-EdX &amp; RUS</title><meta name="description" content="เรียนรู้"><meta property="og:title" content="RUS-EdX"><meta property="og:description" content="เรียนรู้"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta property="og:image" content="${url}share.png"><meta property="og:image:alt" content="ผู้เรียน"><meta name="twitter:image" content="${url}share.png"><meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${url}"></head><body><meta property="og:title" content="untrusted body"></body></html>`;
const image: ImageCheck = { url: `${url}share.png`, ok: true, status: 200, type: 'image/png', bytes: 200000, width: 1200, height: 630 };
describe('published metadata checks', () => {
  it('reads head metadata, decodes entities and ignores body tags', () => {
    const meta = parseOg(html);
    expect(meta.title).toBe('RUS-EdX & RUS');
    expect(meta.ogTitle).toBe('RUS-EdX');
    expect(validateOg(meta, url, image)).toEqual([]);
  });
  it('flags missing title, description, URL and image', () => {
    const issues = validateOg(parseOg('<html><head></head></html>'), url, null);
    for (const key of ['title', 'description', 'og:url', 'og:image']) expect(issues.some(i => i.level === 'error' && i.en === `Missing ${key}.`)).toBe(true);
  });
  it('flags duplicate images and mismatched canonical', () => {
    const meta = parseOg(html.replace('</head>', '<meta property="og:image" content="https://rus-edx.site/other.png"></head>'));
    meta.canonical = 'https://rus-edx.site/catalog';
    const issues = validateOg(meta, url, image);
    expect(issues.some(i => i.en.startsWith('Duplicate og:image'))).toBe(true);
    expect(issues.some(i => i.level === 'error' && i.en.startsWith('canonical'))).toBe(true);
  });
  it('rejects relative image URLs and reports unreadable images', () => {
    const meta = parseOg(html); meta.image = '/share.png';
    const issues = validateOg(meta, url, { ...image, ok: false });
    expect(issues.filter(i => i.level === 'error')).toHaveLength(2);
  });
  it('warns about actual dimensions and large image bytes', () => {
    const issues = validateOg(parseOg(html), url, { ...image, width: 1920, height: 1288, bytes: 2000000 });
    expect(issues.some(i => i.en.includes('1200×630'))).toBe(true);
    expect(issues.some(i => i.en.includes('1 MB'))).toBe(true);
  });
  it.each(['http://rus-edx.site/', 'https://rus-edx.site.evil.invalid/', 'https://localhost/', 'https://127.0.0.1/', 'https://user:pass@rus-edx.site/', 'https://rus-edx.site:8080/', 'https://rus-edx.site/#about'])('rejects unsafe URL %s', input => expect(() => publishedUrl(input)).toThrow());
  it('blocks redirect outside project and never forwards credentials', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 302, headers: { location: 'https://127.0.0.1/' } }));
    await expect(fetchPublished(url, 1024, 'text/html', fetcher)).rejects.toThrow('project_url_only');
    expect(fetcher).toHaveBeenCalledTimes(1);
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.has('Authorization')).toBe(false);
    expect(headers.has('Cookie')).toBe(false);
  });
  it('bounds response bytes', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('too large'));
    await expect(fetchPublished(url, 3, 'text/html', fetcher)).rejects.toThrow('response_too_large');
  });
  it('reads published title without inventing missing images', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('<html><head><title>Published RUS-EdX</title></head></html>', { headers: { 'content-type': 'text/html' } }));
    const result = await inspectPublished(url, fetcher);
    expect(result.metadata.title).toBe('Published RUS-EdX');
    expect(result.image).toBeNull();
    expect(result.issues.some(i => i.en === 'Missing og:image.')).toBe(true);
  });
});