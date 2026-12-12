import type { AccessClient, Actor } from '../request/access.ts';
import { ContentNotFoundError } from './commands.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, readAccountCommandState } from './access-port.ts';
import type { AnchoredPosition } from './model.ts';
import {
  readPostMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import {
  revisionDisclosureRequiredFor,
  type RevisionDisclosureLookupInput,
  type RevisionDisclosureMembership,
  type RevisionDisclosureObservation,
  type RevisionDisclosureReadDependencies,
  type RevisionDisclosureReaderGate,
  type RevisionDisclosureReaderIntent,
} from './revision-disclosure-model.ts';
import {
  lookupIssuedRevisionDisclosure,
  observationOf,
  revisionDisclosureCatalogueHome,
  revisionDisclosureRow,
  revisionDisclosureSourceHome,
  sameRevisionDisclosureTarget,
  sourceOf,
} from './revision-disclosure-store.ts';
import { observeRevisionDisclosureSource, revisionDisclosureSourceCurrent } from './revision-disclosure-source.ts';

export type RevisionDisclosureReadContext = Readonly<{ deadline: number; actor: Actor }>;

function deny(): never {
  throw new ContentNotFoundError();
}

type IssuerStatus =
  | { state: 'issued'; catalogueId: string; disclosureId: string }
  | { state: 'none'; catalogueId: string };

/** The source author may recover a revocation handle without issuing consent.
 * Resolve both presence and absence inside the retained Post's final snapshot. */
export async function readIssuerRevisionDisclosure(
  deps: ContentReadDependencies,
  input: RevisionDisclosureLookupInput,
  context: RevisionDisclosureReadContext,
): Promise<{ value: IssuerStatus; anchors: AnchoredPosition[] }> {
  const { actor, deadline } = context;
  if (actor.kind !== 'account' || !Number.isSafeInteger(actor.authnEpoch) || actor.authnEpoch < 1) deny();
  const { catalogueId, target } = structuredClone(input);
  const route = revisionDisclosureSourceHome(target);
  const catalogueRoute = revisionDisclosureCatalogueHome(catalogueId);
  const accountRoute = routeOf(actor.accountId);
  if (route === null || catalogueRoute === null || accountRoute === null) deny();

  const matches = (post: NativePostMetadata | null) =>
    post?.documentKind === 'opening' &&
    post.authorId === actor.accountId &&
    post.id === target.postId &&
    post.threadId === target.threadId &&
    post.revisionId === target.revisionId &&
    post.sha256 === target.sha256 &&
    (post.visibility === 'draft' || post.visibility === 'published');
  const retained: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0]; status?: IssuerStatus } = {};
  const initial = await readPostMetadata(deps, target.threadId, target.postId, context, target.revisionId, (current) => {
    retained.current = current;
  });
  const post = initial.value;
  if (!post || !matches(post) || !retained.current) deny();
  const revise = await accessCheck(
    deps.access,
    actor,
    'post:revise',
    { route, id: target.postId },
    { pool: deps.pool, deadline },
  );
  const active = async (client: AccessClient) => {
    const account = await readAccountCommandState(client, accountRoute, actor.accountId);
    if (
      account?.kind !== 'actor' ||
      account.state !== 'active' ||
      account.fenced ||
      account.minimumAuthnEpoch > BigInt(actor.authnEpoch)
    )
      deny();
  };
  const anchors: AnchoredPosition[] = [];
  if (accountRoute !== route) anchors.push((await snapshot(deps, actor.accountId, context, active)).anchor);
  const final = await retained.current(async (client) => {
    if (!(await revise(client))) deny();
    if (accountRoute === route) await active(client);
    if (post.visibility === 'draft') {
      const source = await observeRevisionDisclosureSource(client, target);
      if (!source || source.creatorAccountId !== actor.accountId || source.licence !== post.licence) deny();
    }
    const row = await lookupIssuedRevisionDisclosure(client, catalogueId, target);
    if (!row) {
      retained.status = { state: 'none', catalogueId };
      return;
    }
    // Revoke remains possible after publication. Compare the source transaction
    // identities, not a later head's visibility or security revision at issue.
    const issued = sourceOf(row);
    if (
      row.revoked_at !== null ||
      row.issuer_account_id !== actor.accountId ||
      row.catalogue_id !== catalogueId ||
      row.catalogue_route !== catalogueRoute ||
      !sameRevisionDisclosureTarget(issued, target) ||
      issued.licence !== post.licence ||
      !(await revisionDisclosureSourceCurrent(client, issued))
    )
      deny();
    retained.status = { state: 'issued', catalogueId, disclosureId: row.disclosure_id };
  });
  if (
    !retained.status ||
    !final.value ||
    !matches(final.value) ||
    final.value.licence !== post.licence ||
    final.value.visibility !== post.visibility ||
    final.anchor.epoch !== initial.anchor.epoch
  )
    deny();
  anchors.push(final.anchor);
  return { value: retained.status, anchors };
}

