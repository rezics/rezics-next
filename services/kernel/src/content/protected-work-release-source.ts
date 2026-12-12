import { canonicalLanguageKey } from '@rezics/definitions/language';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { routeOf } from '../route/route.ts';
import type { AccessClient } from '../request/access.ts';
import type { HostedChapterTarget, HostedPostTarget } from './hosted-chapters-model.ts';
import { snapshot, type ContentReadDependencies } from './reads.ts';
import { observeRevisionDisclosureSource, revisionDisclosureSourceCurrent } from './revision-disclosure-source.ts';
import { revisionDisclosureSourceHome } from './revision-disclosure-store.ts';

export type ProtectedWorkReleaseSource = Readonly<{
  workId: string;
  programmeId: string;
  catalogueId: string;
  publicationRevisionId: string;
  occurrenceId: string;
  bodyLanguage: string;
  target: HostedChapterTarget;
}>;

// Private placement and consent bind only the exact Thread and Post incarnation.
export function isProtectedWorkPost(target: HostedChapterTarget): target is HostedPostTarget {
  return 'threadId' in target && 'postId' in target && !('catalogueId' in target || 'documentId' in target);
}

type ConsentRow = Readonly<{
  consent_id: string;
  consent_revision: string;
}>;

const preparedSource: unique symbol = Symbol('prepared-protected-work-source');
export type ProtectedWorkSourceGuard = Readonly<{
  [preparedSource]: true;
  target: HostedPostTarget;
  check(client: AccessClient): Promise<boolean>;
  recheck(): Promise<boolean>;
}>;

/**
 * Observe metadata for an exact protected source home. This does not issue consent,
 * prove placement membership, admit a buyer or read bytes. It is not usable by
 * ordinary Book or Post disclosure.
 */
export async function prepareProtectedWorkReleaseSource(
  deps: Pick<ContentReadDependencies, 'pool' | 'access'>,
  input: ProtectedWorkReleaseSource,
  deadline: number,
): Promise<ProtectedWorkSourceGuard | null> {
  const target = Object.freeze({ ...input.target });
  if (!isProtectedWorkPost(target)) return null;
  const selected = Object.freeze({ ...input, target });
  const route = revisionDisclosureSourceHome(selected.target);
  const workRoute = routeOf(selected.workId);
  const catalogueRoute = routeOf(selected.catalogueId);
  if (
    route === null ||
    workRoute === null ||
    routeOf(selected.programmeId) !== workRoute ||
    catalogueRoute === null ||
    routeOf(selected.publicationRevisionId) !== catalogueRoute ||
    routeOf(selected.occurrenceId) !== catalogueRoute ||
    canonicalLanguageKey(selected.bodyLanguage) !== selected.bodyLanguage
  )
    return null;
  async function readConsent(client: AccessClient) {
    const source = await observeRevisionDisclosureSource(client, selected.target);
    if (!source || !(await revisionDisclosureSourceCurrent(client, source))) return null;
    const { postTransactionId, threadTransactionId, postSecurityRevision, threadSecurityRevision } = source.incarnation;
    return (
      (
        await client.query<ConsentRow>(
          `SELECT consent_id, consent_revision::text
          FROM content.protected_work_release_source_consent
          WHERE route=$1 AND work_id=$2 AND programme_id=$3 AND catalogue_id=$4
            AND publication_revision_id=$5 AND occurrence_id=$6 AND body_language=$7
            AND thread_id=$8 AND post_id=$9 AND revision_id=$10 AND body_sha256=decode($11,'hex')
            AND source_post_transaction_id=$12 AND source_thread_transaction_id=$13
            AND source_post_security_revision=$14 AND source_thread_security_revision=$15
            AND state='issued'`,
          [
            route,
            selected.workId,
            selected.programmeId,
            selected.catalogueId,
            selected.publicationRevisionId,
            selected.occurrenceId,
            selected.bodyLanguage,
            selected.target.threadId,
            selected.target.postId,
            selected.target.revisionId,
            selected.target.sha256,
            postTransactionId,
            threadTransactionId,
            postSecurityRevision,
            threadSecurityRevision,
          ],
        )
      ).rows[0] ?? null
    );
  }
  async function observe() {
    requireAccessDeadline(deadline);
    const result = await snapshot(deps, selected.target.postId, { deadline }, readConsent);
    requireAccessDeadline(deadline);
    const { partition, epoch } = result.anchor;
    if (!result.value || partition.writeState !== 'active' || partition.movedTo !== null) return null;
    return {
      version: JSON.stringify([partition.node, epoch, result.value.consent_id, result.value.consent_revision]),
      consent: result.value,
    };
  }
  const version = await observe();
  if (version === null) return null;
  return Object.freeze({
    [preparedSource]: true as const,
    target: selected.target,
    async check(client: AccessClient) {
      requireAccessDeadline(deadline);
      const current = await readConsent(client);
      return (
        current?.consent_id === version.consent.consent_id &&
        current.consent_revision === version.consent.consent_revision
      );
    },
    async recheck() {
      return (await observe())?.version === version.version;
    },
  });
}
