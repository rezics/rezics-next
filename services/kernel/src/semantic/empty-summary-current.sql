-- A concealed projection may survive unrelated Global work only with the same
-- activation and a fresh native absence of visible rows for every original.
WITH activation AS MATERIALIZED (
  SELECT head, digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
)
SELECT EXISTS (SELECT FROM activation WHERE head=:head::integer AND digest=:digest::text)
  AND NOT EXISTS (
    SELECT FROM unnest(:routes::integer[], :ids::uuid[]) AS k(route,id)
    JOIN LATERAL (
      SELECT s.subject_id, s.visibility FROM semantic.subject s
      WHERE s.route=k.route AND s.subject_id>=k.id
      ORDER BY s.subject_id LIMIT 1
    ) AS found ON found.subject_id=k.id AND found.visibility='visible'
  ) AS current;
