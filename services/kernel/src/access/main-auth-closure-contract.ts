import type { AuthReceivingBinding } from '@rezics/auth-contract';
import { fields } from '../command/main-protocol.ts';
import { routeOf } from '../route/contract.ts';
import { ERASURE_PARTICIPANT_VERSION } from './contract/erasure.ts';
import { isMainErasureTime, type MainErasureBarrier } from './main-erasure-contract.ts';

export type MainAuthClosureRequest = MainErasureBarrier & Readonly<{ receiptId: string; minimumAuthnEpoch: string }>;
const receiverKeys = [
  'databaseIdentity',
  'receivingIncarnation',
  'restoreGeneration',
  'ownerInstallation',
  'writerFence',
] as const;

/** Only the shared Auth installation travels. Each store reads and locks its own
 * Source generation, epoch, node and control revision. */
export type MainAuthClosure = Readonly<{
  root: MainAuthClosureRequest;
  receiver: Pick<AuthReceivingBinding, (typeof receiverKeys)[number]>;
  continuationId: string;
  closure: Readonly<{
    nativeObligationId: string;
    closureReceiptId: string;
    physicalClosure: string;
    receivingClosure: string;
  }> | null;
}>;
export type MainAuthClosureReader = (
  request: MainAuthClosureRequest,
  deadline: number,
) => Promise<MainAuthClosure | null>;

const positive = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const bounded = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && Buffer.byteLength(v) <= 256 && !v.includes('\0');

function isReceiver(value: unknown): value is MainAuthClosure['receiver'] {
  return fields(value, [...receiverKeys]) && receiverKeys.every((key) => bounded(value[key]));
}

export function parseMainAuthClosureRequest(value: unknown): MainAuthClosureRequest | null {
  if (!fields(value, ['route', 'accountId', 'version', 'at', 'receiptId', 'minimumAuthnEpoch'])) return null;
  const { route, accountId, version, at, receiptId, minimumAuthnEpoch } = value;
  if (
    typeof route !== 'number' ||
    typeof accountId !== 'string' ||
    routeOf(accountId) !== route ||
    version !== ERASURE_PARTICIPANT_VERSION ||
    !isMainErasureTime(at) ||
    typeof receiptId !== 'string' ||
    routeOf(receiptId) !== route ||
    !positive(minimumAuthnEpoch)
  )
    return null;
  return { route, accountId, version, at, receiptId, minimumAuthnEpoch };
}

export function parseMainAuthClosure(value: unknown, expected: MainAuthClosureRequest): MainAuthClosure | null {
  if (!fields(value, ['root', 'receiver', 'continuationId', 'closure'])) return null;
  const root = parseMainAuthClosureRequest(value.root);
  const { receiver, continuationId, closure } = value;
  if (
    !root ||
    root.route !== expected.route ||
    root.accountId !== expected.accountId ||
    root.version !== expected.version ||
    root.at !== expected.at ||
    root.receiptId !== expected.receiptId ||
    root.minimumAuthnEpoch !== expected.minimumAuthnEpoch ||
    !uuid(continuationId) ||
    !isReceiver(receiver)
  )
    return null;
  const source = { root, receiver, continuationId };
  if (closure === null) return { ...source, closure: null };
  if (!fields(closure, ['nativeObligationId', 'closureReceiptId', 'physicalClosure', 'receivingClosure'])) return null;
  const { nativeObligationId, closureReceiptId, physicalClosure, receivingClosure } = closure;
  if (
    !positive(nativeObligationId) ||
    !uuid(closureReceiptId) ||
    !bounded(physicalClosure) ||
    !bounded(receivingClosure)
  )
    return null;
  return { ...source, closure: { nativeObligationId, closureReceiptId, physicalClosure, receivingClosure } };
}