/** Exact issued consent. Revoked rows are visible to the issuer only as revoked. */
export async function readRevisionDisclosure(
  deps: RevisionDisclosureReadDependencies,
  disclosureId: string,
  context: RevisionDisclosureReadContext,
): Promise<RevisionDisclosureObservation> {
  const row = (await snapshot(deps, disclosureId, context, (client) => revisionDisclosureRow(client, disclosureId)))
    .value;
  if (!row) deny();
  if (
    row.revoked_at !== null &&
    (context.actor.kind !== 'account' || context.actor.accountId !== row.issuer_account_id)
  )
    deny();
  return observationOf(row);
}

/** Indexed full-key lookup for the live issued consent. */
export async function lookupRevisionDisclosure(
  deps: RevisionDisclosureReadDependencies,
  input: RevisionDisclosureLookupInput,
  context: Pick<RevisionDisclosureReadContext, 'deadline'>,
): Promise<RevisionDisclosureObservation | null> {
  const route = revisionDisclosureSourceHome(input.target);
  if (route === null) return null;
  const row = (
    await snapshot(deps, input.target.postId, context, (client) =>
      lookupIssuedRevisionDisclosure(client, input.catalogueId, input.target),
    )
  ).value;
  return row ? observationOf(row) : null;
}

/**
 * Current source-home observation of an issued consent. Consent itself grants
 * no read. Catalogue mismatch, incarnation change, erasure, protected state
 * and digest mismatch fail closed.
 */
export async function observeIssuedRevisionDisclosure(
  deps: RevisionDisclosureReadDependencies,
  input: RevisionDisclosureLookupInput,
  context: Pick<RevisionDisclosureReadContext, 'deadline'>,
): Promise<RevisionDisclosureObservation | null> {
  const observation = await lookupRevisionDisclosure(deps, input, context);
  if (!observation || observation.state !== 'issued') return null;
  if (observation.catalogue.catalogueId !== input.catalogueId) return null;
  const live = (
    await snapshot(deps, input.target.postId, context, async (client) => {
      const source = await observeRevisionDisclosureSource(client, input.target);
      if (
        !source ||
        source.licence !== observation.licence ||
        source.creatorAccountId !== observation.issuerAccountId ||
        source.incarnation.postTransactionId !== observation.incarnation.postTransactionId ||
        source.incarnation.threadTransactionId !== observation.incarnation.threadTransactionId
      )
        return null;
      if (!(await revisionDisclosureSourceCurrent(client, source))) return null;
      return source;
    })
  ).value;
  return live ? observation : null;
}

/**
 * Public sources keep the installed eligibility path. This helper never issues
 * consent and never treats a consent row as public eligibility.
 */
export function publicRevisionDisclosureBaseline(
  visibility: string,
): 'public-eligibility' | 'consent-required' | 'denied' {
  if (visibility === 'published') return 'public-eligibility';
  if (revisionDisclosureRequiredFor(visibility)) return 'consent-required';
  return 'denied';
}

/**
 * Typed receiving seam for Book membership. The membership object is Book-owned
 * and is not a writable caller field. This function does not authorize bytes.
 */
export function revisionDisclosureReaderGate(
  observation: RevisionDisclosureObservation,
  membership: RevisionDisclosureMembership,
): RevisionDisclosureReaderGate | null {
  if (
    observation.state !== 'issued' ||
    observation.catalogue.catalogueId !== membership.catalogueId ||
    observation.target.revisionId !== membership.sourceRevisionId
  )
    return null;
  return { observation, membership };
}

/** Shape Book will pass after it proves publication membership internally. */
export function revisionDisclosureReaderIntent(
  observation: RevisionDisclosureObservation,
  membership: RevisionDisclosureMembership,
): RevisionDisclosureReaderIntent | null {
  const gate = revisionDisclosureReaderGate(observation, membership);
  if (!gate) return null;
  return {
    disclosureId: observation.disclosureId,
    target: observation.target,
    catalogueId: observation.catalogue.catalogueId,
    membership,
  };
}

export async function revisionDisclosureStillIssued(client: AccessClient, disclosureId: string): Promise<boolean> {
  const row = await revisionDisclosureRow(client, disclosureId);
  return row !== null && row.revoked_at === null;
}
