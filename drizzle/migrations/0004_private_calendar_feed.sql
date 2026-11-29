CREATE TABLE public.calendar_feeds (
 user_id uuid PRIMARY KEY,
 token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_feeds TO authenticated;
GRANT ALL ON public.calendar_feeds TO service_role;
ALTER TABLE public.calendar_feeds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read feeds" ON public.calendar_feeds FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Owners create feeds" ON public.calendar_feeds FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners update feeds" ON public.calendar_feeds FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners revoke feeds" ON public.calendar_feeds FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);