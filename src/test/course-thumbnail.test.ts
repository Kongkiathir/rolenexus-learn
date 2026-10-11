import { describe, it, expect } from 'vitest';
import { checkThumbnail, thumbnailUrlSchema, MAX_THUMBNAIL_BYTES, thumbnailAltSchema, thumbnailAlt, thumbnailFocusSchema, thumbnailFocus, THUMBNAIL_FOCUS } from '@/lib/course-thumbnail-rules';
import { courseDefSchema } from '@/lib/validation';
describe('course thumbnail rules', () => {
  it('preserves a cover description and falls back to the course title when absent', () => {
    expect(thumbnailAlt('ผู้เรียนกำลังประกอบวงจร', 'วงจรไฟฟ้า')).toBe('ผู้เรียนกำลังประกอบวงจร');
    expect(thumbnailAlt(' ', 'วงจรไฟฟ้า')).toBe('วงจรไฟฟ้า');
    expect(thumbnailAltSchema.parse(' คำอธิบาย ')).toBe('คำอธิบาย');
    expect(thumbnailAltSchema.safeParse('ก'.repeat(501)).success).toBe(false);
  });
  it('accepts only nine predefined focus positions and defaults existing covers to center', () => {
    expect(THUMBNAIL_FOCUS).toHaveLength(9);
    for (const position of THUMBNAIL_FOCUS) expect(thumbnailFocusSchema.parse(position)).toBe(position);
    for (const position of ['invalid', '50% 50%', null, 100]) expect(thumbnailFocusSchema.safeParse(position).success).toBe(false);
    expect(thumbnailFocus(undefined)).toBe('center');
  });
  it('accepts supported non-empty images', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(checkThumbnail({ type, size: 100 })).toBeNull();
  });
  it('rejects empty, oversized and active formats', () => {
    expect(checkThumbnail({ type: 'image/jpeg', size: 0 })).toBe('image_size');
    expect(checkThumbnail({ type: 'image/png', size: MAX_THUMBNAIL_BYTES + 1 })).toBe('image_size');
    expect(checkThumbnail({ type: 'image/svg+xml', size: 100 })).toBe('image_type');
  });
  it('rejects unmanaged and script URLs', () => {
    for (const url of ['javascript:alert(1)', 'https://example.com/cover.jpg', '/cover.jpg']) expect(thumbnailUrlSchema.safeParse(url).success).toBe(false);
  });
  it('preserves covers in course definitions and remains optional', () => {
    const course = { faculty_id: '11111111-0000-0000-0000-000000000001', code: 'TEST', title_th: 'ทดสอบ', title_en: 'Test', credits: 3 };
    const url = '/__l5e/assets-v1/6053d058-7c13-46d8-94a3-aebb208f1d05/assessment.jpg';
    expect(courseDefSchema.parse({ ...course, thumbnail_url: url }).thumbnail_url).toBe(url);
    expect(courseDefSchema.safeParse(course).success).toBe(true);
    expect(courseDefSchema.parse({ ...course, thumbnail_url: null }).thumbnail_url).toBeNull();
  });
});