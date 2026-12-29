import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readManuscriptByline, readPublicIdentities } from './access-port.ts';
import type { ManuscriptByline } from './manuscript-model.ts';
import { ContentNotFoundError } from './read-errors.ts';

export type StoredByline = {
  byline_claim_id: string | null;
  byline_subject_id: string | null;
  byline_label: string | null;
};

export function savedByline(row: StoredByline): ManuscriptByline | null {
  const { byline_claim_id: claimId, byline_subject_id: subjectId, byline_label: label } = row;
  if (claimId === null && subjectId === null && label === null) return null;
  if (!claimId || !subjectId || !label) throw new ContentNotFoundError();
  return { claimId, subjectId, label };
}

/** The name and target must still be the exact choice the writer reviewed. */
export async function currentByline(client: AccessClient, owner: string, byline: ManuscriptByline) {
  if (routeOf(byline.claimId) === null || routeOf(byline.subjectId) === null) return false;
  const claim = await readManuscriptByline(client, owner, byline.claimId);
  return claim !== null && claim.subjectId === byline.subjectId && claim.label === byline.label;
}

export async function accountBylineLabel(client: AccessClient, owner: string) {
  const [identity] = await readPublicIdentities(client, [routeOf(owner)!], [owner]);
  if (identity?.state !== 'active') return null;
  const name = identity.displayName?.trim();
  if (name && [...name].length <= 512) return name;
  return identity.handle ? '@' + identity.handle : null;
}
