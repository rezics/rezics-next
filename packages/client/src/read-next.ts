import { collectionDeletionReceipt } from './collection-receipt.ts';
import { isCatalogueTarget } from '@rezics/operations/resource';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure } from './problem.ts';
import { BookShelfError, requireBook } from './reading-shelf.ts';
import { checkBookRead, type BookRead } from './reading-book-identity.ts';

export type ReadNextViewer = BookRead & { accountId: string; authorization?: string };
export type ReadNextMember = {
  id: string;
  subjectId: string | null;
  type: string | null;
  title: string | null;
  note: string | null;
};
export type ReadNextPage = {
  collectionId: string | null;
  revision: number;
  members: ReadNextMember[];
  next: string | null;
};
export type ReadNextChange = { idempotencyKey: string; revision: number } & (
  | { action: 'add'; subjectId: string }
  | { action: 'move'; memberId: string; after?: string | null }
  | { action: 'remove'; memberId: string }
);

export class ReadNextError extends Error {
  constructor(readonly status: number) {
    super('Read next unavailable');
    this.name = 'ReadNextError';
  }
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const revision = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647;
const validCursor = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 4096;

function writeFailure(result: unknown) {
  // A post-commit disclosure failure can carry a refusal status even after the edit landed.
  const failure = decodeKernelFailure(result);
  return new ReadNextError(
    failure.kind === 'problem' && failure.problem.effect_status === 'not_applied' ? failure.status : 503,
  );
}

function receiptRevision(response: Response, header: string, previous: number) {
  const value = response.headers.get(header);
  const next = value && /^[1-9][0-9]{0,9}$/.test(value) ? Number(value) : 0;
  if (!revision(next) || next <= previous) throw new ReadNextError(502);
  return next;
}

function options({ authorization, signal }: ReadNextViewer) {
  return {
    headers: authorization === undefined ? {} : { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) },
  } as const;
}

/** The native selector identifies one private Collection, even after a rename or a duplicate title. */
async function selectReadNext(client: KernelClient, viewer: ReadNextViewer, subjectId?: string) {
  const { accountId } = viewer;
  if (
    !uuid.test(accountId) ||
    viewer.authorization?.trim() === '' ||
    (subjectId !== undefined && !uuid.test(subjectId))
  )
    throw new ReadNextError(400);
  const result = await client.collections.get({
    query: {
      curatorAccountId: accountId,
      ownerManagement: true,
      readNext: true,
      limit: 1,
      ...(subjectId && { readNextSubjectId: subjectId }),
    },
    ...options(viewer),
  });
  checkBookRead(viewer, result);
  const { status, data } = result;
  if (status !== 200 || !data) throw new ReadNextError(status === 200 ? 502 : status);
  if (
    data.readNext !== true ||
    data.ownerManagement !== 'owner' ||
    data.ownerAccountId !== accountId ||
    data.next !== null ||
    !Array.isArray(data.collections) ||
    data.collections.length > 1
  )
    throw new ReadNextError(502);
  const membership = data.readNextMembership;
  if (
    subjectId &&
    (membership?.subjectId !== subjectId ||
      typeof membership.present !== 'boolean' ||
      (membership.present && !data.collections.length))
  )
    throw new ReadNextError(502);
  if (data.collections.length === 0) return { collectionId: null, revision: 0, membership };
  const row = data.collections[0];
  if (
    !row ||
    row.membershipKind !== 'curated' ||
    row.visibility !== 'private' ||
    row.curatorAccountId !== accountId ||
    !uuid.test(row.id) ||
    !revision(row.revision)
  )
    throw new ReadNextError(502);
  return { collectionId: row.id, revision: row.revision, membership };
}

export async function readNextHeader(client: KernelClient, viewer: ReadNextViewer) {
  const { collectionId, revision } = await selectReadNext(client, viewer);
  return { collectionId, revision };
}

/** Check an exact book independently of queue length, visible summaries or repeated occurrences. */
export async function readNextMembership(client: KernelClient, viewer: ReadNextViewer, subjectId: string) {
  const { collectionId, revision, membership } = await selectReadNext(client, viewer, subjectId);
  if (!membership) throw new ReadNextError(502);
  return { collectionId, revision, subjectId, present: membership.present };
}

