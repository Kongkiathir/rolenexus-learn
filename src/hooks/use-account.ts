import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MyRole {
  id: string;
  role: "admin" | "instructor" | "learner" | "observer" | "faculty_admin";
  faculty_id: string | null;
  course_id: string | null;
}

/** UI convenience only. Every protected read/write is enforced by database policies and server checks. */
export function useAccount() {
  return useQuery({
    queryKey: ["account"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const [{ data: profile, error: pe }, { data: roles, error: re }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
        supabase.from("user_roles").select("id, role, faculty_id, course_id").eq("user_id", u.user.id),
      ]);
      if (pe || re) throw pe ?? re;
      return {
        user: u.user,
        profile,
        roles: (roles ?? []) as MyRole[],
        isAdmin: (roles ?? []).some((r) => r.role === "admin"),
        canManage: (roles ?? []).some((r) => r.role === "admin" || r.role === "faculty_admin"),
      };
    },
  });
}
