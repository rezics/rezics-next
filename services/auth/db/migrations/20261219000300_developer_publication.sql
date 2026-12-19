-- migrate:up
-- One publication request is attached to exactly one already-owned client.
-- Rotating the submission ID fences delayed decisions, even on an identical resubmission.
ALTER TABLE public.auth_client
  ADD COLUMN developer_publication jsonb,
  ADD COLUMN developer_submission uuid,
  ADD COLUMN developer_feedback text;

CREATE INDEX auth_client_developer_directory ON public.auth_client (developer_app,client_id)
  WHERE developer_status='published' AND developer_publication->>'listed'='true'
    AND NOT disabled AND NOT erasure_fenced;

-- migrate:down
DROP INDEX public.auth_client_developer_directory;
ALTER TABLE public.auth_client
  DROP COLUMN developer_feedback,
  DROP COLUMN developer_submission,
  DROP COLUMN developer_publication;
