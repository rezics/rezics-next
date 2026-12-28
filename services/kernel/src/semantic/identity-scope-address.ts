import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { LibraryScopeEffectSeal } from '../library/identity-scope-effects.ts';
import type { NativeSourceIdentity } from '../library/native-source-custody.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import type * as S from './identity-scope-types.ts';

export const digest = (v: object) =>
  createHash('sha256')
    .update(canonicalize(JSON.parse(json(v)))!)
    .digest('hex');

export function libraryScopeSourceKey(
  identity: Pick<NativeSourceIdentity, 'route' | 'collectionId' | 'incarnation' | 'scope'>,
  binding:
    | { accountId: string }
    | Pick<Extract<NativeSourceIdentity, { scope: 'public_output' }>, 'outputGeneration' | 'activation'>,
): string {
  const { route, collectionId, incarnation, scope } = identity;
  return digest({ kind: 'library', route, collectionId, incarnation, scope, ...binding });
}

/** Incarnation identifies the Source; per-effect receiving hints never create a second Source registry. */
export function identityScopeAddress(key: S.IdentityScopeKey): { partition: number; source: string; scope: string } {
  if (
    !key ||
    typeof key.scopeId !== 'string' ||
    Buffer.byteLength(key.scopeId) < 1 ||
    Buffer.byteLength(key.scopeId) > 256
  )
    throw new TypeError('Scoped observations require a bounded native scope ID');
  const source = key.source;
  if (source.kind === 'library') {
    const i = source.identity;
    if (
      routeOf(i.collectionId) !== i.route ||
      !i.incarnation ||
      !Number.isSafeInteger(i.ownerEpoch) ||
      i.ownerEpoch < 1 ||
      (i.scope !== 'public_output' && routeOf(i.accountId) === null) ||
      (i.scope === 'public_output' &&
        (!i.outputGeneration ||
          !i.activation.transactionId ||
          !/^(0|[1-9][0-9]*)$/.test(i.activation.position) ||
          !i.activation.sourceGeneration))
    )
      throw new TypeError('Invalid native Library Source identity');
    const binding =
      i.scope === 'public_output'
        ? { outputGeneration: i.outputGeneration, activation: i.activation }
        : { accountId: i.accountId };
    // CURRENT generation can change. The activation locator and resource incarnation cannot.
    return {
      partition: partitionOf(i.route),
      source: libraryScopeSourceKey(i, binding),
      scope: key.scopeId,
    };
  }
  const i = source.identity;
  if (
    !i.id ||
    !i.configuration ||
    !Number.isInteger(i.partition) ||
    i.partition < 0 ||
    i.partition > 4095 ||
    !Number.isInteger(i.epoch) ||
    i.epoch < 1
  )
    throw new TypeError('Invalid native public Source identity');
  return {
    partition: i.partition,
    source: digest({ kind: source.kind, id: i.id, configuration: i.configuration }),
    scope: key.scopeId,
  };
}

export function params(key: S.IdentityScopeKey): [number, string, string] {
  const k = identityScopeAddress(key);
  return [k.partition, k.source, k.scope];
}

export function persistedSeal(seal: LibraryScopeEffectSeal): LibraryScopeEffectSeal {
  // Serialized brands are locators only. The native verifier MUST resolve the actual committed seal.
  return {
    ...seal,
    key: { ...seal.key, job: { ...seal.key.job, epoch: BigInt(seal.key.job.epoch) } },
    receipt: { ...seal.receipt, position: BigInt(seal.receipt.position) },
  };
}
