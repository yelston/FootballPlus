-- Seed (as postgres, bypassing RLS)
INSERT INTO auth.users VALUES
 ('00000000-0000-0000-0000-00000000000a','admin@x'),('00000000-0000-0000-0000-00000000000b','board@x'),
 ('00000000-0000-0000-0000-00000000000c','coach@x'),('00000000-0000-0000-0000-00000000000d','vol@x'),
 ('00000000-0000-0000-0000-0000000000ff','family@x');
INSERT INTO public.users (id,name,email,role) VALUES
 ('00000000-0000-0000-0000-00000000000a','A','admin@x','admin'),('00000000-0000-0000-0000-00000000000b','B','board@x','board'),
 ('00000000-0000-0000-0000-00000000000c','C','coach@x','coach'),('00000000-0000-0000-0000-00000000000d','V','vol@x','volunteer');
INSERT INTO public.players ("firstName","lastName",dob) VALUES ('Ali','R','2012-03-12');
INSERT INTO public.teams (id,name) VALUES ('11111111-1111-1111-1111-111111111111','U14');
INSERT INTO public.teams_log (date,team_id,title) VALUES ('2026-12-01','11111111-1111-1111-1111-111111111111','log');
INSERT INTO public.staff_costing ("monthlyGrossPay") VALUES (3000);
INSERT INTO public.staff_timesheet (date,"weekCommencing",hours) VALUES ('2026-12-01','2026-11-30',5);

CREATE TEMP TABLE results(who text, check_name text, got text, want text);
GRANT ALL ON results TO anon, authenticated;

CREATE OR REPLACE FUNCTION pg_temp.probe(who text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.players;          INSERT INTO results VALUES (who,'players',n,NULL);
  SELECT count(*) INTO n FROM public.teams_log;        INSERT INTO results VALUES (who,'teams_log',n,NULL);
  SELECT count(*) INTO n FROM public.staff_costing;    INSERT INTO results VALUES (who,'staff_costing',n,NULL);
  SELECT count(*) INTO n FROM public.staff_timesheet;  INSERT INTO results VALUES (who,'staff_timesheet',n,NULL);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.probe(text) TO anon, authenticated;
