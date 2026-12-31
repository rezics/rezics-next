import { isDeepStrictEqual } from 'node:util';
import { verifyCurrentHistoryReceiving } from '../history/application/receiving.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  COMMAND_HISTORY_KINDS,
  encodeLocator,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryLocator,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../history/contract/index.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { libraryCommandReceiptDigest } from './command-receipt-digest.ts';
import { HOSTED_READING_CHANGED_EVENT } from './contract/hosted-reading.ts';
import { hostedReadingUuid, validateHostedReadingClear, validateHostedReadingSave } from './hosted-reading-validate.ts';
import byEvent from './erasure-publication-by-event.sql';
import original from './hosted-reading-history-source.sql';
import inverse from './hosted-reading-history-roles.sql';

const commands = [
  'library.hosted_reading.save',
  'library.hosted_reading.clear',
  'library.hosted_reading.restore',
] as const;
type Kind = (typeof commands)[number];
type Receipt = Extract<HistoryLocator, { artifactType: 'command-receipt/v1' }>;
const missing = { ready: false, gap: 'library-hosted-reading-original-unavailable' } as const;
const request = /^urn:rezics:request:([0-9a-f-]{36}):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function storageKey(key: Receipt) {
  return 'rk1.' + key.keyVersion + '.' + Buffer.from(key.keyToken, 'hex').toString('base64url');
}

async function commandFor(tx: HistoryTransaction, { partition, locator }: HistoryArtifact, actorId: string) {
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== partition) return;
  if (locator.artifactType === 'command-receipt/v1') {
    const kind = commands.find((name) => COMMAND_HISTORY_KINDS[name] === locator.commandKindId);
    if (kind && locator.principalKind === 'account' && locator.principalId === actorId && locator.keyVersion <= 255)
      return { kind, key: locator };
    return;
  }
  if (locator.eventSeq !== 0) return;
  const rows = await byEvent.run(tx, { partition_no: partition, position: locator.position.toString() });
  const row = rows[0];
  if (rows.length !== 1 || !row) return;
  const kind = commands.find((name) => name === row.kind);
  const token = /^rk1\.(0|[1-9][0-9]{0,2})\.([A-Za-z0-9_-]{43})$/.exec(row.storageKey);
  if (!kind || !token || Number(token[1]) > 255) return;
  const key: Receipt = {
    artifactType: 'command-receipt/v1',
    partitionNo: partition,
    principalKind: 'account',
    principalId: actorId,
    commandKindId: COMMAND_HISTORY_KINDS[kind],
    keyVersion: Number(token[1]),
    keyToken: Buffer.from(token[2]!, 'base64url').toString('hex'),
  };
  if (storageKey(key) === row.storageKey) return { kind, key };
}

