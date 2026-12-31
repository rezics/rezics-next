import { AuthenticationError } from '../access/contract/authentication.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import type { CursorBinding } from '../tokens/cursor.ts';
import type { AccessClient } from '../request/access.ts';
import { accessCheck, readAccount } from './access-port.ts';
import { prepareManuscriptOpening } from './manuscript-disclosure.ts';
import { decodeAuthorItemKey, encodeAuthorItemKey } from './author-item-cursor.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedDependencies,
  type HostedOwnerInventoryInput,
  type HostedOwnerInventoryEntry,
  type HostedOwnerInventoryScope,
  type HostedOwnerInventoryView,
} from './hosted-chapters-model.ts';
import {
  hostedOwnedCatalogue,
  hostedOwnedCataloguePage,
  type HostedOwnedCatalogueRow,
} from './hosted-chapters-store.ts';
import { hostedLocatorCoverage } from './hosted-chapters-index.ts';
import locatorPage from './hosted-owned-catalogue-page.sql';

type Boundary = { item_id: string; created_at: string };
type Locator = Boundary & { thread_id: string };
type Candidate = Locator | (Boundary & { row: HostedOwnedCatalogueRow });

// Both queries return canonical six-digit UTC strings and lowercase UUIDs.
// Comparing these directly preserves PostgreSQL order down to the microsecond.
function compareCandidates(a: Candidate, b: Candidate) {
  if (a.created_at !== b.created_at) return a.created_at > b.created_at ? -1 : 1;
  return a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0;
}

type InventoryKind = NonNullable<HostedOwnerInventoryInput['scope']>;

/** As with own drafts, the acting account selects itself, including an
 * organization. Current account admission enforces session, delegation and scopes. */
async function ownerAdmission(deps: HostedDependencies, accountId: string, context: ReadContext) {
  const actor = context.actor;
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(accountId);
  if (route === null || accountId !== actor.accountId) throw new ContentNotFoundError();
  const check = await accessCheck(
    deps.access,
    actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline: context.deadline },
  );
  let epoch: number | undefined;
  const verify = async () => {
    const current = await snapshot(deps, accountId, context, async (client) => {
      if (!(await check(client))) return false;
      const account = await readAccount(client, route, accountId);
      if (
        !Number.isSafeInteger(actor.authnEpoch) ||
        actor.authnEpoch < 1 ||
        !account ||
        account.state !== 'active' ||
        account.fenced ||
        account.minimumAuthnEpoch > BigInt(actor.authnEpoch)
      )
        return false;
      const fence = await client.query(
        'SELECT 1 FROM content.erasure_fence WHERE route=$1 AND account_id=$2 AND closed_at IS NOT NULL',
        [route, accountId],
      );
      return fence.rows.length === 0;
    });
    if (!current.value || (epoch !== undefined && current.anchor.epoch !== epoch)) throw new ContentNotFoundError();
    epoch ??= current.anchor.epoch;
    return current.anchor;
  };
  const anchor = await verify();
  return { actor, route, anchor, verify };
}

function inventoryScope(route: number, kind: InventoryKind, complete: boolean): HostedOwnerInventoryScope {
  return { kind, route, crossHome: kind === 'same-home' ? 'unavailable' : complete ? 'complete' : 'partial' };
}

function cursorScope(
  admission: Awaited<ReturnType<typeof ownerAdmission>>,
  limit: number,
  kind: InventoryKind,
): CursorBinding {
  const { actor, route } = admission;
  // Preserve the exact original same-home binding and encrypted boundary format.
  return {
    operation: 'content.hosted-catalogue.owner.list',
    parameters: {
      accountId: actor.accountId,
      route,
      scope: kind,
      limit,
      clientId: actor.clientId,
      requestedBy: actor.requestedBy,
      authnEpoch: actor.authnEpoch,
      scopes: [...actor.scopes].sort().join(' '),
    },
  };
}

