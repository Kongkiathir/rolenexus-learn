CREATE TABLE public.video_lesson_progress (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
 position_seconds numeric NOT NULL DEFAULT 0,
 duration_seconds numeric NOT NULL DEFAULT 0,
 watched_ranges int4multirange NOT NULL DEFAULT '{}'::int4multirange,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, lesson_id)
);
GRANT SELECT ON public.video_lesson_progress TO authenticated;
GRANT ALL ON public.video_lesson_progress TO service_role;
ALTER TABLE public.video_lesson_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY video_progress_own_read ON public.video_lesson_progress FOR SELECT TO authenticated USING (user_id = auth.uid() AND public.can_view_lesson(auth.uid(), lesson_id));
CREATE TRIGGER video_progress_audit AFTER INSERT OR UPDATE OR DELETE ON public.video_lesson_progress FOR EACH ROW EXECUTE FUNCTION public.audit_test_mutation();
CREATE FUNCTION public.video_progress_state(_lesson uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.video_lesson_progress; ranges jsonb; watched int;
BEGIN
 IF NOT public.can_view_lesson(auth.uid(), _lesson) THEN RAISE EXCEPTION 'forbidden' USING errcode = '42501'; END IF;
 SELECT * INTO p FROM public.video_lesson_progress WHERE user_id = auth.uid() AND lesson_id = _lesson;
 SELECT coalesce(jsonb_agg(jsonb_build_array(lower(r),upper(r)) ORDER BY lower(r)), '[]'::jsonb), coalesce(sum(upper(r)-lower(r)),0) INTO ranges, watched FROM unnest(p.watched_ranges) r;
 RETURN jsonb_build_object('position',coalesce(p.position_seconds,0),'duration',coalesce(p.duration_seconds,0),'ranges',ranges,'percent',CASE WHEN p.duration_seconds >= 1 THEN least(100, round(watched*100.0/floor(p.duration_seconds),1)) ELSE 0 END);
END $$;
CREATE FUNCTION public.save_video_progress(_lesson uuid, _position numeric, _duration numeric, _ranges jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE existing int4multirange; incoming int4multirange; merged int4multirange; pair jsonb;
BEGIN
 IF NOT public.can_view_lesson(auth.uid(), _lesson) OR public.is_observer_only(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING errcode = '42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lessons WHERE id = _lesson AND kind = 'video' AND status = 'published') THEN RAISE EXCEPTION 'invalid_video_lesson' USING errcode = '22023'; END IF;
 IF _position IS NULL OR _duration IS NULL OR _position::text IN ('NaN','Infinity','-Infinity') OR _duration::text IN ('NaN','Infinity','-Infinity') OR _duration < 1 OR _duration > 86400 OR _position < 0 OR _position > _duration THEN RAISE EXCEPTION 'invalid_video_time' USING errcode = '22023'; END IF;
 IF _ranges IS NULL OR jsonb_typeof(_ranges) <> 'array' THEN RAISE EXCEPTION 'invalid_ranges' USING errcode = '22023'; END IF;
 IF jsonb_array_length(_ranges) > 2000 THEN RAISE EXCEPTION 'too_many_ranges' USING errcode = '22023'; END IF;
 FOR pair IN SELECT value FROM jsonb_array_elements(_ranges) LOOP
  IF jsonb_typeof(pair) <> 'array' OR jsonb_array_length(pair) <> 2 THEN RAISE EXCEPTION 'invalid_range' USING errcode = '22023'; END IF;
  IF jsonb_typeof(pair->0) <> 'number' OR jsonb_typeof(pair->1) <> 'number' OR (pair->>0)::numeric <> trunc((pair->>0)::numeric) OR (pair->>1)::numeric <> trunc((pair->>1)::numeric) OR (pair->>0)::numeric < 0 OR (pair->>1)::numeric <= (pair->>0)::numeric OR (pair->>1)::numeric > floor(_duration) THEN RAISE EXCEPTION 'invalid_range' USING errcode = '22023'; END IF;
 END LOOP;
 INSERT INTO public.video_lesson_progress(user_id,lesson_id) VALUES(auth.uid(),_lesson) ON CONFLICT DO NOTHING;
 SELECT watched_ranges INTO existing FROM public.video_lesson_progress WHERE user_id=auth.uid() AND lesson_id=_lesson FOR UPDATE;
 SELECT coalesce(range_agg(int4range((value->>0)::int,(value->>1)::int,'[)')), '{}'::int4multirange) INTO incoming FROM jsonb_array_elements(_ranges);
 merged := (existing + incoming) * int4multirange(int4range(0,floor(_duration)::int,'[)'));
 UPDATE public.video_lesson_progress SET position_seconds = _position, duration_seconds = _duration, watched_ranges = merged, updated_at = now() WHERE user_id=auth.uid() AND lesson_id=_lesson;
 RETURN public.video_progress_state(_lesson);
END $$;
REVOKE ALL ON FUNCTION public.video_progress_state(uuid), public.save_video_progress(uuid,numeric,numeric,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.video_progress_state(uuid), public.save_video_progress(uuid,numeric,numeric,jsonb) TO authenticated, service_role;