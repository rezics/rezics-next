import { parseFilter, walkFilter, type FilterDocument } from '@rezics/filter';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { parseStrictJson } from '../http/strict-json.ts';
import type { AccountActor } from '../request/access.ts';
import { admitGroup } from './access-port.ts';
import type { CollectionBulkDependencies } from './collection-bulk-operation.ts';
import { isBulkVisibility, type CollectionBulkIntent } from './collection-bulk-store.ts';
import { createCollectionReads } from './collection-reads.ts';
import { collectionMemberPrivateReads } from './owner-filter.ts';
import { personalPopulationReads, prepareCollectionPrivateReads, type PrivateRead } from './collection-private-reads.ts';

function capturedFilter(text: string | null): FilterDocument | undefined {
  if (text === null) return undefined;
  let filter: FilterDocument;
  try {
    filter = parseFilter(parseStrictJson(text));
  } catch {
    throw new GrantDeniedError();
  }
  // The preview retains the submitted syntax. A later release cannot establish
  // which private facts an earlier saved filter consulted.
  for (const node of walkFilter(filter)) if ('saved' in node) throw new GrantDeniedError();
  return filter;
}

/** A paired reader can receive an operation created by a different client.
 * Check its references and private dependencies without rerunning selection. */
export async function preparePairedBulkDisclosure(
  deps: CollectionBulkDependencies,
  owner: AccountActor,
  request: CollectionBulkIntent,
  deadline: number,
) {
  const { selection } = request;
  const destination = 'collectionId' in request ? request.collectionId : null;
  if (selection.kind !== 'query' && destination === null) return [];
  if (!owner.scopes.includes('collection:read')) throw new GrantDeniedError();
  await admitGroup({
    pool: deps.pool,
    access: () => deps.access,
    actor: owner,
    group: 'collections',
    clientAction: 'collection:read',
    deadline,
    clock: deps.clock,
  });
  const reads = createCollectionReads(deps);
  let filter: FilterDocument | undefined;
  let population: readonly PrivateRead[] = [];
  if (selection.kind === 'query') {
    const source = selection.capture;
    if (
      !source ||
      source.id !== selection.sourceId ||
      !isBulkVisibility(source.exposure) ||
      source.filter !== (selection.filter ?? null) ||
      source.sort !== (selection.sort ?? null)
    )
      throw new GrantDeniedError();
    filter = capturedFilter(source.filter);
    if (source.membershipKind === 'dynamic' && source.exposure === 'private') {
      // Only native built-ins have known dependencies without a sealed copy
      // of the private rule. The capture does not store the built-in kind.
      const current = await reads.readCollection(owner, source.id, deadline);
      if (
        current.id !== source.id ||
        current.visibility !== 'private' ||
        current.membershipKind !== 'dynamic' ||
        current.curatorAccountId !== owner.accountId ||
        (current.builtinKind !== 'state' && current.builtinKind !== 'everything')
      )
        throw new GrantDeniedError();
      population = personalPopulationReads(owner, current.builtinKind);
    } else if (
      source.membershipKind === 'curated' ||
      // An explicit filter on dynamic output runs the private working graph.
      (source.membershipKind === 'dynamic' && !filter)
    ) {
      await reads.readCollectionSummary(owner, source.id, deadline);
    } else throw new GrantDeniedError();
  }
  if (destination !== null && (selection.kind !== 'query' || destination !== selection.sourceId))
    await reads.readCollectionSummary(owner, destination, deadline);
  // The final operation read already requires the owner's Library list action.
  const extra = new Map<string, PrivateRead>();
  for (const read of [...population, ...collectionMemberPrivateReads(filter)])
    if (read.action !== 'library_entry:list') extra.set(read.action, read);
  return prepareCollectionPrivateReads(deps, owner, [...extra.values()], deadline);
}
