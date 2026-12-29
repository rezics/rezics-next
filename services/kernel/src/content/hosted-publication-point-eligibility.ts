import {
  capturePublicationAuthorityVector,
  lockAndComparePublicationAuthorityHomes,
} from '../database/publication-authority.ts';
import type { ReadContext } from './model.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import {
  ContentNotFoundError,
  readBookScopedPostMetadata,
  readPostMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { hostedDocumentId, hostedTargetKey, sameHostedTarget } from './hosted-target.ts';
import type {
  HostedChapterTarget,
  HostedDependencies,
  HostedDocumentTarget,
  HostedPostTarget,
} from './hosted-chapters-model.ts';
import { savedByline, currentByline, type StoredByline } from './manuscript-byline.ts';
import { prepareManuscriptOpening, prepareManuscriptPublicationSource } from './manuscript-disclosure.ts';
import {
  observeIssuedRevisionDisclosure,
  revisionDisclosureReaderGate,
  revisionDisclosureSourceCurrent,
  revisionDisclosureStillIssued,
  type RevisionDisclosureMembership,
  type RevisionDisclosureSource,
} from './revision-disclosure.ts';

const anonymous = Object.freeze({ kind: 'anonymous' as const });

export type HostedPublicationAuthorityObservation = Readonly<{
  authorId: string;
  licence: string;
  homes: readonly number[];
}>;

export type HostedPointPublicEligibility = Readonly<{
  /** Recheck the original native observations. A false result is a private refusal. */
  final(): Promise<boolean>;
}>;

export type HostedPointDisclosureEligibility = Readonly<{
  /** Recheck public sources and exact private-source consent in the Book transaction. */
  final(client: AccessClient): Promise<boolean>;
}>;

type OpeningHead = { head_revision_id: string; sha256: string | null };

/** Locate the exact opening in the Book snapshot. This is only a locator.
 * Eligibility always requires the native anonymous observation below. */
export async function hostedPublicationOpeningTarget(
  client: AccessClient,
  catalogueId: string,
  threadId: string | null,
): Promise<HostedChapterTarget | null> {
  const route = routeOf(catalogueId);
  if (threadId === null) {
    const row = (
      await client.query<OpeningHead & StoredByline & { author_account_id: string }>(
        `SELECT m.author_account_id, r.byline_claim_id, r.byline_subject_id, r.byline_label,
                m.published_revision_id AS head_revision_id,encode(r.body_sha256,'hex') AS sha256
         FROM content.manuscript m
         JOIN content.manuscript_revision r ON r.route=m.route AND r.catalogue_id=m.catalogue_id
          AND r.document_id=m.document_id AND r.revision_id=m.published_revision_id
         WHERE m.route=$1 AND m.catalogue_id=$2 AND m.document_id=$2
           AND m.visibility='published' AND m.availability='available' AND NOT m.author_erased
           AND r.availability='available'`,
        [route, catalogueId],
      )
    ).rows[0];
    if (!row) return null;
    const byline = savedByline(row);
    if (byline && !(await currentByline(client, row.author_account_id, byline))) return null;
    return row.sha256
      ? { catalogueId, documentId: catalogueId, revisionId: row.head_revision_id, sha256: row.sha256 }
      : null;
  }
  const row = (
    await client.query<OpeningHead>(
      `SELECT p.head_revision_id,encode(r.body_sha256,'hex') AS sha256
       FROM content.thread t
       JOIN content.post p ON p.route=t.route AND p.thread_id=t.thread_id AND p.post_id=t.first_post_id
       JOIN content.revision r ON r.route=p.route AND r.thread_id=p.thread_id
        AND r.post_id=p.post_id AND r.revision_id=p.head_revision_id
       WHERE t.route=$1 AND t.thread_id=$2 AND p.post_id=$3
         AND t.visibility='published' AND p.visibility='published'`,
      [route, threadId, catalogueId],
    )
  ).rows[0];
  return row?.sha256 ? { threadId, postId: catalogueId, revisionId: row.head_revision_id, sha256: row.sha256 } : null;
}

type PreparedSource = HostedPointPublicEligibility & { authorId: string; licence: string };

