-- Live schema of the FootballPlus Supabase project (public schema), captured 15 Dec 2026
-- from read-only catalog queries. REFERENCE ONLY: it records what production looks like,
-- including tables that have no migration in this repo. Do not run it against production.
-- Use it to build a fresh copy for testing, before applying migrations 018 onwards.

CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  date date NOT NULL,
  "playerId" uuid NOT NULL,
  "teamId" uuid,
  points integer DEFAULT 1 NOT NULL,
  "updatedByUserId" uuid NOT NULL,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  status text DEFAULT 'attended'::text NOT NULL,
  reason text
);

CREATE TABLE IF NOT EXISTS public.coaching_documents (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  description text,
  "fileUrl" text NOT NULL,
  "filePath" text NOT NULL,
  "uploadedBy" uuid,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.funding_register (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  grant_donor_name text NOT NULL,
  restriction_type text NOT NULL,
  programme text NOT NULL,
  grant_code text,
  start_date date,
  end_date date,
  awarded_amount numeric,
  cash_received_ytd numeric,
  budget_allocated_ytd numeric,
  total_spend_charged_ytd numeric,
  reporting_due date,
  required_kpi_notes text,
  other_non_labour_spend_ytd numeric,
  created_by uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.houses (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  name text NOT NULL,
  description text,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.literacy_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  "playerId" uuid NOT NULL,
  date date NOT NULL,
  phonics text,
  sightwords text,
  readers text,
  notes text,
  "loggedByUserId" uuid NOT NULL,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.player_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  "playerId" uuid NOT NULL,
  date date NOT NULL,
  notes text NOT NULL,
  "loggedByUserId" uuid NOT NULL,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.player_teams (
  "playerId" uuid NOT NULL,
  "teamId" uuid NOT NULL,
  "joinedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.players (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  "firstName" text NOT NULL,
  "lastName" text NOT NULL,
  dob date NOT NULL,
  positions text[] DEFAULT '{}'::text[],
  "profileImageUrl" text,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "contactNumber" text,
  notes text,
  "preferredName" text,
  "jerseyNumber" smallint,
  "dominantFoot" text,
  "guardianName" text,
  "guardianRelationship" text,
  "guardianPhone" text,
  "guardianEmail" text,
  "emergencyContactName" text,
  "emergencyContactRelationship" text,
  "emergencyContactPhone" text,
  "medicalNotes" text,
  "injuryStatus" text DEFAULT 'none'::text,
  "medicationNotes" text,
  "photoConsent" boolean DEFAULT false,
  "medicalConsent" boolean DEFAULT false,
  "transportConsent" boolean DEFAULT false,
  strengths text,
  "developmentFocus" text,
  "coachSummary" text,
  "registeredAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL,
  "dateJoined" date,
  "reviewDate" date,
  "technicalSprint" smallint,
  "technicalDribbling" smallint,
  "technicalPassing" smallint,
  "technicalJuggling" smallint,
  "technicalYoyo" smallint,
  "avgTechnicalScore" numeric,
  "behaviourTeamwork" smallint,
  "behaviourAttitude" smallint,
  "behaviourCommunication" smallint,
  "avgBehaviourScore" numeric,
  "academicSchoolConcern" text,
  "progressedToHigherLevel" boolean,
  "nextStepGoal" text,
  "completedFullSeason" boolean,
  "joinedSchoolRegionalTeam" boolean,
  "academicBaseline" smallint,
  "academicCurrent" smallint,
  "academicImprovement" smallint,
  "significantLifeChange" text,
  "literacyEnrolled" boolean,
  "literacyReadingBaseline" smallint,
  "literacyReadingCurrent" smallint,
  "literacySessionsAttended" integer,
  "literacyReadingImprovement" smallint,
  "houseId" uuid,
  "sitgPreSurveyScore" smallint,
  "sitgPostSurveyScore" smallint,
  "sitgSatisfactionRating" smallint,
  address text,
  postal text,
  city text,
  country text
);

CREATE TABLE IF NOT EXISTS public.positions (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  name text NOT NULL,
  "sortOrder" integer DEFAULT 0,
  "createdAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.programme_metrics (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  programme text NOT NULL,
  metric_key text NOT NULL,
  annual_target text,
  q1_actual text,
  q2_actual text,
  q3_actual text,
  q4_actual text,
  ytd_total text,
  status text,
  notes text,
  updated_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_costing (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  "userId" uuid,
  role text,
  "employmentType" text,
  "monthlyGrossPay" numeric,
  "employerCpfPercent" numeric,
  "otherMonthlyCost" numeric,
  "monthlyCapacityHours" numeric,
  "allInMonthlyCost" numeric,
  "blendedHourlyCost" numeric,
  notes text,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.staff_timesheet (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  date date NOT NULL,
  "weekCommencing" date NOT NULL,
  "userId" uuid,
  role text,
  program text,
  "fundingSource" text,
  "activityType" text,
  hours numeric NOT NULL,
  "hourlyCost" numeric,
  "allocatedLabourCost" numeric,
  quarter text,
  month text,
  notes text,
  approved boolean DEFAULT false,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.staff_weekly_metrics (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  programme text NOT NULL,
  cohort text,
  metric_label text NOT NULL,
  metric_key text NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  annual_target text,
  q1_target text,
  q2_target text,
  q3_target text,
  q4_target text,
  this_week_actual text,
  cumulative_ytd text,
  status text DEFAULT 'na'::text,
  notes text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.teams (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  name text NOT NULL,
  "mainCoachId" uuid,
  "coachIds" uuid[] DEFAULT '{}'::uuid[],
  "volunteerIds" uuid[] DEFAULT '{}'::uuid[],
  notes text,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "staffIds" uuid[] DEFAULT '{}'::uuid[],
  category text
);

CREATE TABLE IF NOT EXISTS public.teams_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  date date NOT NULL,
  team_id uuid NOT NULL,
  title text NOT NULL,
  details text,
  created_by uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.users (
  id uuid NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  "contactNumber" text,
  role text NOT NULL,
  "profileImageUrl" text,
  "createdAt" timestamptz DEFAULT now() NOT NULL
);

ALTER TABLE public.attendance ADD CONSTRAINT attendance_pkey PRIMARY KEY (id);
ALTER TABLE public.coaching_documents ADD CONSTRAINT coaching_documents_pkey PRIMARY KEY (id);
ALTER TABLE public.funding_register ADD CONSTRAINT funding_register_pkey PRIMARY KEY (id);
ALTER TABLE public.houses ADD CONSTRAINT houses_pkey PRIMARY KEY (id);
ALTER TABLE public.literacy_sessions ADD CONSTRAINT literacy_sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.player_notes ADD CONSTRAINT player_notes_pkey PRIMARY KEY (id);
ALTER TABLE public.player_teams ADD CONSTRAINT player_teams_pkey PRIMARY KEY ("playerId", "teamId");
ALTER TABLE public.players ADD CONSTRAINT players_pkey PRIMARY KEY (id);
ALTER TABLE public.positions ADD CONSTRAINT positions_pkey PRIMARY KEY (id);
ALTER TABLE public.programme_metrics ADD CONSTRAINT programme_metrics_pkey PRIMARY KEY (id);
ALTER TABLE public.staff_costing ADD CONSTRAINT staff_costing_pkey PRIMARY KEY (id);
ALTER TABLE public.staff_timesheet ADD CONSTRAINT staff_timesheet_pkey PRIMARY KEY (id);
ALTER TABLE public.staff_weekly_metrics ADD CONSTRAINT staff_weekly_metrics_pkey PRIMARY KEY (id);
ALTER TABLE public.teams ADD CONSTRAINT teams_pkey PRIMARY KEY (id);
ALTER TABLE public.teams_log ADD CONSTRAINT teams_log_pkey PRIMARY KEY (id);
ALTER TABLE public.users ADD CONSTRAINT users_pkey PRIMARY KEY (id);
ALTER TABLE public.attendance ADD CONSTRAINT attendance_date_playerid_teamid_key UNIQUE (date, "playerId", "teamId");
ALTER TABLE public.positions ADD CONSTRAINT positions_name_key UNIQUE (name);
ALTER TABLE public.programme_metrics ADD CONSTRAINT programme_metrics_programme_metric_key_key UNIQUE (programme, metric_key);
ALTER TABLE public.users ADD CONSTRAINT users_email_key UNIQUE (email);
ALTER TABLE public.attendance ADD CONSTRAINT attendance_status_check CHECK ((status = ANY (ARRAY['attended'::text, 'excused'::text, 'absent'::text])));
ALTER TABLE public.players ADD CONSTRAINT players_academic_school_concern_check CHECK ((("academicSchoolConcern" IS NULL) OR ("academicSchoolConcern" = ANY (ARRAY['no'::text, 'monitor'::text, 'yes_discuss_school'::text]))));
ALTER TABLE public.players ADD CONSTRAINT players_academic_scores_check CHECK (((("academicBaseline" IS NULL) OR (("academicBaseline" >= 1) AND ("academicBaseline" <= 5))) AND (("academicCurrent" IS NULL) OR (("academicCurrent" >= 1) AND ("academicCurrent" <= 5)))));
ALTER TABLE public.players ADD CONSTRAINT players_behaviour_scores_check CHECK (((("behaviourTeamwork" IS NULL) OR (("behaviourTeamwork" >= 1) AND ("behaviourTeamwork" <= 5))) AND (("behaviourAttitude" IS NULL) OR (("behaviourAttitude" >= 1) AND ("behaviourAttitude" <= 5))) AND (("behaviourCommunication" IS NULL) OR (("behaviourCommunication" >= 1) AND ("behaviourCommunication" <= 5)))));
ALTER TABLE public.players ADD CONSTRAINT players_dominant_foot_check CHECK ((("dominantFoot" IS NULL) OR ("dominantFoot" = ANY (ARRAY['left'::text, 'right'::text, 'both'::text]))));
ALTER TABLE public.players ADD CONSTRAINT players_injury_status_check CHECK (("injuryStatus" = ANY (ARRAY['none'::text, 'rehab'::text, 'restricted'::text, 'unavailable'::text])));
ALTER TABLE public.players ADD CONSTRAINT players_jersey_number_check CHECK ((("jerseyNumber" IS NULL) OR (("jerseyNumber" >= 1) AND ("jerseyNumber" <= 99))));
ALTER TABLE public.players ADD CONSTRAINT players_literacy_scores_check CHECK (((("literacyReadingBaseline" IS NULL) OR (("literacyReadingBaseline" >= 1) AND ("literacyReadingBaseline" <= 5))) AND (("literacyReadingCurrent" IS NULL) OR (("literacyReadingCurrent" >= 1) AND ("literacyReadingCurrent" <= 5)))));
ALTER TABLE public.players ADD CONSTRAINT "players_sitgPostSurveyScore_check" CHECK ((("sitgPostSurveyScore" >= 1) AND ("sitgPostSurveyScore" <= 65)));
ALTER TABLE public.players ADD CONSTRAINT "players_sitgPreSurveyScore_check" CHECK ((("sitgPreSurveyScore" >= 1) AND ("sitgPreSurveyScore" <= 65)));
ALTER TABLE public.players ADD CONSTRAINT "players_sitgSatisfactionRating_check" CHECK ((("sitgSatisfactionRating" >= 1) AND ("sitgSatisfactionRating" <= 5)));
ALTER TABLE public.players ADD CONSTRAINT players_technical_scores_check CHECK (((("technicalSprint" IS NULL) OR (("technicalSprint" >= 1) AND ("technicalSprint" <= 5))) AND (("technicalDribbling" IS NULL) OR (("technicalDribbling" >= 1) AND ("technicalDribbling" <= 5))) AND (("technicalPassing" IS NULL) OR (("technicalPassing" >= 1) AND ("technicalPassing" <= 5))) AND (("technicalJuggling" IS NULL) OR (("technicalJuggling" >= 1) AND ("technicalJuggling" <= 5))) AND (("technicalYoyo" IS NULL) OR (("technicalYoyo" >= 1) AND ("technicalYoyo" <= 5)))));
ALTER TABLE public.teams ADD CONSTRAINT teams_category_check CHECK ((category = ANY (ARRAY['Schools'::text, 'Academy'::text])));
ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'board'::text, 'coach'::text, 'staff'::text, 'volunteer'::text])));
ALTER TABLE public.attendance ADD CONSTRAINT "attendance_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE public.attendance ADD CONSTRAINT "attendance_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE public.attendance ADD CONSTRAINT "attendance_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE public.coaching_documents ADD CONSTRAINT "coaching_documents_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.funding_register ADD CONSTRAINT funding_register_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE public.literacy_sessions ADD CONSTRAINT "literacy_sessions_loggedByUserId_fkey" FOREIGN KEY ("loggedByUserId") REFERENCES users(id);
ALTER TABLE public.literacy_sessions ADD CONSTRAINT "literacy_sessions_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE public.player_notes ADD CONSTRAINT "player_notes_loggedByUserId_fkey" FOREIGN KEY ("loggedByUserId") REFERENCES auth.users(id);
ALTER TABLE public.player_notes ADD CONSTRAINT "player_notes_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE public.player_teams ADD CONSTRAINT "player_teams_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE public.player_teams ADD CONSTRAINT "player_teams_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE public.players ADD CONSTRAINT "players_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES houses(id) ON DELETE SET NULL;
ALTER TABLE public.staff_costing ADD CONSTRAINT "staff_costing_userId_fkey" FOREIGN KEY ("userId") REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.staff_timesheet ADD CONSTRAINT "staff_timesheet_userId_fkey" FOREIGN KEY ("userId") REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.teams ADD CONSTRAINT "teams_mainCoachId_fkey" FOREIGN KEY ("mainCoachId") REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.teams_log ADD CONSTRAINT teams_log_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.teams_log ADD CONSTRAINT teams_log_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE public.users ADD CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX idx_attendance_date ON public.attendance USING btree (date);
CREATE INDEX idx_attendance_player_id ON public.attendance USING btree ("playerId");
CREATE INDEX idx_attendance_team_id ON public.attendance USING btree ("teamId");
CREATE INDEX literacy_sessions_player_idx ON public.literacy_sessions USING btree ("playerId", date DESC);
CREATE INDEX "player_notes_playerId_idx" ON public.player_notes USING btree ("playerId");
CREATE INDEX idx_player_teams_player_id ON public.player_teams USING btree ("playerId");
CREATE INDEX idx_player_teams_team_id ON public.player_teams USING btree ("teamId");
CREATE INDEX idx_players_house_id ON public.players USING btree ("houseId");
CREATE INDEX idx_users_role ON public.users USING btree (role);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_players_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW."updatedAt" = NOW();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.user_is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  user_role TEXT;
BEGIN
  -- SECURITY DEFINER means this query bypasses RLS
  SELECT role INTO user_role
  FROM public.users
  WHERE id = auth.uid();
  
  RETURN COALESCE(user_role, '') = 'admin';
END;
$function$;

CREATE TRIGGER set_players_updated_at BEFORE UPDATE ON public.players FOR EACH ROW EXECUTE FUNCTION set_players_updated_at();

ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coaching_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.literacy_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programme_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_costing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_timesheet ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_weekly_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and coaches can manage attendance" ON public.attendance AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "All authenticated users can view attendance" ON public.attendance AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "coaching_documents_delete" ON public.coaching_documents AS PERMISSIVE FOR DELETE TO authenticated
  USING ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text));
CREATE POLICY "coaching_documents_insert" ON public.coaching_documents AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text));
CREATE POLICY "coaching_documents_select" ON public.coaching_documents AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "coaching_documents_update" ON public.coaching_documents AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text));
CREATE POLICY "funding_register_delete" ON public.funding_register AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "funding_register_insert" ON public.funding_register AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "funding_register_select" ON public.funding_register AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'board'::text]))))));
CREATE POLICY "funding_register_update" ON public.funding_register AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "Admins can manage houses" ON public.houses AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "All authenticated users can view houses" ON public.houses AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "literacy_sessions_delete" ON public.literacy_sessions AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "literacy_sessions_insert" ON public.literacy_sessions AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "literacy_sessions_select" ON public.literacy_sessions AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "literacy_sessions_update" ON public.literacy_sessions AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "Authenticated users can delete player notes" ON public.player_notes AS PERMISSIVE FOR DELETE TO authenticated
  USING (true);
