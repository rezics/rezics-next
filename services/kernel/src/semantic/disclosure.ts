import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import readCandidateDisclosureStatement from './disclosure-read-candidate.sql';

type Candidate = { subject: string; candidate: string };

async function readCandidatePoint(client: Pick<PoolClient, 'query'>, ref: Candidate) {
  const route = routeOf(ref.subject);
  if (route === null || routeOf(ref.candidate) !== route) return null;
  const result = await readCandidateDisclosureStatement.run(client, {
    route,
    subject_id: ref.subject,
    candidate_id: ref.candidate,
  });
  const row = Array.isArray(result) ? result[0] : result;
  if (!row?.known) return null;
  return { row, disclosed: row.visibility === 'visible' && !row.hidden };
}

/** Point read for content. It reports disclosure and never authorizes. */
export async function readCandidateDisclosure(
  client: Pick<PoolClient, 'query'>,
  ref: Candidate,
): Promise<{ disclosed: boolean; security_revision: number } | null> {
  const point = await readCandidatePoint(client, ref);
  if (!point) return null;
  return { disclosed: point.disclosed, security_revision: Number(point.row.security_revision) };
}

/** Retain a disclosed proposal or a sole compact assertion's exact slot for this snapshot only. */
export async function readDisclosedCandidatePoint(client: Pick<PoolClient, 'query'>, ref: Candidate) {
  const point = await readCandidatePoint(client, ref);
  if (!point?.disclosed) return null;
  const { property, slot_id, relation } = point.row;
  return {
    address: property && slot_id && relation !== null ? { property, slot_id, relation } : undefined,
  };
}
