CREATE TABLE IF NOT EXISTS public.batch_reverification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL,
  requester_id UUID NOT NULL REFERENCES auth.users(id),
  requester_name TEXT,
  batch_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_note TEXT,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS batch_reverification_requests_created_at_idx
  ON public.batch_reverification_requests (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS batch_reverification_one_pending_per_batch_idx
  ON public.batch_reverification_requests (batch_code)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.is_batch_reverification_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (auth.jwt() ->> 'email') = 'nguyenhieu@gmail.com'
    OR EXISTS (
      SELECT 1
      FROM public.users
      WHERE id = auth.uid()
        AND role IN ('admin', 'admin_on_chain')
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_batch_reverification_admin() TO authenticated;

ALTER TABLE public.batch_reverification_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reviewers can view batch reverification requests"
  ON public.batch_reverification_requests;
CREATE POLICY "Reviewers can view batch reverification requests"
  ON public.batch_reverification_requests
  FOR SELECT
  TO authenticated
  USING (public.is_batch_reverification_admin());

DROP POLICY IF EXISTS "Users can request batch reverification"
  ON public.batch_reverification_requests;
CREATE POLICY "Users can request batch reverification"
  ON public.batch_reverification_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = requester_id
    AND status = 'pending'
    AND rejection_note IS NULL
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS "Reviewers can decide batch reverification requests"
  ON public.batch_reverification_requests;
CREATE POLICY "Reviewers can decide batch reverification requests"
  ON public.batch_reverification_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_batch_reverification_admin())
  WITH CHECK (public.is_batch_reverification_admin());

CREATE OR REPLACE VIEW public.batch_reverification_status AS
SELECT DISTINCT ON (batch_code)
  batch_code,
  status,
  rejection_note,
  reviewed_at,
  created_at
FROM public.batch_reverification_requests
ORDER BY batch_code, created_at DESC;

GRANT SELECT ON public.batch_reverification_status TO anon, authenticated;
