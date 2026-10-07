import { Loader2, AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import type { IntegrationStatus } from "@/lib/integrations";
import { cn } from "@/lib/utils";

export function LoadingState({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" /> {label ?? t("loading")}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-10 text-center text-muted-foreground">
      <Inbox className="h-6 w-6" />
      <p>{message}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 py-8 text-center">
      <AlertTriangle className="h-6 w-6 text-destructive" />
      <p className="text-sm">{message ?? t("error_generic")}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge className={cn("border-warning bg-warning text-warning-foreground hover:bg-warning", className)}>DEMO</Badge>
  );
}

const statusStyle: Record<IntegrationStatus, string> = {
  demo: "bg-warning text-warning-foreground hover:bg-warning",
  sandbox: "bg-info text-info-foreground hover:bg-info",
  connected: "bg-primary text-primary-foreground hover:bg-primary",
  verified: "bg-success text-success-foreground hover:bg-success",
};

export function IntegrationBadge({ status }: { status: IntegrationStatus }) {
  return <Badge className={statusStyle[status]}>{status.toUpperCase()}</Badge>;
}
