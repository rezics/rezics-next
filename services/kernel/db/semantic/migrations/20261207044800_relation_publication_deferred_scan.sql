-- migrate:up
-- Earlier scan rows did not retain the position of a blocking subject.
DELETE FROM semantic.relation_publication_scan;
ALTER TABLE semantic.relation_publication_scan_subject DROP COLUMN blocks,
  ADD COLUMN blocked_from bigint CHECK (blocked_from >= origin_position),
  ADD COLUMN deferred_position bigint CHECK (deferred_position > origin_position);

CREATE TABLE semantic.relation_publication_scan_deferred (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  deferred_position bigint NOT NULL CHECK (deferred_position > origin_position),
  holder_id uuid NOT NULL,
  wake_revision bigint NOT NULL DEFAULT 0,
  checked_revision bigint NOT NULL DEFAULT 0 CHECK (checked_revision <= wake_revision),
  requires_ordered boolean NOT NULL DEFAULT false,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, deferred_position),
  UNIQUE (partition_no, holder_id, origin_epoch, origin_position),
  FOREIGN KEY (partition_no, origin_epoch, origin_position, holder_id)
    REFERENCES semantic.relation_publication_scan_subject (partition_no, origin_epoch, origin_position, subject_id)
    ON DELETE CASCADE
);
CREATE INDEX relation_scan_deferred_ready_idx ON semantic.relation_publication_scan_deferred
  (partition_no, origin_epoch, origin_position, deferred_position)
  WHERE wake_revision > checked_revision AND NOT requires_ordered;
CREATE INDEX relation_scan_deferred_ordered_idx ON semantic.relation_publication_scan_deferred
  (partition_no, origin_epoch, origin_position) WHERE requires_ordered;

CREATE FUNCTION semantic.relation_publication_source_wait(input jsonb, withdrawn uuid[])
RETURNS TABLE (usable boolean, held_candidate uuid) LANGUAGE sql STABLE AS $$
  SELECT COALESCE(bool_and(candidate.candidate_id IS NOT DISTINCT FROM source.candidate_id
                   AND candidate.slot_id = (input ->> 'slot')::uuid AND candidate.relation
                   AND NOT candidate.erasure_private
                   AND COALESCE(lifecycle.state, 'active') IN ('active', 'deleted')), true),
         (array_agg(source.candidate_id) FILTER (WHERE lifecycle.state = 'deleted'))[1]
  FROM (SELECT (input ->> 'subject')::uuid AS subject_id) AS holder
  CROSS JOIN LATERAL (
    SELECT DISTINCT (change ->> 'statement')::uuid AS candidate_id
    FROM jsonb_array_elements(input -> 'changes') AS change
    WHERE (change ->> 'statement')::uuid <> ALL(withdrawn)
  ) AS source
  LEFT JOIN LATERAL (
    SELECT route, candidate_id, slot_id, relation, erasure_private FROM semantic.candidate
    WHERE route = get_byte(uuid_send(holder.subject_id), 10) * 256 + get_byte(uuid_send(holder.subject_id), 11)
      AND subject_id = holder.subject_id AND candidate_id >= source.candidate_id
    ORDER BY candidate_id LIMIT 1
  ) AS candidate ON true
  LEFT JOIN LATERAL (
    SELECT state FROM semantic.record_lifecycle
    WHERE (route, subject_id, candidate_id) = (candidate.route, holder.subject_id, candidate.candidate_id) LIMIT 1
  ) AS lifecycle ON true;
$$;

CREATE FUNCTION semantic.wake_relation_publication_scan() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  requires_order boolean;
  affected record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    affected := OLD;
    requires_order := true;
  ELSE
    affected := NEW;
    IF TG_TABLE_NAME = 'candidate' THEN
      IF NOT NEW.erasure_private OR OLD.erasure_private THEN RETURN NULL; END IF;
      requires_order := true;
    ELSE
      IF TG_OP = 'UPDATE' AND OLD.state = NEW.state THEN RETURN NULL; END IF;
      requires_order := NEW.state IN ('purging', 'purged');
    END IF;
  END IF;
  UPDATE semantic.relation_publication_scan_deferred AS deferred
  SET wake_revision = deferred.wake_revision + 1, requires_ordered = deferred.requires_ordered OR requires_order
  FROM semantic.relation_publication AS publication
  WHERE (deferred.partition_no, deferred.holder_id) = (affected.route / 16, affected.subject_id)
    AND (publication.partition_no, publication.origin_epoch, publication.origin_position) =
        (deferred.partition_no, deferred.origin_epoch, deferred.deferred_position)
    AND EXISTS (
      SELECT FROM jsonb_array_elements(publication.origin_input -> 'changes') AS item
      WHERE item ->> 'statement' = affected.candidate_id::text
        AND affected.candidate_id <> ALL(publication.withdrawn_candidates)
    );
  RETURN NULL;
END;
$$;

CREATE TRIGGER wake_relation_publication_lifecycle AFTER INSERT OR UPDATE OF state OR DELETE ON semantic.record_lifecycle
FOR EACH ROW EXECUTE FUNCTION semantic.wake_relation_publication_scan();
CREATE TRIGGER wake_relation_publication_candidate_privacy AFTER UPDATE OF erasure_private ON semantic.candidate
FOR EACH ROW WHEN (NEW.relation AND NEW.erasure_private AND NOT OLD.erasure_private)
EXECUTE FUNCTION semantic.wake_relation_publication_scan();
CREATE TRIGGER wake_relation_publication_candidate_delete AFTER DELETE ON semantic.candidate
FOR EACH ROW WHEN (OLD.relation)
EXECUTE FUNCTION semantic.wake_relation_publication_scan();

-- migrate:down
DROP TRIGGER wake_relation_publication_candidate_delete ON semantic.candidate;
DROP TRIGGER wake_relation_publication_candidate_privacy ON semantic.candidate;
DROP TRIGGER wake_relation_publication_lifecycle ON semantic.record_lifecycle;
DROP FUNCTION semantic.wake_relation_publication_scan();
DROP FUNCTION semantic.relation_publication_source_wait(jsonb, uuid[]);
DROP TABLE semantic.relation_publication_scan_deferred;
DELETE FROM semantic.relation_publication_scan;
ALTER TABLE semantic.relation_publication_scan_subject DROP COLUMN deferred_position, DROP COLUMN blocked_from,
  ADD COLUMN blocks boolean NOT NULL DEFAULT true;