async function prepareEntry(
  deps: HostedDependencies,
  accountId: string,
  row: HostedOwnedCatalogueRow,
  context: ReadContext,
  source: AnchoredPosition,
  anchors: AnchoredPosition[],
) {
  const sameHome = (anchor: AnchoredPosition) =>
    anchor.partition.partitionNo === source.partition.partitionNo && anchor.epoch === source.epoch;
  const verifyCatalogue = async (client: AccessClient) => {
    const current = await hostedOwnedCatalogue(client, row.route, accountId, row.catalogue_id);
    if (
      !current ||
      current.thread_id !== row.thread_id ||
      current.created_at !== row.created_at ||
      current.head_revision_id !== row.head_revision_id ||
      current.publication_id !== row.publication_id
    )
      throw new ContentNotFoundError();
  };
  const address = {
    catalogueId: row.catalogue_id,
    createdAt: row.created_at,
    headRevisionId: row.head_revision_id,
    publicationId: row.publication_id,
  };
  const threadId = row.thread_id;
  if (threadId === null) {
    if (row.route !== routeOf(accountId)) return null;
    // A published opening still requires private revise authority for Studio.
    const opening = await prepareManuscriptOpening(deps, row.catalogue_id, context, true);
    anchors.push(opening.anchor);
    if (opening.value.authorId !== accountId || !sameHome(opening.anchor)) return null;
    return async (): Promise<HostedOwnerInventoryEntry | null> => {
      const { value, anchor } = await opening.current(verifyCatalogue);
      anchors.push(anchor);
      if (
        !sameHome(anchor) ||
        value.authorId !== accountId ||
        value.revisionId !== opening.value.revisionId ||
        value.visibility !== opening.value.visibility ||
        value.title !== opening.value.title
      )
        return null;
      return {
        ...address,
        threadId: null,
        documentRevisionId: value.revisionId,
        ...opening.publication,
        visibility: value.visibility,
        title: value.title,
      };
    };
  }

  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  const initial = await readPostMetadata(deps, threadId, row.catalogue_id, context, undefined, (current) => {
    observation.current = current;
  });
  anchors.push(initial.anchor);
  if (
    !initial.value ||
    initial.value.interactivePilot ||
    initial.value.authorId !== accountId ||
    !sameHome(initial.anchor) ||
    !observation.current
  )
    return null;
  const revise = await accessCheck(
    deps.access,
    context.actor,
    'post:revise',
    { route: row.route, id: row.catalogue_id },
    { pool: deps.pool, deadline: context.deadline },
  );
  const retained = observation.current;
  const revisionId = initial.value.revisionId;
  // Retain the original metadata and prepared Access/ancestry proof. A fresh
  // head read would replace that baseline after account/coverage observations.
  return async () => {
    const final = await retained(async (client) => {
      // Structure heads are private, even when a catalogue already has a release.
      if (!(await revise(client))) throw new ContentNotFoundError();
      await verifyCatalogue(client);
    });
    anchors.push(final.anchor);
    const post = final.value;
    if (
      !post ||
      post.authorId !== accountId ||
      post.threadId !== threadId ||
      post.revisionId !== revisionId ||
      !sameHome(final.anchor) ||
      post.visibility === 'taken_down'
    )
      return null;
    const value: HostedOwnerInventoryEntry = {
      ...address,
      threadId,
      postRevisionId: post.revisionId,
      postVisibility: post.visibility,
      // Only the final retained native observation may supply an owner label.
      ...(post.title === null ? {} : { title: post.title }),
    };
    return value;
  };
}

/** A locator candidate contains no head or release claim. Open only its exact
 * Post home, retain that partition's anchor and recheck current native ownership.
 * A different source cannot replace the indexed key, thread or creation time. */
async function prepareCandidate(
  deps: HostedDependencies,
  accountId: string,
  candidate: Locator,
  context: ReadContext,
  anchors: AnchoredPosition[],
) {
  const selected = await snapshot(deps, candidate.item_id, context, (client) =>
    hostedOwnedCatalogue(client, routeOf(candidate.item_id)!, accountId, candidate.item_id),
  );
  anchors.push(selected.anchor);
  const row = selected.value;
  if (!row || row.thread_id !== candidate.thread_id || row.created_at !== candidate.created_at) return null;
  return prepareEntry(deps, accountId, row, context, selected.anchor, anchors);
}

/** At most 21 keys per stream, 20 native disclosures. Hidden or changed
 * sources consume their slots. The raw encrypted boundary continues sparse pages. */
