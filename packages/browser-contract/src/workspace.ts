// Shared by the two browser components. Keep this module independent of Vault state,
// remote adapters and the account client. A snapshot carries destinations only.
export const workspaceId = 'ahdcelmknnjdmlmajacngngdgonjggde';
export const vaultId = 'kbgfahkodffaokdhlpbbdahnlpmdocog';
export const vaultPage = 'chrome-extension://' + vaultId + '/index.html';
// Public labels only. A chrome:// alias can stay visible after an in-page change of task.
export const vaultTabTitles = {
  passwords: 'REZICS Vault',
  authenticator: 'Authenticator · REZICS Vault',
  account: 'REZICS Account',
} as const;
export const managerPages = [vaultPage, vaultPage + '#sync', vaultPage + '#authenticator'];
export const workspacePage = 'chrome-extension://' + workspaceId + '/index.html';
export const assistantPage = 'chrome-extension://' + workspaceId + '/assistant.html';
export type Direction = 'save' | 'update' | 'import' | 'follow';
export const transferPage = (direction: Direction) => vaultPage + '#workspace-' + direction;
export const reviewRequest = 'rezics.workspace.review.v1';
export const received = 'rezics.workspace.received.v1';
export const disconnected = 'rezics.workspace.unlinked.v1';
export const subscription = 'rezics.workspace.follow.v1';

export function trustedPage(url: string) {
  return (
    window === window.top &&
    location.href === url &&
    globalThis.chrome?.runtime?.getURL(url === assistantPage ? 'assistant.html' : 'index.html') === url.split('#')[0] &&
    chrome.extension?.inIncognitoContext === false
  );
}

export function requireGesture(event: Event, page: string) {
  if (!event.isTrusted || !navigator.userActivation.isActive || document.hidden || !trustedPage(page))
    throw Error('Open this action in a regular REZICS Browser tab.');
}

// A shared destination always specifies a TCP port. KRDC interprets VNC
// numbers below 100 as display numbers and would open a different port.
export const minimumPort = { ssh: 1, sftp: 1, rdp: 1, vnc: 100 } as const;
export type ServerKind = keyof typeof minimumPort;
export const isServerKind = (kind: unknown): kind is ServerKind =>
  typeof kind === 'string' && Object.hasOwn(minimumPort, kind);
type Server = { kind: ServerKind; host: string; port: number };
export type Destination = { kind: 'site'; origin: string } | Server;
const format = 'rezics.workspace.v1';
export type Snapshot = { format: typeof format; resources: Destination[] };
export const maxDestinations = 64;
const invalid = () => Error('This workspace snapshot has an unsupported or unsafe destination.');

function hostName(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 253) return false;
  if (value.includes(':')) {
    if (!/^[0-9a-f:]+$/.test(value)) return false;
    try {
      return new URL('https://[' + value + ']').hostname === '[' + value + ']';
    } catch {
      return false;
    }
  }
  if (/(^|\.)(auth|account|accounts|vault|vault-api)\.rezics\.com$/.test(value)) return false;
  return value.split('.').every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function destination(value: unknown): Destination {
  if (exact(value, ['kind', 'origin']) && value.kind === 'site' && typeof value.origin === 'string') {
    if (value.origin.length > 280) throw invalid();
    const url = new URL(value.origin);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || value.origin !== url.origin || !hostName(host)) throw invalid();
    return { kind: 'site', origin: url.origin };
  }
  if (exact(value, ['kind', 'host', 'port'])) {
    const { kind, host, port } = value;
    if (
      isServerKind(kind) &&
      hostName(host) &&
      typeof port === 'number' &&
      Number.isInteger(port) &&
      port >= minimumPort[kind] &&
      port <= 65535
    )
      return { kind, host, port };
  }
  throw invalid();
}

export function describe(resource: Destination) {
  if (resource.kind === 'site') return resource.origin;
  const host = resource.host.includes(':') ? '[' + resource.host + ']' : resource.host;
  return resource.kind.toUpperCase() + ' · ' + host + ':' + resource.port;
}

// Explicit projection on export. Never spread an item into a message or serialize its display name.
export function project(item: { kind: string; url?: string; host?: string; port?: number }): Destination | undefined {
  try {
    if (item.kind === 'site') {
      if (!item.url || /[?#]/.test(item.url)) return;
      const url = new URL(item.url);
      if (url.username || url.password || url.href !== item.url || url.protocol !== 'https:') return;
      return destination({ kind: 'site', origin: url.origin });
    }
    if (!item.host) return;
    if (item.host.includes(':') && !/^[a-f0-9:.]+$/i.test(item.host)) return;
    const host = item.host.includes(':')
      ? new URL('https://[' + item.host + ']').hostname.slice(1, -1)
      : item.host.toLowerCase();
    return destination({ kind: item.kind, host, port: item.port });
  } catch {
    return;
  }
}

export function validateSnapshot(value: unknown): Snapshot {
  if (!exact(value, ['format', 'resources']) || value.format !== format || !Array.isArray(value.resources))
    throw invalid();
  const entries: unknown[] = value.resources;
  if (!entries.length || entries.length > maxDestinations) throw invalid();
  const resources = Array.from(entries, destination);
  if (new Set(resources.map(describe)).size !== resources.length) throw invalid();
  return { format, resources };
}

// A subscription is local to one installation. Only its random handle and
// projected destinations cross the component boundary.
export type Delivery = { type: typeof subscription; link: string } & (
  | { action: 'start' | 'replace'; snapshot: Snapshot }
  | { action: 'check' | 'pause' | 'stop' }
);

export function validHandle(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
  );
}

export function delivery(value: unknown): Delivery | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('type' in value) ||
    value.type !== subscription ||
    !('link' in value) ||
    !validHandle(value.link) ||
    !('action' in value)
  )
    return;
  const { link, action } = value;
  const keys = ['type', 'link', 'action'];
  if ((action === 'check' || action === 'pause' || action === 'stop') && exact(value, keys))
    return { type: subscription, link, action };
  if ((action === 'start' || action === 'replace') && 'snapshot' in value && exact(value, [...keys, 'snapshot'])) {
    try {
      return { type: subscription, link, action, snapshot: validateSnapshot(value.snapshot) };
    } catch {
      return;
    }
  }
}

export const snapshotOf = (resources: Destination[]) => validateSnapshot({ format, resources });

// A destination's identity includes the protocol as well as the host and port.
// Order alone does not change a snapshot's membership.
export function additions(existing: Destination[], incoming: Destination[]) {
  const known = new Set(existing.map(describe));
  return incoming.filter((resource) => !known.has(describe(resource)));
}

// A new reader may only see the next revision. Never drop or republish
// private fields added to a snapshot note outside the browser.
export function noteSnapshot(value: { kind: string; notes?: string }, requirePlainNote: boolean): Snapshot | undefined {
  if (value.kind !== 'note' || !value.notes) return;
  if (requirePlainNote && Object.keys(value).some((key) => !['kind', 'title', 'notes'].includes(key))) return;
  const notes = value.notes;
  if (notes.length > 24_000 || !notes.startsWith('{"format":"' + format + '",')) return;
  try {
    const snapshot = validateSnapshot(JSON.parse(notes));
    // Reject duplicate JSON keys, hidden fields and alternate representations.
    if (JSON.stringify(snapshot) === notes) return snapshot;
  } catch {
    return;
  }
}
