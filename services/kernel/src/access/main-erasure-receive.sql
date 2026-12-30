-- Never manufacture local acknowledgements from remotely received outcomes.
-- The permanent guard permits only additional resolutions of retained stores.
INSERT INTO access.main_erasure_evidence AS d
    (route, account_id, version, at, receipt_id, minimum_authn_epoch, workflow_until, revision, late_items, outcomes)
VALUES (:route::integer, :account_id::uuid, :version::integer, :at::timestamptz, :receipt_id::uuid,
        :floor::bigint, :workflow_until::bigint, :revision::bigint, :late_items::boolean, :outcomes::jsonb)
ON CONFLICT (route, account_id) DO UPDATE
SET workflow_until = excluded.workflow_until, revision = excluded.revision,
    late_items = excluded.late_items, outcomes = excluded.outcomes
WHERE (d.workflow_until,d.revision,d.late_items,d.outcomes) IS DISTINCT FROM
      (excluded.workflow_until,excluded.revision,excluded.late_items,excluded.outcomes);
