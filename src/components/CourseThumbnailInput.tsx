import { useEffect, useId, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n';
import { checkThumbnail, THUMBNAIL_FOCUS, thumbnailFocus, type ThumbnailFocus } from '@/lib/course-thumbnail-rules';
import { ArrowUpLeft, ArrowUp, ArrowUpRight, ArrowLeft, Crosshair, ArrowRight, ArrowDownLeft, ArrowDown, ArrowDownRight } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { uploadCourseThumbnail } from '@/lib/course-thumbnail.functions';
import { CourseThumbnail } from './CourseThumbnail';
const focusIcons = [ArrowUpLeft, ArrowUp, ArrowUpRight, ArrowLeft, Crosshair, ArrowRight, ArrowDownLeft, ArrowDown, ArrowDownRight];
const focusLabels = { th: ['บนซ้าย', 'บน', 'บนขวา', 'ซ้าย', 'กึ่งกลาง', 'ขวา', 'ล่างซ้าย', 'ล่าง', 'ล่างขวา'], en: ['Top left', 'Top', 'Top right', 'Left', 'Center', 'Right', 'Bottom left', 'Bottom', 'Bottom right'] };
export function CourseThumbnailInput({ value, alt, onAltChange, onAltSave, focus, onFocusChange, onChange, onBusy, disabled = false }: { value?: string | null; alt?: string | null; onAltChange?: (alt: string) => void; onAltSave?: (alt: string) => void; focus?: string | null; onFocusChange?: (focus: ThumbnailFocus) => void; onChange: (url: string | null) => void; onBusy?: (busy: boolean) => void; disabled?: boolean }) {
  const { locale } = useI18n(); const th = locale === 'th'; const id = useId();
  const [description, setDescription] = useState(alt ?? '');
  useEffect(() => { setDescription(alt ?? ''); }, [alt]);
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
    {value && <>
      <CourseThumbnail alt={description} url={value} focus={focus} title={th ? 'ภาพหน้าปกรายวิชา' : 'Course thumbnail'} className="rounded-md" />
      {onFocusChange && <fieldset disabled={disabled || busy} className="space-y-2">
        <legend className="text-sm font-medium">{th ? 'จุดโฟกัสภาพ' : 'Image focus'}</legend>
        <TooltipProvider><div className="grid w-fit grid-cols-3 gap-1" role="group" aria-label={th ? 'จุดโฟกัสภาพ' : 'Image focus'}>
          {THUMBNAIL_FOCUS.map((position, index) => { const Icon = focusIcons[index]; if (!Icon) return null; const label = focusLabels[locale][index] ?? position;
            return <Tooltip key={position}><TooltipTrigger asChild><Button type="button" variant={thumbnailFocus(focus) === position ? 'default' : 'outline'} size="icon" className="h-11 w-11" aria-label={label} aria-pressed={thumbnailFocus(focus) === position} disabled={disabled || busy} onClick={() => onFocusChange(position)}><Icon className="h-4 w-4" aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;
          })}
        </div></TooltipProvider>
      </fieldset>}
    </>}
    {(onAltChange || onAltSave) && <div className="space-y-2">
      <Label htmlFor={`${id}-alt`}>{th ? 'คำอธิบายภาพปก' : 'Cover description'}</Label>
      <Input id={`${id}-alt`} value={description} maxLength={500} disabled={disabled || busy} onChange={e => { setDescription(e.target.value); onAltChange?.(e.target.value); }} onBlur={() => { if (description !== (alt ?? '')) onAltSave?.(description); }} />
    </div>}
    <Input id={id} className="min-w-0 max-w-full" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || busy} onChange={e => { const f = e.target.files?.[0]; if (f) void select(f); e.target.value = ''; }} />
    {value && !disabled && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onChange(null)}>{th ? 'นำภาพออก' : 'Remove image'}</Button>}
    <p className="text-xs text-muted-foreground">{th ? 'JPG, PNG หรือ WebP ไม่เกิน 5 MB · แนะนำสัดส่วน 16:9 · ภาพนี้แสดงต่อผู้มีสิทธิ์ดูรายวิชา จึงไม่ควรมีข้อมูลส่วนบุคคล' : 'JPG, PNG or WebP up to 5 MB · Recommended 16:9 · Avoid personal information in public covers'}</p>
    {busy && <p role="status" className="text-sm text-muted-foreground">{th ? 'กำลังอัปโหลดภาพ…' : 'Uploading image…'}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}