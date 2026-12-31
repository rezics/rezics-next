import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { acceptsProfileDecimal } from '@rezics/progress';
import { routeOf } from '../route/contract.ts';
import { libraryCommandReceiptDigest } from './command-receipt-digest.ts';

function routedId(value: unknown): value is string {
  return typeof value === 'string' && routeOf(value) !== null;
}

// The native asSession result has 16 required fields. Reject extra measures and unknown extensions.
function singleSession(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 16;
}

/** History holds the barrier, single human owner, exact receipt and write basis.
 * Classify its bounded original response without consulting a mutable profile or a surviving session. */
export function isWebsiteProgressRecordReceipt(
  input: Readonly<{
    kind: 'progress_session.record' | 'progress_session.start';
    accountId: string;
    transactionId: string;
    clientId: string | null;
    requestedBy: string | null;
    requestDigest: string;
    response: unknown;
  }>,
): boolean {
  const { accountId, transactionId, clientId, requestedBy, response } = input;
  const route = routeOf(accountId);
  if (
    clientId !== WEBSITE_CLIENT_ID ||
    requestedBy !== null ||
    route === null ||
    !routedId(transactionId) ||
    !singleSession(response) ||
    response.accountId !== accountId ||
    response.transactionId !== transactionId ||
    typeof response.id !== 'string' ||
    routeOf(response.id) !== route ||
    !routedId(response.subjectId) ||
    (response.versionSubjectId !== null && !routedId(response.versionSubjectId)) ||
    response.mode !== 'scalar_amount' ||
    response.unit !== 'percent' ||
    response.total !== null ||
    response.locator !== null ||
    response.position !== null ||
    response.completedUnitCount !== 0 ||
    response.state !== 'active' ||
    response.completedAt !== null ||
    typeof response.startedAt !== 'string' ||
    new Date(response.startedAt).toJSON() !== response.startedAt ||
    typeof response.revision !== 'number' ||
    !Number.isSafeInteger(response.revision) ||
    response.revision < 1 ||
    response.revision > 2_147_483_647
  )
    return false;

  const identity = { principal: { kind: 'account' as const, id: accountId }, basis: { clientId, requestedBy } };
  if (input.kind === 'progress_session.start')
    return (
      response.revision === 1 &&
      response.amount === null &&
      input.requestDigest ===
        libraryCommandReceiptDigest(identity, input.kind, {
          subjectId: response.subjectId,
          versionSubjectId: response.versionSubjectId,
          mode: response.mode,
          unit: response.unit,
          total: response.total,
        })
    );

  // An addressed measure can return the same session. Match only the bare, one-revision command.
  return (
    input.kind === 'progress_session.record' &&
    response.revision >= 2 &&
    acceptsProfileDecimal({ minimum: '0', maximum: '100', precision: 2 }, response.amount) &&
    input.requestDigest ===
      libraryCommandReceiptDigest(identity, input.kind, {
        sessionId: response.id,
        revision: response.revision - 1,
        amount: response.amount,
      })
  );
}
