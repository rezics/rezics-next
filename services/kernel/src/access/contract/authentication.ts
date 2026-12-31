/** Shared authentication error identity, independent of native authorization. */
export class AuthenticationError extends Error {
  readonly status: 400 | 401;
  readonly challenge: string;

  constructor(status: 400 | 401, challenge: string) {
    super('Authentication failed');
    this.name = 'AuthenticationError';
    this.status = status;
    this.challenge = challenge;
  }
}

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const referencePattern = new RegExp(`^urn:rezics:request:(${uuid}):(${uuid})$`);

/** Parse the reference only. Authorization must still resolve the native assignment. */
export function parseDelegationReference(value: string): { principalId: string; requestId: string } | null {
  const match = typeof value === 'string' ? referencePattern.exec(value) : null;
  return match && match[0] === value ? { principalId: match[1]!, requestId: match[2]! } : null;
}

/** Identify the principal for a separate grant or independence check. The reference proves no grant. */
export function exposureGrantPrincipalId(requestedBy: string): string | undefined {
  return parseDelegationReference(requestedBy)?.principalId;
}