async function prepareManuscriptSource(
  deps: HostedDependencies,
  catalogueId: string,
  target: HostedDocumentTarget,
  context: ReadContext,
  opening: boolean,
): Promise<PreparedSource | null> {
  const route = routeOf(catalogueId);
  if (
    route === null ||
    target.catalogueId !== catalogueId ||
    (target.documentId === catalogueId) !== opening ||
    routeOf(target.documentId) !== route ||
    routeOf(target.revisionId) !== route
  )
    return null;
  try {
    const observation = opening
      ? await prepareManuscriptOpening(deps, catalogueId, context)
      : await prepareManuscriptPublicationSource(deps, catalogueId, target, context);
    const { authorId, licence } = observation.value;
    const matchesSource = (value: typeof observation.value) =>
      value.revisionId === target.revisionId &&
      value.sha256 === target.sha256 &&
      value.authorId === authorId &&
      value.licence === licence &&
      (!opening || ('visibility' in value && value.visibility === 'published'));
    if (!matchesSource(observation.value)) return null;
    return {
      authorId,
      licence,
      async final() {
        try {
          return matchesSource((await observation.current()).value);
        } catch (error) {
          if (error instanceof ContentNotFoundError) return false;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

function matches(value: NativePostMetadata | null, target: HostedPostTarget): value is NativePostMetadata {
  return exactMetadata(value, target) && value.visibility === 'published';
}

/** Check the native public opening or selected source. Manuscript eligibility
 * proves a publishable revision, never independent reader access to a draft. */
async function preparePublicSource(
  deps: HostedDependencies,
  catalogueId: string,
  target: HostedChapterTarget,
  context: ReadContext,
  opening: boolean,
): Promise<PreparedSource | null> {
  if (opening && hostedDocumentId(target) !== catalogueId) return null;
  const publicContext: ReadContext = { actor: anonymous, deadline: context.deadline };
  if ('documentId' in target) return prepareManuscriptSource(deps, catalogueId, target, publicContext, opening);
  const sourceRoute = routeOf(target.threadId);
  if (sourceRoute === null || routeOf(target.postId) !== sourceRoute || routeOf(target.revisionId) !== sourceRoute)
    return null;

  const expectedPartition = partitionOf(sourceRoute);
  const retained: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  let initial: Awaited<ReturnType<typeof readPostMetadata>>;
  try {
    initial = await readPostMetadata(
      deps,
      target.threadId,
      target.postId,
      publicContext,
      target.revisionId,
      (current) => {
        retained.current = current;
      },
    );
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }

  if (
    !matches(initial.value, target) ||
    (opening && initial.value.documentKind !== 'opening') ||
    !retained.current ||
    initial.anchor.partition.partitionNo !== expectedPartition
  )
    return null;

  const expectedEpoch = initial.anchor.epoch;
  const originalAuthor = initial.value.authorId;
  const originalLicence = initial.value.licence;
  const recheck = retained.current;
  return {
    authorId: originalAuthor,
    licence: originalLicence,
    async final() {
      try {
        const current = await recheck();
        return (
          matches(current.value, target) &&
          (!opening || current.value.documentKind === 'opening') &&
          current.value.authorId === originalAuthor &&
          current.value.licence === originalLicence &&
          current.anchor.partition.partitionNo === expectedPartition &&
          current.anchor.partition.partitionNo === initial.anchor.partition.partitionNo &&
          current.anchor.epoch === expectedEpoch
        );
      } catch (error) {
        if (error instanceof ContentNotFoundError) return false;
        throw error;
      }
    },
  };
}

/**
 * Prepare public eligibility independently of the private command admission.
 * The caller supplies only newly selected chapter targets; unchanged public
 * targets are intentionally outside this bounded proof. Metadata reads load no
 * revision bodies and retain the native anonymous Post, ancestry and Access
 * checks for a later recheck.
 */
export async function prepareHostedPointPublicEligibility(
  deps: HostedDependencies,
  catalogueOpening: HostedChapterTarget,
  newlySelectedTargets: readonly HostedChapterTarget[],
  context: ReadContext,
): Promise<HostedPointPublicEligibility | null> {
  const observations: HostedPointPublicEligibility[] = [];
  const seen = new Set<string>();
  const catalogueId = hostedDocumentId(catalogueOpening);
  const openingKey = hostedTargetKey(catalogueOpening);
  const opening = await preparePublicSource(deps, catalogueId, catalogueOpening, context, true);
  if (!opening) return null;
  observations.push(opening);
  seen.add(openingKey);

  for (const target of newlySelectedTargets) {
    if ('documentId' in target && (!('documentId' in catalogueOpening) || target.documentId === catalogueId))
      return null;
    const key = hostedTargetKey(target);
    if (seen.has(key)) continue;
    const observation = await preparePublicSource(deps, catalogueId, target, context, false);
    if (!observation) return null;
    observations.push(observation);
    seen.add(key);
  }

  return {
    async final() {
      for (const observation of observations) if (!(await observation.final())) return false;
      return true;
    },
  };
}

function disclosureSource(
  source: NonNullable<Awaited<ReturnType<typeof observeIssuedRevisionDisclosure>>>,
): RevisionDisclosureSource {
  return {
    ...source.target,
    licence: source.licence,
    creatorAccountId: source.issuerAccountId,
    incarnation: source.incarnation,
  };
}

function exactMetadata(value: NativePostMetadata | null, target: HostedPostTarget): value is NativePostMetadata {
  return (
    value !== null &&
    value.id === target.postId &&
    value.threadId === target.threadId &&
    value.revisionId === target.revisionId &&
    value.sha256 === target.sha256
  );
}

function homeOf(id: string): number | null {
  const route = routeOf(id);
  return route === null ? null : partitionOf(route);
}

/**
 * Observe one exact target through current native publication eligibility.
 * Only included Posts can use exact Book-scoped consent. Retain the source
 * and account homes, plus publication policy and Realm dependencies on the Post path.
 * The caller must have captured its fixed home vector before calling this.
 */
export async function observeHostedPublicationActivationTarget(
  deps: HostedDependencies,
  input: Readonly<{
    catalogueId: string;
    activationRevisionId: string;
    target: HostedChapterTarget;
    occurrenceId: string;
    additionalAuthorityIds?: readonly string[];
    expectedAuthorId?: string;
    expectedLicence?: string;
    catalogueOpening?: boolean;
  }>,
  context: ReadContext,
): Promise<HostedPublicationAuthorityObservation | null> {
  const bookRoute = routeOf(input.catalogueId);
  if (
    bookRoute === null ||
    routeOf(input.activationRevisionId) !== bookRoute ||
    routeOf(input.occurrenceId) !== bookRoute ||
    (input.catalogueOpening && hostedDocumentId(input.target) !== input.catalogueId)
  )
    return null;

  const anonymousContext: ReadContext = { actor: anonymous, deadline: context.deadline };
  if ('documentId' in input.target) {
    const source = await prepareManuscriptSource(
      deps,
      input.catalogueId,
      input.target,
      anonymousContext,
      input.catalogueOpening === true,
    );
    if (
      !source ||
      (input.expectedAuthorId !== undefined && source.authorId !== input.expectedAuthorId) ||
      (input.expectedLicence !== undefined && source.licence !== input.expectedLicence) ||
      !(await source.final())
    )
      return null;
    const homes = await publicationAuthorityHomes(
      deps,
      input.catalogueId,
      input.target,
      source.authorId,
      anonymousContext,
      input.additionalAuthorityIds,
    );
    return homes && { authorId: source.authorId, licence: source.licence, homes };
  }
  const route = routeOf(input.target.threadId);
  if (route === null || routeOf(input.target.postId) !== route || routeOf(input.target.revisionId) !== route)
    return null;

  let metadata: NativePostMetadata | null = null;
  try {
    const current = await readPostMetadata(
      deps,
      input.target.threadId,
      input.target.postId,
      anonymousContext,
      input.target.revisionId,
    );
    if (matches(current.value, input.target)) metadata = current.value;
  } catch (error) {
    if (!(error instanceof ContentNotFoundError)) throw error;
  }

  if (!metadata) {
    if (input.catalogueOpening) return null;
    const observation = await observeIssuedRevisionDisclosure(
      deps,
      { catalogueId: input.catalogueId, target: input.target },
      anonymousContext,
    );
    if (
      !observation ||
      observation.issuerAccountId !== (input.expectedAuthorId ?? observation.issuerAccountId) ||
      observation.licence !== (input.expectedLicence ?? observation.licence) ||
      !sameHostedTarget(observation.target, input.target)
    )
      return null;
    const membership: RevisionDisclosureMembership = {
      catalogueId: input.catalogueId,
      publicationId: input.activationRevisionId,
      occurrenceId: input.occurrenceId,
      sourceRevisionId: input.target.revisionId,
    };
    const gate = revisionDisclosureReaderGate(observation, membership);
    if (!gate) return null;
    try {
      const scoped = await readBookScopedPostMetadata(deps, input.catalogueId, input.target, gate, anonymousContext);
      if (!exactMetadata(scoped.value, input.target)) return null;
      metadata = scoped.value;
    } catch (error) {
      if (error instanceof ContentNotFoundError) return null;
      throw error;
    }
  }

  if (
    (input.catalogueOpening && metadata.documentKind !== 'opening') ||
    (input.expectedAuthorId !== undefined && metadata.authorId !== input.expectedAuthorId) ||
    (input.expectedLicence !== undefined && metadata.licence !== input.expectedLicence)
  )
    return null;

  const homes = await publicationAuthorityHomes(
    deps,
    input.catalogueId,
    input.target,
    metadata.authorId,
    anonymousContext,
    input.additionalAuthorityIds,
  );
  return homes && { authorId: metadata.authorId, licence: metadata.licence, homes };
}

async function publicationAuthorityHomes(
  deps: HostedDependencies,
  catalogueId: string,
  target: HostedChapterTarget,
  authorId: string,
  context: ReadContext,
  additionalAuthorityIds: readonly string[] = [],
): Promise<readonly number[] | null> {
  const homes = new Set<number>();
  for (const identity of [
    catalogueId,
    'documentId' in target ? target.catalogueId : target.threadId,
    hostedDocumentId(target),
    target.revisionId,
    authorId,
    ...additionalAuthorityIds,
  ]) {
    const home = homeOf(identity);
    if (home === null) return null;
    homes.add(home);
  }
  if ('documentId' in target) return [...homes].sort((a, b) => a - b);

  const route = routeOf(target.threadId);
  if (route === null) return null;
  const thread = (
    await snapshot(deps, target.threadId, context, (client) =>
      client.query<{ publication_place_id: string; board_id: string }>(
        'SELECT publication_place_id,board_id FROM content.thread WHERE route=$1 AND thread_id=$2',
        [route, target.threadId],
      ),
    )
  ).value.rows[0];
  if (!thread) return null;
  const policyHome = homeOf(thread.board_id);
  if (policyHome === null) return null;
  homes.add(policyHome);

  if (thread.publication_place_id !== GLOBAL_CONTEXT) {
    const realmId = thread.publication_place_id;
    const realmRoute = routeOf(realmId);
    if (realmRoute === null) return null;
    const realm = (
      await snapshot(deps, realmId, context, (client) =>
        client.query('SELECT 1 FROM community.realm WHERE route=$1 AND realm_id=$2', [realmRoute, realmId]),
      )
    ).value.rows[0];
    if (!realm) return null;
    const home = homeOf(realmId);
    if (home === null) return null;
    homes.add(home);
  }
  return [...homes].sort((a, b) => a - b);
}

/**
 * Prepare the public catalogue opening and each changed exact target. Public
 * targets retain their anonymous Access observation; a private opening can use
 * only existing exact catalogue-scoped consent. Commit rechecks both the
 * source incarnation and issued consent row through Content's native exports.
 */
export async function prepareHostedPointDisclosureEligibility(
  deps: HostedDependencies,
  catalogueOpening: HostedChapterTarget,
  catalogueId: string,
  newlySelectedTargets: readonly HostedChapterTarget[],
  context: ReadContext,
): Promise<HostedPointDisclosureEligibility | null> {
  const publicContext = { actor: anonymous, deadline: context.deadline };
  const vector = (await snapshot(deps, catalogueId, publicContext, capturePublicationAuthorityVector)).value;
  const requiredHomes = new Set<number>();
  async function retainHomes(target: HostedChapterTarget, authorId: string) {
    const homes = await publicationAuthorityHomes(deps, catalogueId, target, authorId, publicContext);
    if (!homes) return false;
    for (const home of homes) requiredHomes.add(home);
    return true;
  }
  const opening = await preparePublicSource(deps, catalogueId, catalogueOpening, context, true);
  if (
    !opening ||
    ('documentId' in catalogueOpening && !(await opening.final())) ||
    !(await retainHomes(catalogueOpening, opening.authorId))
  )
    return null;

  const privateObservations: Array<Readonly<{ disclosureId: string; source: RevisionDisclosureSource }>> = [];
  const seen = new Set([hostedTargetKey(catalogueOpening)]);

  for (const target of newlySelectedTargets) {
    if ('documentId' in target && (!('documentId' in catalogueOpening) || target.documentId === catalogueId))
      return null;
    const key = hostedTargetKey(target);
    if (seen.has(key)) continue;
    seen.add(key);

    const publicObservation = await preparePublicSource(deps, catalogueId, target, context, false);
    if (publicObservation) {
      if ('documentId' in target && !(await publicObservation.final())) return null;
      if (!(await retainHomes(target, publicObservation.authorId))) return null;
      continue;
    }

    if ('documentId' in target) return null;
    const consent = await observeIssuedRevisionDisclosure(deps, { catalogueId, target }, context);
    if (!consent || !(await retainHomes(target, consent.issuerAccountId))) return null;
    privateObservations.push({ disclosureId: consent.disclosureId, source: disclosureSource(consent) });
  }

  const expected = vector.filter(({ home }) => requiredHomes.has(home));
  return {
    async final(client) {
      // The public observations used separate read lifetimes. Fence their native
      // authorities on the writer's connection without reopening those reads.
      if (!(await lockAndComparePublicationAuthorityHomes(client, expected)).matches) return false;
      // A separately managed name can be released without moving the Book's head.
      if ('documentId' in catalogueOpening) {
        const opening = await hostedPublicationOpeningTarget(client, catalogueId, null);
        if (opening?.revisionId !== catalogueOpening.revisionId) return false;
      }
      for (const observation of privateObservations) {
        if (!(await revisionDisclosureSourceCurrent(client, observation.source))) return false;
        if (!(await revisionDisclosureStillIssued(client, observation.disclosureId))) return false;
      }
      return true;
    },
  };
}