export async function listOwnHostedCatalogues(
  deps: HostedDependencies,
  accountId: string,
  context: ReadContext,
  input: HostedOwnerInventoryInput = {},
) {
  const admission = await ownerAdmission(deps, accountId, context);
  const kind = input.scope ?? 'same-home';
  if (kind !== 'same-home' && kind !== 'all-homes') throw new InvalidHostedStructureError();
  const limit = input.limit ?? HOSTED_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PAGE_LIMIT) throw new InvalidHostedStructureError();
  const binding = cursorScope(admission, limit, kind);
  const now = deps.clock().getTime();
  const selected = await snapshot(deps, accountId, context, async (client) => {
    const partition = await readPartition(client, partitionOf(admission.route));
    if (!partition || partition.epoch !== admission.anchor.epoch) throw new InvalidHostedCursorError();
    let after: { createdAt: string; itemId: string } | null = null;
    if (input.cursor !== undefined) {
      try {
        after = decodeAuthorItemKey(deps.tokens, binding, input.cursor, partition.epoch, now);
      } catch {
        throw new InvalidHostedCursorError();
      }
      if (kind === 'same-home' && routeOf(after.itemId) !== admission.route) throw new InvalidHostedCursorError();
    }
    const rows = await hostedOwnedCataloguePage(client, admission.route, accountId, after, limit + 1);
    const candidates: Candidate[] = rows.map((row) => ({
      item_id: row.catalogue_id,
      created_at: row.created_at,
      row,
    }));
    if (kind === 'same-home') return { candidates, complete: false };

    // Foreign locators and native openings are disjoint by route. Take each
    // prefix at the same boundary, then consume only the merged page.
    const parameters = {
      route: admission.route,
      account_id: accountId,
      after_at: after?.createdAt ?? 'infinity',
      after_id: after?.itemId ?? '00000000-0000-0000-0000-000000000000',
      limit: limit + 1,
    };
    const foreign = await client.query<Locator>(
      locatorPage.sql,
      locatorPage.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    candidates.push(...foreign.rows);
    candidates.sort(compareCandidates);
    return { candidates, complete: await hostedLocatorCoverage(client, accountId) };
  });
  const anchors: AnchoredPosition[] = [admission.anchor, selected.anchor];
  const prepared: Array<NonNullable<Awaited<ReturnType<typeof prepareEntry>>>> = [];
  const page = selected.value.candidates.slice(0, limit);
  for (const candidate of page) {
    try {
      const entry =
        'row' in candidate
          ? await prepareEntry(deps, accountId, candidate.row, context, selected.anchor, anchors)
          : await prepareCandidate(deps, accountId, candidate, context, anchors);
      if (entry) prepared.push(entry);
    } catch (error) {
      if (!(error instanceof ContentNotFoundError)) throw error;
    }
  }
  let complete = selected.value.complete;
  if (kind === 'all-homes') {
    const coverage = await snapshot(deps, accountId, context, (client) => hostedLocatorCoverage(client, accountId));
    anchors.push(coverage.anchor);
    complete &&= coverage.value && coverage.anchor.epoch === selected.anchor.epoch;
  }
  anchors.push(await admission.verify());
  const items: HostedOwnerInventoryEntry[] = [];
  // Native sources close last, after account and coverage work. Do not hydrate a
  // replacement page if a catalogue changes during those foreign observations.
  for (const finish of prepared) {
    try {
      const entry = await finish();
      if (entry) items.push(entry);
    } catch (error) {
      if (!(error instanceof ContentNotFoundError)) throw error;
    }
  }
  const last = page.at(-1);
  const value: HostedOwnerInventoryView = {
    scope: inventoryScope(admission.route, kind, complete),
    viewer: { accountId, authnEpoch: admission.actor.authnEpoch },
    items,
    // Encrypt the raw boundary: even a withheld candidate's ID and time stay private.
    nextCursor:
      selected.value.candidates.length > limit && last
        ? encodeAuthorItemKey(
            deps.tokens,
            binding,
            { createdAt: last.created_at, itemId: last.item_id },
            selected.anchor.epoch,
            now,
          )
        : null,
  };
  return { value, anchors };
}

/** An exact owner selection needs no locator coverage claim. Native membership,
 * author and revise authority are proved in the catalogue's own current home. */
export async function readOwnHostedCatalogue(
  deps: HostedDependencies,
  accountId: string,
  catalogueId: string,
  context: ReadContext,
) {
  const admission = await ownerAdmission(deps, accountId, context);
  const route = routeOf(catalogueId);
  if (route === null) throw new ContentNotFoundError();
  const selected = await snapshot(deps, catalogueId, context, (client) =>
    hostedOwnedCatalogue(client, route, accountId, catalogueId),
  );
  const anchors = [admission.anchor, selected.anchor];
  if (!selected.value) throw new ContentNotFoundError();
  const finish = await prepareEntry(deps, accountId, selected.value, context, selected.anchor, anchors);
  const kind = route === admission.route ? 'same-home' : 'all-homes';
  let complete = false;
  if (kind === 'all-homes') {
    const coverage = await snapshot(deps, accountId, context, (client) => hostedLocatorCoverage(client, accountId));
    anchors.push(coverage.anchor);
    complete = coverage.value;
  }
  anchors.push(await admission.verify());
  const entry = await finish?.();
  if (!entry) throw new ContentNotFoundError();
  return {
    value: {
      scope: inventoryScope(admission.route, kind, complete),
      viewer: { accountId, authnEpoch: admission.actor.authnEpoch },
      item: entry,
    },
    anchors,
  };
}
