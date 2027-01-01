import { IndirectSubjectBirth, subjectBirthInstall } from '../../command/subject-installation.ts';
import { HistoryReceiptTooLargeError } from '../contract/errors.ts';
import { jsonParameter } from '../../database/json.ts';
import { captureAgentIdentityInventory, finalizeAgentIdentityInventory } from './agent-identity-inventory.ts';
import { hasCommandRecordSourceSet, recordScopedSourceSetCopies, type ScopedHistoryCopy } from './record-source-set.ts';
import { recordAgentIdentityCopy, releaseAgentIdentitySource } from './agent-identity-source.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { currentCommand } from '../../command/command.ts';
import { boundCommandHistoryEvidence, releaseCommandHistoryEvidence } from '../command-evidence.ts';
export { bindCommandHistoryEvidence, commandHistoryIdentityAccounts } from '../command-evidence.ts';
import { guardHistoryAccounts } from './gates.ts';
import insert from './record.sql';
import {
  beginRecordHistorySerialization,
  commandRecordSources,
  recordRecordHistoryCopy,
  releaseCommandRecordSources,
} from './record-source.ts';
import { commandAgentIdentitySource } from '../application/identity.ts';
import {
  COMMAND_HISTORY_KINDS,
  type CommandHistoryKind,
  type CommandHistoryScopes,
  type HistoryScope,
  MAX_HISTORY_PAYLOAD_BYTES,
  classifyEvent,
  encodeLocator,
  unionHistoryScope,
  validateScope,
} from '../contract/index.ts';

let commandKindTable: Map<string, number> | undefined;
/** Built on first use: module initialisers never read another module's bindings. */
const commandKinds = (): Map<string, number> =>
  (commandKindTable ??= new Map<string, number>(Object.entries(COMMAND_HISTORY_KINDS)));
/** Startup-only receiving port. IDs are permanent owner-assigned values, never registration ordinals. */
export function registerCommandHistoryKind(kind: string, id: number): void {
  if (
    !/^[a-z][a-z0-9_:.-]{0,95}$/.test(kind) ||
    !Number.isInteger(id) ||
    id < 1000 ||
    id > 0xffffffff ||
    commandKinds().has(kind) ||
    [...commandKinds().values()].includes(id)
  )
    throw new TypeError('Invalid or duplicate permanent history command kind');
  commandKinds().set(kind, id);
}
export function commandHistoryKind(id: number): string | undefined {
  return [...commandKinds()].find(([, value]) => value === id)?.[0];
}
export const COMMAND_HISTORY_COVERAGE = Object.freeze({
  delivered: Object.freeze([
    'access.account.preferences',
    'access.private_file.change',
    'access.trash.change',
    'content.contribution.claim',
    'content.drive.recover',
    'access.external-identity.link',
    'access.external-identity.unlink',
    'access.agent-claim.create',
    'access.agent-claim.visibility',
    'access.agent-claim.release',
    'access.agent-claim.revoke',
    'access.agent-verification.request',
    'access.agent-verification.withdraw',
    'access.agent-verification.approve',
    'access.agent-verification.reject',
    'library.entry.retention.purge',
    'content.board.watch',
    'content.watch.remove',
    'content.thread.reading_position.set',
    'content.thread.read_frontier.set',
    'content.discussion_list.set',
    'content.discussion_view.change',
    'content.thread.community_poll.ballot',
    'content.page.change',
    'content.favorite.change',
    'content.knowledge.memo.create',
    'content.knowledge.memo.revise',
    'content.knowledge.memo.trash',
    'content.knowledge.memo.restore',
    'content.knowledge.table.create',
    'content.knowledge.table.revise',
    'content.knowledge.table.rename',
    'content.knowledge.table.delete',
    'content.knowledge.memo.replace_views',
    'content.manuscript.set_title_editor',
    'content.manuscript.edit_title',
    'content.manuscript.set_order_editor',
    'content.manuscript.reorder_chapters',
    'library.collection.publication.begin',
    'library.collection.publish-selected',
    'library.collection.publication.activate',
    'library.resource.put',
    'library.hosted_reading.save',
    'library.hosted_reading.clear',
    'library.hosted_reading.restore',
    'progress_session.start',
    'progress_session.record',
  ]),
  missing: Object.freeze([
    'other command producer and consumer conversion',
    'complete outbox producer and consumer coverage',
    'pre-serialization scoped durable execution and owner conversion',
    'unverified pre-installation historical producers',
  ]),
  complete: false,
});
type Declaration = CommandHistoryScopes & { kind: CommandHistoryKind | undefined; partition: number };
const declarations = new WeakMap<CommandTransaction, Declaration>();

/** Native owners declare subjects/related parties before their first write. Automatic identity
 * roles are separate and come from the authorization that admitted this exact attempt. */
