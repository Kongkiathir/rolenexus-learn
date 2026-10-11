import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { FOCUS_CLASSES, thumbnailFocus } from '@/lib/course-thumbnail-rules';
export function CourseThumbnail({ url, title, focus, className = '' }: { url?: string | null | undefined; title: string; focus?: string | null | undefined; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <div className={`relative aspect-video min-w-0 shrink-0 overflow-hidden bg-muted ${className}`}>
    {url && failedUrl !== url ? <img src={url} alt={title} width={1280} height={720} loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full object-cover ${FOCUS_CLASSES[thumbnailFocus(focus)]}`} onError={() => setFailedUrl(url)} /> : <div className="absolute inset-0 flex items-center justify-center text-muted-foreground"><ImageOff className="h-8 w-8" aria-label={title} /></div>}
  </div>;
}