ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_is_test boolean NOT NULL DEFAULT false;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_label text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS source_event_id text;
CREATE UNIQUE INDEX audit_source_event_unique ON public.audit_logs(source_event_id) WHERE source_event_id IS NOT NULL;
CREATE INDEX audit_test_actor_time ON public.audit_logs(actor_is_test, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.audit_safe_data(v jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE result jsonb; k text; x jsonb;
BEGIN
 IF v IS NULL THEN RETURN NULL; END IF;
 IF jsonb_typeof(v) = 'object' THEN
  result := '{}'::jsonb;
  FOR k,x IN SELECT * FROM jsonb_each(v) LOOP
   IF k ~* '(password|secret|token|authorization|cookie|answer_key|snapshot|embedding|api_key|private_key|correct)' OR k = 'key' THEN
    result := result || jsonb_build_object(k, '[REDACTED]');
   ELSE result := result || jsonb_build_object(k, public.audit_safe_data(x)); END IF;
  END LOOP;
  RETURN result;
 ELSIF jsonb_typeof(v) = 'array' THEN
  SELECT coalesce(jsonb_agg(public.audit_safe_data(value)), '[]'::jsonb) INTO result FROM jsonb_array_elements(v);
  RETURN result;
 END IF;
 RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.stamp_audit_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 SELECT p.is_demo, coalesce(nullif(p.full_name,''), p.email, p.id::text) INTO NEW.actor_is_test,NEW.actor_label FROM public.profiles p WHERE p.id=NEW.actor_id;
 NEW.actor_is_test := coalesce(NEW.actor_is_test,false);
 NEW.old_data := public.audit_safe_data(NEW.old_data);
 NEW.new_data := public.audit_safe_data(NEW.new_data);
 RETURN NEW;
END $$;
CREATE TRIGGER stamp_audit_entry BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.stamp_audit_entry();

UPDATE public.audit_logs a SET actor_is_test=p.is_demo, actor_label=coalesce(nullif(p.full_name,''),p.email,p.id::text) FROM public.profiles p WHERE p.id=a.actor_id;
UPDATE public.audit_logs SET old_data=public.audit_safe_data(old_data),new_data=public.audit_safe_data(new_data);

CREATE OR REPLACE FUNCTION public.prevent_audit_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'audit_history_is_immutable' USING ERRCODE='42501'; END $$;
CREATE TRIGGER prevent_audit_change BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_change();
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_test_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE before_row jsonb; after_row jsonb; row_key text;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_demo) THEN RETURN coalesce(NEW,OLD); END IF;
 before_row := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
 after_row := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
 SELECT string_agg(a.attname || '=' || coalesce(coalesce(after_row,before_row)->>a.attname,'null'), ',' ORDER BY a.attnum) INTO row_key
 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=TG_RELID AND i.indisprimary;
 INSERT INTO public.audit_logs(actor_id,action,table_name,record_id,old_data,new_data)
 VALUES(auth.uid(),TG_OP,TG_TABLE_NAME,row_key,before_row,after_row);
 RETURN coalesce(NEW,OLD);
END $$;

DO $$ DECLARE t record; op text; bit_value integer; BEGIN
 FOR t IN SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relname <> 'audit_logs' LOOP
  FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
   bit_value := CASE op WHEN 'INSERT' THEN 4 WHEN 'UPDATE' THEN 16 ELSE 8 END;
   IF NOT EXISTS (SELECT 1 FROM pg_trigger tr JOIN pg_proc p ON p.oid=tr.tgfoid WHERE tr.tgrelid=t.oid AND NOT tr.tgisinternal AND p.proname IN ('audit_row','audit_link','audit_alloc') AND (tr.tgtype::integer & bit_value) <> 0) THEN
    EXECUTE format('CREATE TRIGGER %I AFTER %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_test_mutation()', 'test_audit_' || lower(op),op,t.relname);
   END IF;
  END LOOP;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.capture_test_signins() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); admin_access boolean; inserted integer;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 admin_access := public.session_ok(me) AND public.is_admin(me);
 INSERT INTO public.audit_logs(actor_id,action,table_name,record_id,created_at,new_data,source_event_id)
 SELECT s.user_id,'SIGN_IN','auth_sessions',s.id::text,s.created_at,
  jsonb_build_object('method','verified_auth_session','session_created_at',s.created_at,'assurance_level',s.aal), 'auth-session:' || s.id::text
 FROM auth.sessions s JOIN public.profiles p ON p.id=s.user_id AND p.is_demo
 WHERE (s.user_id=me OR admin_access) AND s.created_at >= '2026-10-08T12:01:00Z'::timestamptz
 ON CONFLICT (source_event_id) WHERE source_event_id IS NOT NULL DO NOTHING;
 GET DIAGNOSTICS inserted = ROW_COUNT;
 RETURN inserted;
END $$;
REVOKE ALL ON FUNCTION public.capture_test_signins() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.capture_test_signins() TO authenticated;
REVOKE ALL ON FUNCTION public.stamp_audit_entry(),public.audit_test_mutation(),public.prevent_audit_change() FROM PUBLIC,anon,authenticated;
COMMENT ON FUNCTION public.capture_test_signins() IS 'Imports real Auth session creation for test profiles, idempotent by session id; does not log token refreshes or failed authentication.';
COMMENT ON COLUMN public.audit_logs.actor_is_test IS 'Snapshot of actor profiles.is_demo at event insertion, independent of whether the affected data is DEMO.';