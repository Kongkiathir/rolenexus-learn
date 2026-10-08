import type { Locale } from "@/lib/i18n";
import type { Database } from "@/integrations/supabase/types";

export type GradebookRow = Database["public"]["Tables"]["gradebooks"]["Row"];

export interface GbCtx {
  runId: string;
  courseId: string;
  gb: GradebookRow | null;
  status: string;
  uid: string;
  isStaff: boolean;
  isCertifier: boolean;
  editable: boolean;
  th: boolean;
  locale: Locale;
  refresh: () => Promise<unknown>;
}

export interface PreviewRow { user_id: string; email: string | null; name: string | null; total: number; z: number | null; letter: string | null; missing: string[] }
export interface Preview {
  rows: PreviewRow[];
  errors: string[];
  weight_total: number;
  stats: { n: number; mean: number | null; sd: number | null };
  distribution: Record<string, number>;
  mode: string;
  scale_type: string;
}