function revision(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

/** Reconstruct the exact canonical input from the still-present pair. A
 * chapter address and its private position are never account references. */
export function matchesHostedReadingReceipt(
  kind: Kind,
  actorId: string,
  basis: { clientId: string; requestedBy: string | null },
  subjectId: string,
  next: string,
  response: unknown,
  digest: string,
): boolean {
  if (!revision(next) || !hostedReadingUuid(subjectId) || !response || typeof response !== 'object') return false;
  const expectedRevision = (BigInt(next) - 1n).toString();
  const identity = { principal: { kind: 'account' as const, id: actorId }, basis };
  try {
    if (kind === 'library.hosted_reading.clear') {
      const input = validateHostedReadingClear({ subjectId, expectedRevision });
      return (
        isDeepStrictEqual(response, { subjectId, cleared: true }) &&
        libraryCommandReceiptDigest(identity, kind, input) === digest
      );
    }
    if (kind === 'library.hosted_reading.restore') {
      if (!('deletionId' in response) || typeof response.deletionId !== 'string') return false;
      const { deletionId } = response;
      return (
        basis.requestedBy === null &&
        BigInt(next) >= 3n &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(deletionId) &&
        isDeepStrictEqual(response, { restored: true, deletionId }) &&
        libraryCommandReceiptDigest(identity, kind, { kind: 'library_hosted_reading', id: subjectId, deletionId }) ===
          digest
      );
    }
    if (!('address' in response) || !response.address || typeof response.address !== 'object') return false;
    const input = validateHostedReadingSave({ ...response.address, subjectId, expectedRevision });
    const { expectedRevision: previous, subjectId: selected, ...address } = input;
    return (
      previous === expectedRevision &&
      isDeepStrictEqual(response, { subjectId: selected, revision: next, address }) &&
      libraryCommandReceiptDigest(identity, kind, input) === digest
    );
  } catch {
    return false;
  }
}

async function ready(
  tx: HistoryTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  name: Kind | typeof HOSTED_READING_CHANGED_EVENT,
) {
  const { accounts, locator, partition } = artifact;
  const actor = accounts.find((ref) => ref.roles & bits.actor);
  if (
    !actor ||
    partitionOf(actor.accountRoute) !== partition ||
    barrier.version !== 1 ||
    !accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)
  )
    return missing;
  const command = await commandFor(tx, artifact, actor.accountId);
  if (
    !command ||
    (locator.artifactType === 'command-receipt/v1' ? name !== command.kind : name !== HOSTED_READING_CHANGED_EVENT)
  )
    return missing;
  const { kind, key } = command;
  const source = await original.run(tx, {
    partition_no: partition,
    actor_id: actor.accountId,
    command_kind: kind,
    kind_id: key.commandKindId,
    storage_key: storageKey(key),
    owner_count: accounts.length,
    barrier_route: barrier.accountRoute,
    barrier_id: barrier.accountId,
    barrier_at: barrier.at,
  });
  if (
    !source ||
    !source.clientId ||
    typeof source.digest !== 'string' ||
    (locator.artifactType === 'outbox-event/v1' && source.position !== locator.position.toString())
  )
    return missing;
  const { clientId, requestedBy, subjectId } = source;
  const principal = requestedBy === null ? actor.accountId : request.exec(requestedBy)?.[1];
  const delegated = principal !== actor.accountId;
  const actorRoles = bits.actor | bits.owner | (delegated ? bits.delegate : bits.principal);
  if (
    !principal ||
    accounts.length !== (delegated ? 2 : 1) ||
    accounts.some((a) => routeOf(a.accountId) !== a.accountRoute) ||
    (actor.roles & ~bits['acting-human']) !== actorRoles ||
    (delegated && !accounts.some((a) => a.accountId === principal && a.roles === bits.principal))
  )
    return missing;

  // Consume the receipt first. Its digest authenticates the subject and
  // the revision increment even when clearing the checkpoint returned no revision.
  if (source.event === 'present' && (!hostedReadingUuid(subjectId) || !revision(source.revision))) return missing;
  if (
    source.receipt === 'present' &&
    (locator.artifactType !== 'command-receipt/v1' ||
      !source.body ||
      !subjectId ||
      !source.revision ||
      !matchesHostedReadingReceipt(
        kind,
        actor.accountId,
        { clientId, requestedBy },
        subjectId,
        source.revision,
        JSON.parse(source.body),
        source.digest,
      ))
  )
    return missing;

  const event = {
    artifactType: 'outbox-event/v1',
    partitionNo: partition,
    position: BigInt(source.position),
    eventSeq: 0,
  } as const;
  const roles = await inverse.run(tx, {
    partition_no: partition,
    receipt: Buffer.from(encodeLocator(key)),
    event: Buffer.from(encodeLocator(event)),
  });
  for (const copy of [key, event]) {
    const rows = roles.filter((row) => row.kind === copy.artifactType);
    if (
      rows.length !== accounts.length ||
      !accounts.every((a) =>
        rows.some(
          (r) =>
            r.version === 1 && r.accountId === a.accountId && r.accountRoute === a.accountRoute && r.roles === a.roles,
        ),
      )
    )
      return missing;
    const state = copy === key ? source.receipt : source.event;
    if (state === 'present') {
      if (rows.some((r) => r.state !== 'pending' || r.proof !== null)) return missing;
    } else {
      // A delegate or the owner may have erased the physical copy first.
      const prior = rows.find((r) => r.state === 'minimized' && r.proof === r.accountId && r.erasedAt);
      if (
        !prior?.erasedAt ||
        !(await verifyCurrentHistoryReceiving(
          tx,
          { accountRoute: prior.accountRoute, accountId: prior.accountId, version: 1, at: prior.erasedAt },
          { partition, accounts, locator: copy },
        ))
      )
        return missing;
    }
  }
  return { ready: true } as const;
}

export function registerHostedReadingHistory(history: HistoryRegistry) {
  for (const name of [...commands, HOSTED_READING_CHANGED_EVENT] as const)
    history.registerOwner({
      name,
      artifactType: name === HOSTED_READING_CHANGED_EVENT ? 'outbox-event/v1' : 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      readiness: (tx, artifact, barrier) => ready(tx, artifact, barrier, name),
    });
}
