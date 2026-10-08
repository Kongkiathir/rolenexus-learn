CREATE OR REPLACE FUNCTION public.audit_test_auth_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.profiles WHERE id=NEW.user_id AND is_demo) THEN
  INSERT INTO public.audit_logs(actor_id,action,table_name,record_id,created_at,new_data,source_event_id)
  VALUES(NEW.user_id,'SIGN_IN','auth_sessions',NEW.id::text,NEW.created_at,jsonb_build_object('method','verified_auth_session','session_created_at',NEW.created_at,'assurance_level',NEW.aal),'auth-session:' || NEW.id::text)
  ON CONFLICT (source_event_id) WHERE source_event_id IS NOT NULL DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_test_auth_session AFTER INSERT ON auth.sessions FOR EACH ROW EXECUTE FUNCTION public.audit_test_auth_session();
REVOKE ALL ON FUNCTION public.audit_test_auth_session() FROM PUBLIC,anon,authenticated;
COMMENT ON FUNCTION public.audit_test_auth_session() IS 'Durable server-side capture of successful test-account session creation, independent of browser callbacks; no secrets or token refreshes logged.';