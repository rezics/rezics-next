-- unbound: one report primary key and its exact release. Never claim an action before it happens.
WITH input AS (
    SELECT :id::uuid AS id, :at::timestamptz AS at, :decision::text AS decision
), closed AS (
    UPDATE launcher.report AS report
    SET resolved_at = input.at, decision = input.decision, reason = ''
    FROM launcher.release AS r, input
    WHERE report.id = input.id AND report.resolved_at IS NULL
      AND r.package_id = report.package_id AND r.id = report.release_id
      AND (input.decision = 'dismissed'
        OR (input.decision = 'withdrawn' AND r.withdrawn_at IS NOT NULL)
        OR (input.decision = 'revoked' AND r.revoked_at IS NOT NULL))
    RETURNING report.id
)
SELECT EXISTS (SELECT 1 FROM closed) AS resolved;