export async function declareCommandHistory(
  tx: CommandTransaction,
  kind: CommandHistoryKind,
  scopes: CommandHistoryScopes,
): Promise<void> {
  const command = currentCommand(tx);
  if (!commandKinds().has(kind) || declarations.has(tx))
    throw new TypeError('Invalid or repeated command history declaration');
  const identity = boundCommandHistoryEvidence(tx);
  if (!identity) throw new TypeError('Missing command history evidence: verified actor/principal/human/delegate');
  if (scopes.events.length > 1000) throw new TypeError('Too many history event scopes');
  const response = unionHistoryScope(
    'command-receipt/v1',
    validateScope('command-receipt/v1', scopes.response).accounts,
    identity,
  );
  const events = scopes.events.map((scope) =>
    unionHistoryScope('outbox-event/v1', validateScope('outbox-event/v1', scope).accounts, identity),
  );
  // The cap applies to the entire production unit, not independently to each artifact.
  const all = unionHistoryScope('command-receipt/v1', response.accounts, ...events.map((scope) => scope.accounts));
  const install = subjectBirthInstall(tx);
  if (install) {
    if (all.accounts.length !== 1 || all.accounts[0]?.accountId !== command.basis?.actorAccountId)
      throw new IndirectSubjectBirth();
    install.operations.history = () => guardHistoryAccounts(tx, command.partition, all.accounts);
  } else await guardHistoryAccounts(tx, command.partition, all.accounts);
  declarations.set(tx, { kind, partition: command.partition, response, events });
}

/** A verified native command can emit outbox copies without producing a command receipt. */
export async function declareEventHistory(tx: CommandTransaction, events: readonly HistoryScope[]): Promise<void> {
  const command = currentCommand(tx);
  const identity = boundCommandHistoryEvidence(tx);
  if (!identity || declarations.has(tx) || !events.length || events.length > 1000)
    throw new TypeError('Invalid event-only history declaration');
  const scopes = events.map((scope) =>
    unionHistoryScope('outbox-event/v1', validateScope('outbox-event/v1', scope).accounts, identity),
  );
  // A native multi-voter maintenance page has no shared actor. Require
  // explicit evidence and a nonempty owner scope on every individual slot.
  // No voter from a different slot becomes an automatic identity role.
  if (
    !identity.length &&
    (command.basis !== null || command.authorization !== null || scopes.some((scope) => !scope.accounts.length))
  )
    throw new TypeError('Missing native event role');
  const roles = unionHistoryScope('outbox-event/v1', ...scopes.map((scope) => scope.accounts));
  await guardHistoryAccounts(tx, command.partition, roles.accounts);
  declarations.set(tx, {
    kind: undefined,
    partition: command.partition,
    response: { artifactType: 'command-receipt/v1', accounts: [] },
    events: scopes,
  });
}

export function validateCommandHistoryScope(
  tx: CommandTransaction,
  kind: string | undefined,
  events: readonly { type: string }[],
): void {
  captureAgentIdentityInventory(tx, kind, events);
  beginRecordHistorySerialization(tx);
  const identitySource = commandAgentIdentitySource(tx);
  if (identitySource) {
    if (declarations.has(tx) || identitySource.kind !== kind)
      throw new TypeError('Conflicting original identity command history declaration');
    declarations.set(tx, {
      kind: identitySource.kind,
      partition: currentCommand(tx).partition,
      response: { artifactType: 'command-receipt/v1', accounts: identitySource.accounts },
      events: events.map(() => ({ artifactType: 'outbox-event/v1', accounts: identitySource.accounts })),
    });
  }
  const declaration = declarations.get(tx);
  if (!declaration && (commandRecordSources(tx).length || hasCommandRecordSourceSet(tx)))
    throw new TypeError('Record sources require native command history serialization');
  if (!declaration && (kind === undefined || !commandKinds().has(kind))) return;
  if (!declaration || declaration.kind !== kind || declaration.events.length !== events.length)
    throw new TypeError('Missing or mismatched command history declaration');
  if (declaration.kind === undefined && (commandRecordSources(tx).length || hasCommandRecordSourceSet(tx)))
    throw new TypeError('Record source serialization requires a command receipt');
  for (const event of events) classifyEvent(event.type);
}

export function validateCommandHistory(
  tx: CommandTransaction,
  kind: string | undefined,
  response: unknown,
  events: readonly unknown[],
) {
  const declaration = declarations.get(tx);
  if (!declaration && (commandRecordSources(tx).length || hasCommandRecordSourceSet(tx)))
    throw new TypeError('Record sources require native command history serialization');
  if (!declaration && (kind === undefined || !commandKinds().has(kind))) return;
  if (!declaration || declaration.kind !== kind || declaration.events.length !== events.length)
    throw new TypeError('Missing or mismatched command history declaration');
  for (const [index, payload] of [kind === undefined ? null : response, ...events].entries()) {
    const json = JSON.stringify(payload);
    if (json === undefined || Buffer.byteLength(json) > MAX_HISTORY_PAYLOAD_BYTES) {
      if (index === 0 && json !== undefined) throw new HistoryReceiptTooLargeError();
      throw new TypeError('History payload exceeds the 64 KiB limit');
    }
  }
  return {
    ...(kind === undefined ? {} : { commandKindId: commandKinds().get(kind)! }),
    receiptRoles: declaration.response.accounts.length,
    eventRoles: declaration.events.map((scope) => scope.accounts.length),
  };
}

