import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useI18n } from "@/lib/i18n";

export function AccessBadge({ access, price }: { access: "free" | "paid" | "restricted"; price?: number }) {
  const { locale } = useI18n();
  if (access === "free") return <Badge className="bg-success text-success-foreground hover:bg-success">{locale === "th" ? "ฟรี" : "Free"}</Badge>;
  if (access === "paid")
    return <Badge className="bg-accent text-accent-foreground hover:bg-accent">{locale === "th" ? `เสียเงิน ${price?.toLocaleString("th-TH")} บาท` : `Paid ฿${price?.toLocaleString()}`}</Badge>;
  return <Badge className="bg-info text-info-foreground hover:bg-info">{locale === "th" ? "จำกัดกลุ่ม" : "Restricted"}</Badge>;
}

export function KindLabel({ kind }: { kind: "curriculum" | "course_set" | "micro_module" }) {
  const { locale } = useI18n();
  const m = {
    curriculum: ["หลักสูตร", "Curriculum"],
    course_set: ["ชุดวิชา", "Course set"],
    micro_module: ["Micro Module", "Micro Module"],
  }[kind];
  return <Badge variant="outline">{locale === "th" ? m[0] : m[1]}</Badge>;
}

export function RequirementLabel({ r }: { r: "required" | "elective" }) {
  const { locale } = useI18n();
  return (
    <Badge variant={r === "required" ? "default" : "secondary"}>
      {r === "required" ? (locale === "th" ? "บังคับ" : "Required") : locale === "th" ? "เลือก" : "Elective"}
    </Badge>
  );
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <div className="space-y-1">
      {label && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{label}</span>
          <span>{value}%</span>
        </div>
      )}
      <Progress value={value} aria-label={label} />
    </div>
  );
}

export function FacultyMark({ color, logo, name }: { color: string; logo: string | null; name: string }) {
  return logo ? (
    <img src={logo} alt={name} className="h-8 w-8 rounded object-contain" />
  ) : (
    // Faculty brand color is data chosen by the faculty admin, applied inline by design.
    <span className="inline-block h-8 w-8 rounded" style={{ backgroundColor: color }} aria-label={name} />
  );
}
