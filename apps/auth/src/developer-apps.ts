import {
  developerClaims,
  developerOrganizationTarget,
  isDeveloperOrganizationId,
  validDeveloperOrganization,
  type DeveloperOrganization,
  validDeveloperClaims,
  isDeveloperClientId,
  isDirectoryAppId,
  developerFeedbackKinds,
  developerPublication,
  type DeveloperPublication,
  developerClientLimit as clientLimit,
  developerPlatforms as platforms,
  validDeveloperName as validName,
  developerRedirectUri as redirectUri,
  type DeveloperClient as Client,
  type DeveloperPlatform as Platform,
} from '@rezics/auth-contract';
import { authPostBounded } from './api';
export { clientLimit, platforms, validName, redirectUri, type Client, type Platform };

export type Inventory = { account_id: string; apps: Client[] } & (
  | { organization?: never; revision?: never }
  | { organization: DeveloperOrganization; revision: string }
);
export type Registration = Pick<Client, 'name' | 'platform' | 'redirect_uri' | 'claims'> & { app_id?: string };
export type Change =
  | ({ action: 'create' } & Registration)
  | { action: 'submit'; client_id: string; publication: DeveloperPublication }
  | { action: 'retire' | 'unlist'; client_id: string };
type Publisher = { organization_id?: never; revision?: never } | { organization_id: string; revision: string };
export type Command = { action: 'list'; organization_id?: string } | (Change & { account_id: string } & Publisher);
export type Result =
  | { kind: 'ready'; inventory: Inventory }
  | { kind: 'signedOut' | 'denied' | 'invalid' | 'conflict' | 'limited' | 'unavailable' };

// Only an absent query selects personal apps. Reject duplicates and noncanonical spellings.
export function developerOrganizationSelection(search: string): string | undefined {
  if (!search) return undefined;
  const id = new URLSearchParams(search).get('organization_id');
  return isDeveloperOrganizationId(id) && '/developers' + search === developerOrganizationTarget(id) ? id : '';
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !/\s/u.test(value);
}

function samePublication(value: unknown, expected: DeveloperPublication | null): boolean {
  if (!expected) return value === null;
  return (
    record(value) &&
    Object.keys(value).length === 4 &&
    value.homepage === expected.homepage &&
    value.privacy === expected.privacy &&
    value.support === expected.support &&
    value.listed === expected.listed
  );
}

function publicationState(row: Record<string, unknown>, redirect: string) {
  const { publication, feedback, status } = row;
  if (feedback !== null && !developerFeedbackKinds.some((reason) => reason === feedback)) return false;
  if (publication === null) return feedback === null && (status === 'testing' || status === 'retired');
  const reviewed = developerPublication(publication, redirect);
  if (!reviewed || !samePublication(publication, reviewed)) return false;
  if (status === 'submitted' || status === 'published') return feedback === null;
  return !reviewed.listed && (status === 'retired' || (status === 'testing' && feedback !== null));
}

function sameClaims(actual: Client['claims'], expected: Client['claims']): boolean {
  return actual.length === expected.length && actual.every((claim, index) => claim === expected[index]);
}

function client(value: unknown): value is Client {
  if (!record(value) || Object.keys(value).length !== 9) return false;
  const { app_id, client_id, name, platform, redirect_uri, claims } = value;
  return (
    isDirectoryAppId(app_id) &&
    typeof client_id === 'string' &&
    isDeveloperClientId(client_id) &&
    typeof name === 'string' &&
    validName(name) &&
    platforms.some((option) => option === platform) &&
    typeof redirect_uri === 'string' &&
    redirectUri(redirect_uri) === redirect_uri &&
    validDeveloperClaims(claims) &&
    sameClaims(
      claims,
      developerClaims.filter((claim) => claims.includes(claim)),
    ) &&
    publicationState(value, redirect_uri)
  );
}

export function isDeveloperInventory(value: unknown, organizationId?: string): value is Inventory {
  if (!record(value) || !identifier(value.account_id) || !Array.isArray(value.apps) || value.apps.length > clientLimit)
    return false;
  if (organizationId === undefined) {
    if (Object.keys(value).length !== 2) return false;
  } else if (
    Object.keys(value).length !== 4 ||
    !validDeveloperOrganization(value.organization) ||
    value.organization.organization_id !== organizationId ||
    typeof value.revision !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/u.test(value.revision)
  )
    return false;
  const names = new Map<string, string>();
  const clientIds = new Set<string>();
  for (const row of value.apps) {
    if (!client(row) || clientIds.has(row.client_id)) return false;
    if (names.has(row.app_id) && names.get(row.app_id) !== row.name) return false;
    names.set(row.app_id, row.name);
    clientIds.add(row.client_id);
  }
  return true;
}

export async function developerRequest(command: Command, signal: AbortSignal): Promise<Result> {
  const result = await authPostBounded('/developer/apps', command, 96 * 1024, signal);
  if (result.ok && isDeveloperInventory(result.body, command.organization_id))
    return { kind: 'ready', inventory: result.body };
  if (!result.ok && record(result.body) && typeof result.body.error === 'string') {
    if (result.status === 401) return { kind: 'signedOut' };
    if (result.status === 403) return { kind: 'denied' };
    if (result.status === 409) return { kind: 'conflict' };
    if (result.status === 429) return { kind: 'limited' };
    if (result.status === 400) return { kind: 'invalid' };
  }
  return { kind: 'unavailable' };
}

// A successful HTTP reply alone cannot identify which registration changed.
export function changedClient(before: Inventory, after: Inventory, change: Change): Client | undefined {
  if (
    after.account_id !== before.account_id ||
    after.organization?.organization_id !== before.organization?.organization_id ||
    after.organization?.handle !== before.organization?.handle ||
    (before.organization && after.revision === before.revision)
  )
    return;
  if (change.action === 'create') {
    const candidates = after.apps.filter(
      (row) =>
        row.status === 'testing' &&
        row.publication === null &&
        row.feedback === null &&
        row.name === change.name &&
        row.platform === change.platform &&
        row.redirect_uri === change.redirect_uri &&
        sameClaims(row.claims, change.claims) &&
        (change.app_id ? row.app_id === change.app_id : !before.apps.some((old) => old.app_id === row.app_id)) &&
        !before.apps.some((old) => old.client_id === row.client_id),
    );
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  const previous = before.apps.find((row) => row.client_id === change.client_id);
  if (!previous || previous.status === 'retired') return;
  if (change.action === 'submit' && previous.status !== 'testing') return;
  if (change.action === 'unlist' && (previous.status !== 'published' || !previous.publication?.listed)) return;

  const status = change.action === 'submit' ? 'submitted' : change.action === 'unlist' ? 'published' : 'retired';
  const publication =
    change.action === 'submit'
      ? change.publication
      : previous.publication && { ...previous.publication, listed: false };
  return after.apps.find(
    (row) =>
      row.client_id === change.client_id &&
      row.app_id === previous.app_id &&
      row.redirect_uri === previous.redirect_uri &&
      sameClaims(row.claims, previous.claims) &&
      row.platform === previous.platform &&
      row.name === previous.name &&
      row.status === status &&
      row.feedback === null &&
      samePublication(row.publication, publication),
  );
}
