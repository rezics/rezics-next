import type { SessionEnv } from '../session/client';
import { cookie, SESSION_COOKIE } from '../session/cookies';
import { sessionSubject, viewerCredential } from '../session/request';

// Client-carried private command credentials use the same deployment key as label continuations.
// Rotation retires them. Neither a receipt lookup nor browser storage is involved.
const restoreDomain = 'rezics.library-entry-restore.v1';
const annotationDomain = 'rezics.private-annotations.v1';
type Domain = typeof restoreDomain | typeof annotationDomain;
const ivBytes = 12;
const gcmTagBytes = 16;
const base64urlLength = (bytes: number) => Math.ceil((4 * bytes) / 3);
const formTokenLimit = 3200;

// Use Auth's Kind consent allowance for a 16 KiB compact access token. Budget
// the Bearer prefix, 2 KiB for the serialized origin, the 43-character session
// cookie and the expected reader's 128 UTF-16 units (up to 6 JSON bytes each).
// The limit applies to the entire sealed JSON envelope.
const websiteCredentialLimit = base64urlLength(
  16 * 1024 +
    'Bearer '.length +
    2048 +
    43 +
    128 * 6 +
    JSON.stringify({ binding: ['', '', ''], authorization: '' }).length +
    ivBytes +
    gcmTagBytes,
);

export function isLibraryEntryRestoreCredential(value: unknown): value is string {
  return typeof value === 'string' && value.length <= websiteCredentialLimit && /^[A-Za-z0-9_-]+$/.test(value);
}

export function readArchiveSender(input: object): string | undefined {
  const sender = 'sender' in input ? input.sender : undefined;
  if (sender === undefined) return undefined;
  if (!isLibraryEntryRestoreCredential(sender)) throw new Error('Invalid archive sender');
  return sender;
}

async function key(env: Partial<SessionEnv>, domain: Domain) {
  if (!env.WEBSITE_CLIENT_KEY) throw new Error('Missing web credential');
  return crypto.subtle.importKey(
    'raw',
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${domain}\n${env.WEBSITE_CLIENT_KEY}`)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
}
const parameters = (env: Partial<SessionEnv>, domain: Domain, iv: Uint8Array<ArrayBuffer>) => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(
    JSON.stringify([domain, env.AUTH_ISSUER, env.API_RESOURCE, env.WEBSITE_CLIENT_ID]),
  ),
});
const siteBinding = (request: Request) => [new URL(request.url).origin, cookie(request, SESSION_COOKIE) ?? null];
const restoreBinding = (request: Request) => [...siteBinding(request), sessionSubject(request) ?? null];
const annotationBinding = (request: Request, viewer: string, subjectId: string) => [
  ...siteBinding(request),
  viewer,
  subjectId,
];

function encode(iv: Uint8Array, encrypted: ArrayBuffer) {
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function openCredential(env: Partial<SessionEnv>, domain: Domain, token: string) {
  const bytes = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const decrypted = await crypto.subtle.decrypt(
    parameters(env, domain, bytes.slice(0, ivBytes)),
    await key(env, domain),
    bytes.slice(ivBytes),
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as {
    binding: unknown;
    authorization: string;
    csrfToken?: string;
  };
}

/** Capture before the restore can be dispatched, alongside its deletion receipt. */
export function captureEntryRestoreCredential(request: Request, env: Partial<SessionEnv>) {
  return captureCredential(request, env, formTokenLimit, 'Restore credential exceeds form bound');
}

/** Single-entry Remove and Undo accept the full Website credential envelope. */
export function captureLibraryEntryRestoreCredential(request: Request, env: Partial<SessionEnv>) {
  return captureCredential(request, env, websiteCredentialLimit, 'Restore credential exceeds envelope bound');
}

export function captureArchiveSenderCredential(request: Request, env: Partial<SessionEnv>) {
  return captureCredential(request, env, websiteCredentialLimit, 'Archive sender exceeds JSON bound');
}

async function captureCredential(request: Request, env: Partial<SessionEnv>, limit: number, overflow: string) {
  // Explicit bearer clients own their credential and resubmit it themselves.
  if (request.headers.has('authorization') || !cookie(request, SESSION_COOKIE)) return undefined;
  const authorization = viewerCredential(request);
  if (!authorization || !sessionSubject(request)) throw new Error('Missing restore viewer');
  const plaintext = new TextEncoder().encode(JSON.stringify({ binding: restoreBinding(request), authorization }));
  if (base64urlLength(ivBytes + plaintext.byteLength + gcmTagBytes) > limit) throw new Error(overflow);
  const iv = crypto.getRandomValues(new Uint8Array(ivBytes));
  const encrypted = await crypto.subtle.encrypt(
    parameters(env, restoreDomain, iv),
    await key(env, restoreDomain),
    plaintext,
  );
  return encode(iv, encrypted);
}

export async function originalEntryRestoreCredential(request: Request, env: Partial<SessionEnv>, token?: string) {
  if (!token) return viewerCredential(request);
  const capture = await openCredential(env, restoreDomain, token);
  return JSON.stringify(capture.binding) === JSON.stringify(restoreBinding(request)) ? capture.authorization : null;
}

type AnnotationIdentity = { viewer: string; csrfToken: string; authorization: string };

/** Bind the viewer admitted by the reviewing caller, the original CSRF value and the exact target. */
export async function captureAnnotationCredential(
  request: Request,
  env: Partial<SessionEnv>,
  identity: AnnotationIdentity,
  subjectId: string,
) {
  const iv = crypto.getRandomValues(new Uint8Array(ivBytes));
  const encrypted = await crypto.subtle.encrypt(
    parameters(env, annotationDomain, iv),
    await key(env, annotationDomain),
    new TextEncoder().encode(
      JSON.stringify({
        binding: annotationBinding(request, identity.viewer, subjectId),
        csrfToken: identity.csrfToken,
        authorization: identity.authorization,
      }),
    ),
  );
  const token = encode(iv, encrypted);
  if (token.length > 6400) throw new Error('Annotation credential exceeds form bound');
  return token;
}

export async function originalAnnotationCredential(
  request: Request,
  env: Partial<SessionEnv>,
  identity: AnnotationIdentity,
  command: { viewer: string; csrfToken: string; subjectId: string; credential: string },
): Promise<string | null> {
  try {
    const captured = await openCredential(env, annotationDomain, command.credential);
    return command.viewer === identity.viewer &&
      command.csrfToken === captured.csrfToken &&
      JSON.stringify(captured.binding) ===
        JSON.stringify(annotationBinding(request, identity.viewer, command.subjectId))
      ? captured.authorization
      : null;
  } catch {
    return null;
  }
}