CREATE POLICY "Authenticated users can insert player notes" ON public.player_notes AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (true);
CREATE POLICY "Authenticated users can read player notes" ON public.player_notes AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Authenticated users can update player notes" ON public.player_notes AS PERMISSIVE FOR UPDATE TO authenticated
  USING (true);
CREATE POLICY "Admins and coaches can manage player_teams" ON public.player_teams AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "All authenticated users can view player_teams" ON public.player_teams AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "Admins and coaches can manage players" ON public.players AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "All authenticated users can view players" ON public.players AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "Admins and coaches can manage positions" ON public.positions AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "All authenticated users can view positions" ON public.positions AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "admin_all" ON public.programme_metrics AS PERMISSIVE FOR ALL TO authenticated
  USING ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text))
  WITH CHECK ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text));
CREATE POLICY "board_read" ON public.programme_metrics AS PERMISSIVE FOR SELECT TO authenticated
  USING ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'board'::text));
CREATE POLICY "Admins can do everything on staff_costing" ON public.staff_costing AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "All authenticated users can read staff_costing" ON public.staff_costing AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Admins can do everything on staff_timesheet" ON public.staff_timesheet AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
CREATE POLICY "All authenticated users can read staff_timesheet" ON public.staff_timesheet AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Admin write" ON public.staff_weekly_metrics AS PERMISSIVE FOR ALL TO authenticated
  USING ((( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text));
CREATE POLICY "Authenticated read" ON public.staff_weekly_metrics AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Admins and coaches can manage teams" ON public.teams AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = ANY (ARRAY['admin'::text, 'coach'::text]))))));
CREATE POLICY "All authenticated users can view teams" ON public.teams AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'authenticated'::text));
CREATE POLICY "teams_log_delete" ON public.teams_log AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() IS NOT NULL));
CREATE POLICY "teams_log_insert" ON public.teams_log AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() IS NOT NULL));
CREATE POLICY "teams_log_select" ON public.teams_log AS PERMISSIVE FOR SELECT TO public
  USING (true);
