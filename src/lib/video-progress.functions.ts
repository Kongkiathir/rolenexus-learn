import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type VideoProgressState = { position: number; duration: number; ranges: number[][]; percent: number };
const lesson = z.object({ lessonId: z.string().uuid() });
export const videoProgressInput = lesson.extend({
  position: z.number().finite().min(0),
  duration: z.number().finite().min(1).max(86400),
  ranges: z.array(z.tuple([z.number().int().min(0), z.number().int().min(1)])).max(2000),
}).superRefine((v, ctx) => {
  if (v.position > v.duration || v.ranges.some(([a, b]) => a >= b || b > Math.floor(v.duration)))
    ctx.addIssue({ code: "custom", message: "invalid_video_time" });
});

export const getVideoProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => lesson.parse(data))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("video_progress_state", { _lesson: data.lessonId });
    if (result.error) throw new Error(result.error.message);
    return result.data as unknown as VideoProgressState;
  });

export const saveVideoProgress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => videoProgressInput.parse(data))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("save_video_progress", {
      _lesson: data.lessonId, _position: data.position, _duration: data.duration, _ranges: data.ranges,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data as unknown as VideoProgressState;
  });