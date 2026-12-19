import {
  developerPublication,
  developerRedirectUri,
  isConnectBookId,
  isDeveloperClientId,
  validConnectProfile,
  validConnectReadingPreview,
  validDeveloperClaims,
  validDeveloperName,
  validDeveloperOrganization,
  type ConnectClaimPreview,
  type DeveloperClaim,
  type DeveloperOrganization,
  type DeveloperPublication,
} from '@rezics/auth-contract';

export type ConnectReview = {
  client_id: string;
  account_id: string;
  name: string;
  email: string | null;
  redirect_uri: string;
  testing: boolean;
  organization: DeveloperOrganization | null;
  publication: DeveloperPublication | null;
  connected: boolean;
  until: number;
  review: string;
  claims: ConnectClaimPreview;
  reading?: { subject_id: string; step_up: boolean };
};

function record(value: unknown, count: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === count;
}

function requestedClaims(params: URLSearchParams) {
  const tokens = (params.get('scope') ?? '').split(' ');
  const requested = tokens.filter((token) => token !== 'openid');
  if (tokens.length !== requested.length + 1 || !validDeveloperClaims(requested)) throw new Error();
  const reading = requested.includes('reading_status');
  const required = [
    'client_id',
    'redirect_uri',
    'response_type',
    'scope',
    'state',
    'nonce',
    'code_challenge',
    'code_challenge_method',
  ];
  if (reading) required.push('subject_id');
  if (params.size !== required.length || required.some((name) => !params.get(name))) throw new Error();
  return requested;
}

// Absence means unrequested. Only an explicit null represents a requested but unavailable claim.
function preview(
  value: unknown,
  requested: DeveloperClaim[],
  email: string | null,
  reading: ConnectReview['reading'],
): value is ConnectClaimPreview {
  if (!record(value, requested.length)) return false;
  for (const claim of requested) {
    if (!Object.hasOwn(value, claim)) return false;
    const data = value[claim];
    if (data === null) continue;
    if (claim === 'reading_status') {
      if (!reading || reading.step_up || !validConnectReadingPreview(data) || data.subject_id !== reading.subject_id)
        return false;
    } else if (claim === 'profile') {
      if (!validConnectProfile(data)) return false;
    } else if (!record(data, 2) || email === null || data.email !== email || typeof data.email_verified !== 'boolean')
      return false;
  }
  return true;
}

export function parseConnectReview(value: unknown, query: string): ConnectReview {
  const params = new URLSearchParams(query);
  const requested = requestedClaims(params);
  const subject = params.get('subject_id');
  if (!record(value, subject ? 13 : 12)) throw new Error();
  let reading: ConnectReview['reading'];
  if (subject) {
    const details = value.reading;
    if (
      !isConnectBookId(subject) ||
      !record(details, 2) ||
      details.subject_id !== subject ||
      typeof details.step_up !== 'boolean'
    )
      throw new Error();
    reading = { subject_id: subject, step_up: details.step_up };
  }
  const { client_id, account_id, name, email, redirect_uri, testing, organization, connected, until, review, claims } =
    value;
  if (
    typeof client_id !== 'string' ||
    !isDeveloperClientId(client_id) ||
    client_id !== params.get('client_id') ||
    typeof account_id !== 'string' ||
    !account_id ||
    account_id.length > 128 ||
    typeof name !== 'string' ||
    !validDeveloperName(name) ||
    !(
      email === null ||
      (typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email))
    ) ||
    typeof redirect_uri !== 'string' ||
    redirect_uri !== params.get('redirect_uri') ||
    developerRedirectUri(redirect_uri) !== redirect_uri ||
    typeof testing !== 'boolean' ||
    (organization !== null && !validDeveloperOrganization(organization)) ||
    typeof connected !== 'boolean' ||
    typeof until !== 'number' ||
    !Number.isSafeInteger(until) ||
    until <= 0 ||
    typeof review !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(review) ||
    !preview(claims, requested, email, reading)
  )
    throw new Error();
  const publication = testing ? null : developerPublication(value.publication, redirect_uri);
  if (testing ? value.publication !== null : !publication) throw new Error();
  return {
    client_id,
    account_id,
    name,
    email,
    redirect_uri,
    testing,
    organization,
    publication,
    connected,
    until,
    review,
    claims,
    ...(reading ? { reading } : {}),
  };
}