CREATE POLICY "teams_log_update" ON public.teams_log AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() IS NOT NULL));
CREATE POLICY "Admins can delete users" ON public.users AS PERMISSIVE FOR DELETE TO public
  USING (user_is_admin());
CREATE POLICY "Admins can read all users" ON public.users AS PERMISSIVE FOR SELECT TO public
  USING (user_is_admin());
CREATE POLICY "Admins can update all users" ON public.users AS PERMISSIVE FOR UPDATE TO public
  USING (user_is_admin())
  WITH CHECK (user_is_admin());
CREATE POLICY "Users can insert own record" ON public.users AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((id = auth.uid()));
CREATE POLICY "Users can read own record" ON public.users AS PERMISSIVE FOR SELECT TO public
  USING ((id = auth.uid()));
CREATE POLICY "Users can update own record" ON public.users AS PERMISSIVE FOR UPDATE TO public
  USING ((id = auth.uid()))
  WITH CHECK (((id = auth.uid()) AND (role = ( SELECT users_1.role
   FROM users users_1
  WHERE (users_1.id = auth.uid())))));
CREATE POLICY "Authenticated users can upload player photos l7f019_0" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((bucket_id = 'player-photos'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "Public can read player photos l7f019_0" ON storage.objects AS PERMISSIVE FOR SELECT TO public
  USING ((bucket_id = 'player-photos'::text));
CREATE POLICY "coaching_documents_storage_delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated
  USING (((bucket_id = 'coaching-documents'::text) AND (( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text)));
CREATE POLICY "coaching_documents_storage_insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((bucket_id = 'coaching-documents'::text) AND (( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text)));
CREATE POLICY "coaching_documents_storage_select" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING ((bucket_id = 'coaching-documents'::text));
CREATE POLICY "coaching_documents_storage_update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((bucket_id = 'coaching-documents'::text) AND (( SELECT users.role
   FROM users
  WHERE (users.id = auth.uid())) = 'admin'::text)));

-- Table grants as found live (anon and authenticated have full table privileges; RLS is the only guard).
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.attendance TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.attendance TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.coaching_documents TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.coaching_documents TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.funding_register TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.funding_register TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.houses TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.houses TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.literacy_sessions TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.literacy_sessions TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.player_notes TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.player_notes TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.player_teams TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.player_teams TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.players TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.players TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.positions TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.positions TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.programme_metrics TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.programme_metrics TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_costing TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_costing TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_timesheet TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_timesheet TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_weekly_metrics TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_weekly_metrics TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.teams TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.teams TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.teams_log TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.teams_log TO authenticated;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.users TO anon;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.users TO authenticated;
