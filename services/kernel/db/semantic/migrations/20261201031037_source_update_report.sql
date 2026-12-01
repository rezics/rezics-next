-- migrate:up
CREATE TABLE semantic.source_update_report (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  subject_id uuid NOT NULL,
  partition_no integer GENERATED ALWAYS AS (route / 16) STORED,
  id uuid NOT NULL,
  evidence_url text NOT NULL CHECK (char_length(evidence_url) BETWEEN 1 AND 2048),
  source_modified_on date NOT NULL CHECK (source_modified_on BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (partition_no, id),
  FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id) ON DELETE CASCADE,
  FOREIGN KEY (partition_no, id) REFERENCES editorial.write_basis(partition_no, transaction_id)
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX source_update_report_recent ON semantic.source_update_report
  (route, subject_id, recorded_at DESC, id DESC);

CREATE FUNCTION semantic.capture_source_update_report_basis() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE basis_key bigint;
BEGIN
  INSERT INTO semantic.erasure_provenance(partition_no, transaction_id)
  VALUES (NEW.partition_no, NEW.id)
  RETURNING record_key INTO basis_key;
  PERFORM semantic.capture_erasure_roles(NEW.partition_no, 'write_basis', basis_key, NEW.id);
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER source_update_report_basis_capture
AFTER INSERT ON semantic.source_update_report DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION semantic.capture_source_update_report_basis();

-- migrate:down
DROP TABLE semantic.source_update_report;
DROP FUNCTION semantic.capture_source_update_report_basis();
