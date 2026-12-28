import type { PoolClient } from 'pg';
import subjectExists from './subject-exists.sql';

type SubjectKey = Parameters<typeof subjectExists.run>[1];

/** Existence alone conveys no visibility or disclosure decision. */
export function readSubjectMarker(client: Parameters<typeof subjectExists.run>[0], input: SubjectKey) {
  return subjectExists.run(client, input);
}

/** The metered cover probe dispatches just this fixed statement with pg's original row parsers. */
export function querySubjectMarker(client: Pick<PoolClient, 'query'>, input: SubjectKey) {
  return client.query<{ found: number }>(
    subjectExists.sql,
    subjectExists.params.map((name) => input[name as keyof typeof input]),
  );
}
