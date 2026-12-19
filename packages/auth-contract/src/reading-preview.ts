import { developerRedirectUri, isDeveloperClientId, validDeveloperClaims } from './developer.ts';

/** Only the first-party, interactive preview uses this profile. */
export const AUTH_READING_PREVIEW_CLIENT_ID = 'rezics-auth-reading-preview';
export const AUTH_READING_PREVIEW_SCOPES = Object.freeze(['library_entry:read', 'subject:read'] as const);

export type ConnectReadingStatus = {
  subject_id: string;
  subject_type: 'schema:Book' | 'bf:Instance';
  state: string;
};
export type ConnectReadingPreview = ConnectReadingStatus & { title: string };

export function isConnectBookId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(value)
  );
}
function text(value: unknown, limit: number): value is string {
  return (
    typeof value === 'string' &&
    value.length <= limit &&
    !!value.trim() &&
    !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)
  );
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function fields(value: Record<string, unknown>): boolean {
  return (
    isConnectBookId(value.subject_id) &&
    (value.subject_type === 'schema:Book' || value.subject_type === 'bf:Instance') &&
    text(value.state, 128)
  );
}
export function validConnectReadingStatus(value: unknown): value is ConnectReadingStatus {
  return record(value) && Object.keys(value).sort().join(',') === 'state,subject_id,subject_type' && fields(value);
}
export function validConnectReadingPreview(value: unknown): value is ConnectReadingPreview {
  return (
    record(value) &&
    Object.keys(value).sort().join(',') === 'state,subject_id,subject_type,title' &&
    fields(value) &&
    text(value.title, 1024)
  );
}

const localReview = '/connect/authorize?';
const prefix = '/step-up?reading=1&return_to=';
const names = [
  'client_id',
  'redirect_uri',
  'response_type',
  'scope',
  'nonce',
  'state',
  'code_challenge',
  'code_challenge_method',
  'subject_id',
];

/** A private preview may resume exactly one local authorization request. The issuer still
 * admits the client and callback independently before any private read. */
export function readingStepUpTarget(query: string): string {
  if (!query || query.length > 2048 || /[^\x21-\x7e]|#/.test(query) || query.startsWith('?')) return '/security';
  const params = new URLSearchParams(query);
  const get = (name: string) => params.get(name) ?? '';
  const scopes = get('scope').split(' ');
  const claims = scopes.filter((value) => value !== 'openid');
  if (
    params.size !== names.length ||
    names.some((name) => !get(name)) ||
    !isDeveloperClientId(get('client_id')) ||
    !isConnectBookId(get('subject_id')) ||
    !claims.includes('reading_status') ||
    !validDeveloperClaims(claims) ||
    scopes.length !== claims.length + 1 ||
    get('response_type') !== 'code' ||
    get('code_challenge_method') !== 'S256' ||
    !/^[A-Za-z0-9_-]{43}$/.test(get('code_challenge')) ||
    !['state', 'nonce'].every((name) => /^[A-Za-z0-9_-]{22,128}$/.test(get(name))) ||
    developerRedirectUri(get('redirect_uri')) !== get('redirect_uri')
  )
    return '/security';
  return prefix + encodeURIComponent(localReview + query);
}

export function readingStepUpReturn(query: string): string | null {
  const target = new URLSearchParams(query).get('return_to');
  if (!target?.startsWith(localReview)) return null;
  const requested = query.startsWith('?') ? query.slice(1) : query;
  return '/step-up?' + requested === readingStepUpTarget(target.slice(localReview.length)) ? target : null;
}
