import {
  developerPublication,
  developerRedirectUri,
  isDeveloperClientId,
  validConnectProfile,
  validDeveloperClaims,
  validDeveloperName,
  validDeveloperOrganization,
  type ConnectClaimPreview,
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
};

function record(value: unknown, count: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === count;
}

// Absence means unrequested. Only an explicit null represents a requested but unavailable claim.
function preview(value: unknown, params: URLSearchParams, email: string | null): value is ConnectClaimPreview {
  const scope = params.getAll('scope');
  if (scope.length !== 1) return false;
  const tokens = scope[0]!.split(' ');
  const requested = tokens.filter((token) => token !== 'openid');
  if (tokens.length !== requested.length + 1 || !validDeveloperClaims(requested) || !record(value, requested.length))
    return false;
  for (const claim of requested) {
    if (!Object.hasOwn(value, claim)) return false;
    const data = value[claim];
    if (data === null) continue;
    if (!record(data, 2)) return false;
    if (claim === 'profile') {
      if (!validConnectProfile(data)) return false;
    } else if (email === null || data.email !== email || typeof data.email_verified !== 'boolean') return false;
  }
  return true;
}

export function parseConnectReview(value: unknown, query: string): ConnectReview {
  const params = new URLSearchParams(query);
  if (!record(value, 12)) throw new Error();
  const { client_id, account_id, name, email, redirect_uri, testing, organization, connected, until, review, claims } =
    value;
  if (
    typeof client_id !== 'string' ||
    !isDeveloperClientId(client_id) ||
    params.getAll('client_id').length !== 1 ||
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
    params.getAll('redirect_uri').length !== 1 ||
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
    !preview(claims, params, email)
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
  };
}
