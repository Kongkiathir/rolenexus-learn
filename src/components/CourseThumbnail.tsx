import { useState } from 'react';
import { ImageOff } from 'lucide-react';
export function CourseThumbnail({ url, title, className = '' }: { url?: string | null | undefined; title: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <div className={`aspect-video overflow-hidden bg-muted ${className}`}>
    {url && failedUrl !== url ? <img src={url} alt={title} width={1280} height={720} loading="lazy" className="h-full w-full object-cover" onError={() => setFailedUrl(url)} /> : <div className="flex h-full items-center justify-center text-muted-foreground"><ImageOff className="h-8 w-8" aria-label={title} /></div>}
  </div>;
}