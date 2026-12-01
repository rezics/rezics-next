WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :candidate_id::uuid AS candidate_id,
         :at::timestamptz AS at
), changed AS (
  UPDATE semantic.record_lifecycle l
  SET state='active', version=l.version+1
  FROM input i
  WHERE l.route=i.route AND l.subject_id=i.subject_id AND l.candidate_id=i.candidate_id
    AND l.state='deleted' AND i.at < l.purge_after
  RETURNING l.route, l.subject_id, l.candidate_id, l.state, l.deleted_at, l.purge_after, l.held, l.version
), cleared AS (
  DELETE FROM semantic.withdrawn_proposal located USING changed
  WHERE (located.route, located.subject_id, located.candidate_id) = (changed.route, changed.subject_id, changed.candidate_id)
)
SELECT state, deleted_at, purge_after, held, version AS security_revision FROM changed;
