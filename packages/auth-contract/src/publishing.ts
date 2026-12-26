/** This profile is a ceiling for a signed-in automation, never authority to act as an author. */
export const PUBLISHER_CLIENT_ID = 'rezics-publisher';
export const PUBLISHER_SCOPES = Object.freeze([
  'publishing_grant:read',
  'publishing_grant:claim',
  'realm:read',
  'realm:participate',
  'thread:read',
  'thread:create',
  'post:read',
  'post:create',
] as const);

/** Dedicated deployments enroll this key class through native credential effects.
 * Key IDs are covered by the signature and looked up in the subject's own registry. */
export const PUBLISHER_KEY_PREFIX = 'publisher-';
export function publisherKeyVersion(kid: string): string | undefined {
  return /^publisher-(0|[1-9][0-9]{0,18})-[A-Za-z0-9_-]{43}$/.exec(kid)?.[1];
}

export function isPublisherKeyId(kid: string): boolean {
  return publisherKeyVersion(kid) !== undefined;
}
