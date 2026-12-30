-- migrate:up
CREATE TABLE content.benchmark_report (
    deleted_at timestamptz,
  route integer NOT NULL,
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  public boolean NOT NULL,
  evidence jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (route = get_byte(uuid_send(owner_id),10)*256 + get_byte(uuid_send(owner_id),11)),
  CHECK (evidence ? 'results' AND jsonb_array_length(evidence->'results') BETWEEN 1 AND 8)
);
CREATE INDEX benchmark_report_owner ON content.benchmark_report (owner_id, id DESC);
CREATE INDEX benchmark_report_subject ON content.benchmark_report (subject_id, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX benchmark_report_active ON content.benchmark_report (owner_id, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX benchmark_report_public ON content.benchmark_report (id DESC) WHERE public AND deleted_at IS NULL;
CREATE INDEX benchmark_report_releases ON content.benchmark_report USING gin ((evidence->'results') jsonb_path_ops);

-- migrate:down
DROP TABLE content.benchmark_report;
