import { useId, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n';
import { checkThumbnail } from '@/lib/course-thumbnail-rules';
import { uploadCourseThumbnail } from '@/lib/course-thumbnail.functions';
import { CourseThumbnail } from './CourseThumbnail';
export function CourseThumbnailInput({ value, onChange, onBusy, disabled = false }: { value?: string | null; onChange: (url: string | null) => void; onBusy?: (busy: boolean) => void; disabled?: boolean }) {
  const { locale } = useI18n(); const th = locale === 'th'; const id = useId();
  const upload = useServerFn(uploadCourseThumbnail);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function select(file: File) {
    setBusy(true); onBusy?.(true); setError(null);
    try {
      const issue = checkThumbnail(file); if (issue) throw new Error(issue);
      const data = new FormData(); data.set('file', file);
      const result = await upload({ data }); onChange(result.url);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(code === 'image_size' ? (th ? 'รูปภาพต้องไม่เกิน 5 MB และไม่ใช่ไฟล์ว่าง' : 'Image must be non-empty and up to 5 MB') : code === 'image_type' ? (th ? 'รองรับรูปภาพ JPG, PNG หรือ WebP เท่านั้น' : 'Use a JPG, PNG or WebP image') : (th ? 'อัปโหลดไม่สำเร็จ กรุณาลองใหม่หรือตรวจสอบสิทธิ์' : 'Upload failed. Retry or check permissions.'));
    } finally { setBusy(false); onBusy?.(false); }
  }
  return <div className="space-y-2">
    <Label htmlFor={id}>{th ? 'ภาพหน้าปกรายวิชา' : 'Course thumbnail'}</Label>
    {value && <CourseThumbnail url={value} title={th ? 'ภาพหน้าปกรายวิชา' : 'Course thumbnail'} className="rounded-md" />}
    <Input id={id} className="min-w-0 max-w-full" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || busy} onChange={e => { const f = e.target.files?.[0]; if (f) void select(f); e.target.value = ''; }} />
    {value && !disabled && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onChange(null)}>{th ? 'นำภาพออก' : 'Remove image'}</Button>}
    <p className="text-xs text-muted-foreground">{th ? 'JPG, PNG หรือ WebP ไม่เกิน 5 MB · แนะนำสัดส่วน 16:9 · ภาพนี้แสดงต่อผู้มีสิทธิ์ดูรายวิชา จึงไม่ควรมีข้อมูลส่วนบุคคล' : 'JPG, PNG or WebP up to 5 MB · Recommended 16:9 · Avoid personal information in public covers'}</p>
    {busy && <p role="status" className="text-sm text-muted-foreground">{th ? 'กำลังอัปโหลดภาพ…' : 'Uploading image…'}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}