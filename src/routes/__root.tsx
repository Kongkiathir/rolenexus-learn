import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { I18nProvider } from "@/lib/i18n";
import { AppHeader } from "@/components/AppHeader";
import { BRAND } from "@/lib/brand";
import { registerPwa } from "@/lib/pwa-register";
import { captureTestSignIns } from "@/lib/audit.functions";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">ไม่พบหน้าที่ต้องการ</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          หน้านี้อาจถูกย้ายหรือไม่มีอยู่ในระบบ · Page not found
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            กลับหน้าแรก
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          ไม่สามารถโหลดหน้านี้ได้
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          ระบบขัดข้องชั่วคราว โปรดลองใหม่อีกครั้ง · Something went wrong.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            ลองใหม่
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            กลับหน้าแรก
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#D4A017" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "RUS-EdX" },
      { title: "RUS-EdX — มทร.สุวรรณภูมิ" },
      { name: "description", content: "พอร์ทัลการเรียนรู้ออนไลน์ของมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ" },
      { property: "og:title", content: "RUS-EdX — มทร.สุวรรณภูมิ" },
      { property: "og:description", content: "พอร์ทัลการเรียนรู้ออนไลน์ของ มทร.สุวรรณภูมิ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/png", sizes: "64x64", href: "/favicon-rus-v2.png" },
      { rel: "shortcut icon", href: "/favicon.ico" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&family=Noto+Sans+Thai:wght@400;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="th">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "MFA_CHALLENGE_VERIFIED")) {
        // Exit Auth's callback lock before the bearer attacher reads the session.
        setTimeout(() => { void captureTestSignIns().catch(() => { /* retried when audit is opened */ }); }, 0);
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED" && event !== "MFA_CHALLENGE_VERIFIED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  useEffect(() => { void registerPwa(); }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AppHeader />
        <main className="min-h-[calc(100vh-4rem)]">
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
        </main>
        <SiteFooter />
        <Toaster richColors position="top-center" />
      </I18nProvider>
    </QueryClientProvider>
  );
}

function SiteFooter() {
  return (
    <footer className="mt-12 bg-nav text-nav-foreground print:hidden">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center">
        <span className="shrink-0 rounded-md bg-card p-1.5"><img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={24} height={43} className="h-10 w-auto object-contain" /></span>
        <div className="text-sm leading-snug">
          <p className="font-semibold">{BRAND.nameTh}</p>
          <p className="opacity-80">{BRAND.nameEn}</p>
          <p className="mt-1 opacity-80">{BRAND.system} · {BRAND.systemTh}</p>
        </div>
        <div className="flex gap-4 text-sm sm:ml-auto">
          <Link to="/help" className="underline-offset-4 hover:underline">ศูนย์ช่วยเหลือ</Link>
          <a href={BRAND.website} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">rmutsb.ac.th</a>
        </div>
      </div>
    </footer>
  );
}