export async function readNextPage(
  client: KernelClient,
  viewer: ReadNextViewer,
  { cursor, limit = 20 }: { cursor?: string; limit?: number } = {},
): Promise<ReadNextPage> {
  if ((cursor !== undefined && !validCursor(cursor)) || !Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new ReadNextError(400);
  const owner = { ...viewer };
  const header = await readNextHeader(client, owner);
  const { collectionId } = header;
  if (!collectionId) {
    if (cursor) throw new ReadNextError(409);
    return { ...header, members: [], next: null };
  }
  const result = await client.collections({ collectionId }).members.get({
    query: { view: 'FULL', limit, ...(cursor && { cursor }) },
    ...options(owner),
  });
  checkBookRead(owner, result);
  const { status, data } = result;
  if (status !== 200) throw new ReadNextError(status === 202 ? 503 : status);
  if (
    !data ||
    !('members' in data) ||
    !Array.isArray(data.members) ||
    data.members.length > limit ||
    (data.next !== null && (!validCursor(data.next) || data.next === cursor))
  )
    throw new ReadNextError(502);
  const seen = new Set<string>();
  const members = data.members.map((member): ReadNextMember => {
    if (
      !member ||
      !('id' in member) ||
      !uuid.test(member.id) ||
      seen.has(member.id) ||
      (member.note !== null && typeof member.note !== 'string')
    )
      throw new ReadNextError(502);
    seen.add(member.id);
    const { id, target, subjectId, subject, note } = member;
    // A summary can describe a merge survivor. Never turn it into an action on a different edition.
    if (!isCatalogueTarget(target) || target.id !== subjectId || !subject || subject.id !== subjectId)
      return { id, note, subjectId: null, type: null, title: member.resource?.title ?? null };
    const title = typeof subject.label === 'string' ? subject.label : (subject.label?.value ?? null);
    return { id, note, subjectId, title, type: subject.type };
  });
  const current = await readNextHeader(client, owner);
  if (current.collectionId !== collectionId || current.revision !== header.revision) throw new ReadNextError(409);
  return { ...header, members, next: data.next };
}

/** Keep the original reviewed revision and key even after a lost reply. Native CAS follows receipt lookup. */
export async function changeReadNext(
  client: KernelClient,
  viewer: ReadNextViewer,
  input: ReadNextChange,
): Promise<{ collectionId: string; revision: number; memberId: string; deletionId?: string }> {
  const owner = { ...viewer };
  const change = { ...input };
  const { idempotencyKey, revision: expected } = change;
  if (
    !['add', 'move', 'remove'].includes(change.action) ||
    !uuid.test(idempotencyKey) ||
    (!revision(expected) && !(change.action === 'add' && expected === 0)) ||
    (change.action === 'add' ? !uuid.test(change.subjectId) : !uuid.test(change.memberId)) ||
    (change.action === 'move' && change.after != null && (!uuid.test(change.after) || change.after === change.memberId))
  )
    throw new ReadNextError(400);
  const { headers, fetch } = options(owner);
  const command = { ...headers, 'idempotency-key': JSON.stringify(idempotencyKey) };
  const current = await readNextHeader(client, owner);
  if (change.action === 'add') {
    try {
      await requireBook(client, change.subjectId, owner.signal, owner.authorization);
    } catch (error) {
      if (error instanceof BookShelfError) throw new ReadNextError(error.status === 308 ? 409 : error.status);
      throw error;
    }
  }
  let { collectionId } = current;
  let previous = expected;
  if (expected === 0) {
    // Creation and append have independent native grants and receipt namespaces.
    const result = await client.collections.post(
      { title: 'Read next', visibility: 'private', readNextFor: owner.accountId },
      { headers: command, fetch },
    );
    if (result.status !== 201 || !result.data) throw writeFailure(result);
    const { collection } = result.data;
    if (
      collection.membershipKind !== 'curated' ||
      collection.curatorAccountId !== owner.accountId ||
      collection.visibility !== 'private' ||
      collection.revision !== 1 ||
      !uuid.test(collection.id) ||
      (collectionId && collection.id !== collectionId)
    )
      throw new ReadNextError(502);
    collectionId = collection.id;
    previous = collection.revision;
  }
  if (!collectionId) throw new ReadNextError(409);
  const members = client.collections({ collectionId }).members;
  const guarded = { headers: { ...command, 'if-match': '"' + previous + '"' }, fetch };
  if (change.action === 'remove') {
    const result = await members({ memberId: change.memberId }).delete(undefined, {
      query: { revision: previous },
      headers: command,
      fetch,
    });
    if (result.status !== 204 || result.error) throw writeFailure(result);
    const receipt = collectionDeletionReceipt(result.response.headers, true);
    if (!receipt || receipt.revision <= previous) throw new ReadNextError(502);
    return { collectionId, memberId: change.memberId, ...receipt };
  }
  const result =
    change.action === 'add'
      ? await members.post(
          { target: { family: 'subject', id: change.subjectId }, expectedVisibility: 'private' },
          guarded,
        )
      : await members({ memberId: change.memberId }).$move.post(
          change.after === undefined ? {} : { after: change.after },
          guarded,
        );
  if (result.status !== (change.action === 'add' ? 201 : 200) || !result.data) throw writeFailure(result);
  const member = result.data.member;
  const next = receiptRevision(result.response, 'Library-Collection-Revision', previous);
  if (
    !uuid.test(member.id) ||
    (change.action === 'add' ? member.subjectId !== change.subjectId : member.id !== change.memberId)
  )
    throw new ReadNextError(502);
  return { collectionId, memberId: member.id, revision: next };
}