/** The association always runs after the native fence. An ordered Subject
 * installation must confirm its predicted position before COMMIT. */
export async function recordCommandHistory(
  tx: CommandTransaction,
  input:
    | { position: bigint }
    | {
        principal: { kind: 'account' | 'anonymous'; id: string };
        kind: string;
        storageKey: string;
        position: bigint;
      },
): Promise<void> {
  const declaration = declarations.get(tx);
  if (!declaration) return;
  if (!('kind' in input)) {
    if (declaration.kind !== undefined) throw new TypeError('Missing declared receipt coordinates');
    for (const [eventSeq, scope] of declaration.events.entries()) {
      const locator = encodeLocator({
        artifactType: 'outbox-event/v1',
        partitionNo: declaration.partition,
        position: input.position,
        eventSeq,
      });
      await insert.run(tx, {
        partition_no: declaration.partition,
        artifact_type: scope.artifactType,
        locator: Buffer.from(locator),
        accounts: jsonParameter(scope.accounts),
      });
    }
    return;
  }
  if (declaration.kind !== input.kind) throw new TypeError('History receipt kind changed');
  // Consume the actual receipt codec's persisted rk1 representation; never derive a second HMAC.
  const [namespace, version, mac] = input.storageKey.split('.');
  const token = Buffer.from(mac ?? '', 'base64url');
  if (namespace !== 'rk1' || !/^(0|[1-9]\d*)$/.test(version ?? '') || Number(version) > 255 || token.length !== 32)
    throw new TypeError('History requires a native tokenized receipt key');
  const receipt = encodeLocator({
    artifactType: 'command-receipt/v1',
    partitionNo: declaration.partition,
    principalKind: input.principal.kind,
    principalId: input.principal.id.toLowerCase(),
    commandKindId: commandKinds().get(declaration.kind)!,
    keyVersion: Number(version),
    keyToken: token.toString('hex'),
  });
  // The native set and explicit record sources are mutually exclusive. One original
  // can bind all generated receipt/event coordinates in this transaction.
  const setCopies: ScopedHistoryCopy[] | undefined =
    hasCommandRecordSourceSet(tx) && !commandAgentIdentitySource(tx) ? [] : undefined;
  const eventLocator = (eventSeq: number) =>
    encodeLocator({
      artifactType: 'outbox-event/v1',
      partitionNo: declaration.partition,
      position: input.position,
      eventSeq,
    });
  if (setCopies) {
    beginRecordHistorySerialization(tx);
    const append = (scope: HistoryScope, locator: Uint8Array) =>
      setCopies.push({ artifactType: scope.artifactType, locator: Buffer.from(locator), accounts: scope.accounts });
    append(declaration.response, receipt);
    declaration.events.forEach((scope, index) => append(scope, eventLocator(index)));
    await recordScopedSourceSetCopies(tx, setCopies, input.position);
    return finalizeAgentIdentityInventory(tx, input.position);
  }
  const write = async (scope: HistoryScope, locator: Uint8Array) => {
    await insert.run(tx, {
      partition_no: declaration.partition,
      artifact_type: scope.artifactType,
      locator: Buffer.from(locator),
      accounts: jsonParameter(scope.accounts),
    });
    const { decodeLocator } = await import('../contract/locator.ts');
    const nativeLocator = decodeLocator(scope.artifactType, locator);
    await recordRecordHistoryCopy(tx, nativeLocator, input.position);
    await recordAgentIdentityCopy(
      tx,
      {
        partition: declaration.partition,
        locator: nativeLocator,
        accounts: scope.accounts,
      },
      input.position,
    );
  };
  await write(declaration.response, receipt);
  for (let eventSeq = 0; eventSeq < declaration.events.length; eventSeq++)
    await write(declaration.events[eventSeq]!, eventLocator(eventSeq));
  await finalizeAgentIdentityInventory(tx, input.position);
}

export function releaseCommandHistory(tx: CommandTransaction): void {
  releaseAgentIdentitySource(tx);
  releaseCommandRecordSources(tx);
  releaseCommandHistoryEvidence(tx);
  declarations.delete(tx);
}

/** Durable work locator for an admitted scoped Work request. The native record writer owns the statement. */
export async function recordDurableWorkLocator(
  tx: CommandTransaction,
  input: { partition: number; custodyId: string; scope: HistoryScope },
): Promise<void> {
  await insert.run(tx, {
    partition_no: input.partition,
    artifact_type: 'durable-work/v1',
    locator: Buffer.from(encodeLocator({ artifactType: 'durable-work/v1', workId: input.custodyId })),
    accounts: jsonParameter(input.scope.accounts),
  });
}
