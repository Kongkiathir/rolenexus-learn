// Display aliases only; persisted identifiers and integration contracts remain unchanged.
export function platformLabel(value: string, locale: "th" | "en" = "th") {
  return value.replace(/open[\s_-]*edx/gi, locale === "th" ? "ระบบการเรียนรู้" : "Learning platform");
}