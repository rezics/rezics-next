export type IdentityScopeSubject = { id: string; visibility: string; security_revision: string };
export type IdentityScopeGroup = {
  generation: string;
  version: string;
  closure_incarnation: string;
  observed_count: string;
};

export function identityScopeSubjects(ids: string, routes: string) {
  return `SELECT s.subject_id AS id,s.visibility,s.security_revision::text
    FROM unnest(${ids}::uuid[],${routes}::integer[]) requested(id,route)
    JOIN LATERAL (
      SELECT subject_id,visibility,security_revision FROM semantic.subject
      WHERE (route,subject_id)=(requested.route,requested.id) LIMIT 1
    ) s ON true ORDER BY s.subject_id`;
}

export function identityScopeGroup(home: string, terminal: string, epoch: string, originals: string) {
  return `SELECT g.generation,g.version::text,g.closure_incarnation,g.observed_count::text
    FROM semantic.identity_epoch_group g
    WHERE (g.partition_no,g.terminal)=(${home},${terminal}) AND g.ready AND g.closure_state='open'
      AND g.pending_job IS NULL AND g.pending_epoch IS NULL AND g.published_epoch=${epoch}
      AND NOT EXISTS (
        SELECT 1 FROM unnest(${originals}::uuid[]) requested(original)
        WHERE NOT EXISTS (
          SELECT 1 FROM semantic.identity_epoch_original m
          WHERE (m.partition_no,m.generation,m.terminal,m.original)=(g.partition_no,g.generation,g.terminal,requested.original)
            AND m.present
        )
      )`;
}
