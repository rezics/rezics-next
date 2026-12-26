import {
  credentialEffectNotAppliedStatuses,
  credentialEffectResponseByteBudgets,
  credentialEffectResponseLimits,
  isCredentialEffectApprovalExpiry,
  isCredentialEffectApprovalReference,
  isCredentialEffectUuid,
  isPublisherKeyId,
  publisherKeyVersion,
} from '@rezics/auth-contract';
import { authPostBounded } from './api';
import { loadManagementSession, managementSessionMatches } from './management-operations';
import {
  loadOpeningMetadata,
  sameOpeningPage,
  type OpeningInput,
  type OpeningMetadata,
} from './operator-session-opening';

type PublicKey = { kty: 'EC'; crv: 'P-256'; alg: 'ES256'; x: string; y: string; kid: string };
type KeyOperation = { kind: 'key'; kid: string } & ({ publicJwk: PublicKey } | { remove: true });
export type KeyAttempt = {
  input: OpeningInput;
  reviewed: OpeningMetadata;
  credential: KeyOperation;
  binding?: { effectRef: string; digest: string; purpose: 'add-key' | 'remove-key' };
  reference?: string;
  uncertain?: boolean;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function publisherKeyContext(input: OpeningInput, signal: AbortSignal) {
  const session = await loadManagementSession(signal);
  if (session.kind !== 'ready' || !managementSessionMatches(session, input)) return null;
  const page = await loadOpeningMetadata(input, signal);
  return page.kind === 'ready' ? page.metadata : null;
}

/** Reject private material before building any request. The public key ID is
 * the operator relation version and RFC 7638 thumbprint shown by the generator. */
export async function reviewPublisherKey(text: string, remove: boolean, version: string): Promise<KeyOperation | null> {
  if (remove) return isPublisherKeyId(text.trim()) ? { kind: 'key', kid: text.trim(), remove: true } : null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!record(parsed) || Object.keys(parsed).sort().join() !== 'alg,crv,kid,kty,x,y') return null;
    const { x, y, kid } = parsed;
    const coordinate = /^[A-Za-z0-9_-]{43}$/;
    if (
      parsed.kty !== 'EC' ||
      parsed.crv !== 'P-256' ||
      parsed.alg !== 'ES256' ||
      typeof kid !== 'string' ||
      publisherKeyVersion(kid) !== version ||
      typeof x !== 'string' ||
      typeof y !== 'string' ||
      !coordinate.test(x) ||
      !coordinate.test(y)
    )
      return null;
    const canonical = { crv: 'P-256', kty: 'EC', x, y } as const;
    await crypto.subtle.importKey('jwk', canonical, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(canonical)));
    const thumbprint = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    if (!kid.endsWith('-' + thumbprint)) return null;
    return { kind: 'key', kid, publicJwk: { ...canonical, kid, alg: 'ES256' } };
  } catch {
    return null;
  }
}

/** Resume only the last unacknowledged phase under the same key. No cookie,
 * approval reference or key material is written to browser storage. */
export async function applyPublisherKey(
  attempt: KeyAttempt,
  signal: AbortSignal,
): Promise<'refused' | 'unknown' | 'done'> {
  const current = await publisherKeyContext(attempt.input, signal);
  if (!current || !sameOpeningPage(current, attempt.reviewed)) return attempt.uncertain ? 'unknown' : 'refused';
  const key = attempt.input.operationKey;
  const subjectId = current.subject.id;
  const purpose = 'remove' in attempt.credential ? 'remove-key' : 'add-key';
  for (const phase of ['stage', 'approve', 'apply'] as const) {
    if ((phase === 'stage' && attempt.binding) || (phase === 'approve' && attempt.reference)) continue;
    signal.throwIfAborted();
    const body =
      phase === 'stage'
        ? { key, subjectId, credential: attempt.credential }
        : { key, subjectId, ...attempt.binding, ...(phase === 'apply' ? { reference: attempt.reference } : {}) };
    const budget = credentialEffectResponseByteBudgets[phase];
    const response = await authPostBounded(
      '/credential-effects/' + phase,
      body,
      Math.max(
        budget.success,
        budget.error,
        phase === 'approve' ? credentialEffectResponseLimits.approvalReferenceUnits + 128 : 0,
      ),
      signal,
    );
    const value = response.body;
    if (
      !response.ok &&
      record(value) &&
      value.effect_status === 'not_applied' &&
      value.error === 'credential_effect_denied' &&
      credentialEffectNotAppliedStatuses.some((status) => status === response.status) &&
      !attempt.uncertain
    )
      return 'refused';
    if (!response.ok || !record(value)) return 'unknown';
    if (phase === 'stage') {
      if (
        Object.keys(value).sort().join() !== 'digest,effectRef,key,purpose,subjectId' ||
        value.subjectId !== subjectId ||
        value.key !== key ||
        value.purpose !== purpose ||
        typeof value.digest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value.digest) ||
        !isCredentialEffectUuid(value.effectRef)
      )
        return 'unknown';
      attempt.binding = { effectRef: value.effectRef, digest: value.digest, purpose };
    } else if (phase === 'approve') {
      if (
        Object.keys(value).sort().join() !== 'expiresAt,reference' ||
        !isCredentialEffectApprovalReference(value.reference) ||
        !isCredentialEffectApprovalExpiry(value.expiresAt) ||
        Date.parse(value.expiresAt) <= Date.now()
      )
        return 'unknown';
      attempt.reference = value.reference;
    } else {
      return Object.keys(value).sort().join() === 'receiptId,replayed' &&
        isCredentialEffectUuid(value.receiptId) &&
        typeof value.replayed === 'boolean'
        ? 'done'
        : 'unknown';
    }
    attempt.uncertain = false;
  }
  return 'unknown';
}
