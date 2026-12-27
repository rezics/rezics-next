import { getDomain } from 'tldts';
import type { Passkey, View } from './client';

const utf8 = (text: string) => new TextEncoder().encode(text);
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
const hash = async (input: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest('SHA-256', input));

function join(...parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

export function encode(input: Uint8Array) {
  return btoa(String.fromCharCode(...input))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function decode(value: unknown, limit: number, min = 1) {
  if (typeof value === 'string' && value.length <= limit * 2 && /^[\w-]+$/.test(value)) {
    const data = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    if (data.length >= min && data.length <= limit && encode(data) === value) return data;
  }
  throw Error('Invalid credential data.');
}

function siteHost(origin: string) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin) throw Error('The website could not be verified.');
  return url.hostname;
}

function matchesHost(host: string, rp: string) {
  return (
    typeof rp === 'string' &&
    rp.length <= 253 &&
    rp.includes('.') &&
    !/^[0-9.]+$/.test(rp) &&
    /^[a-z0-9.-]+$/.test(rp) &&
    rp
      .split('.')
      .every((label) => label.length > 0 && label.length <= 63 && !label.startsWith('-') && !label.endsWith('-')) &&
    (host === rp || host.endsWith('.' + rp))
  );
}

// Authenticated history keeps its original site binding across suffix list updates.
export function checkStoredPasskey(key: Passkey, address: string) {
  if (!key || !matchesHost(siteHost(address), key.rpId)) throw Error('Invalid passkey.');
  decode(key.credentialId, 32, 32);
  decode(key.userHandle, 64);
  decode(key.privateKey, 512, 64);
}

function requireDomain(rp: string) {
  if (!getDomain(rp, { allowPrivateDomains: true })) throw Error('The website could not be verified.');
}

export function checkPasskey(key: Passkey, address: string) {
  checkStoredPasskey(key, address);
  requireDomain(key.rpId);
}

export function checkOrigin(origin: string, rp?: string) {
  const host = siteHost(origin);
  if (rp === undefined) return;
  if (!matchesHost(host, rp)) throw Error('The website could not be verified.');
  requireDomain(rp);
}

type Options = {
  rp?: { id?: string };
  rpId?: string;
  challenge?: string;
  user?: { id: string; name: string };
  pubKeyCredParams?: { alg: number; type: string }[];
  authenticatorSelection?: { authenticatorAttachment?: string };
  excludeCredentials?: { type: string; id: string }[];
  allowCredentials?: { type: string; id: string }[];
  extensions?: {
    remoteDesktopClientOverride?: { origin: string; sameOriginWithAncestors: boolean };
    credProps?: boolean;
    payment?: unknown;
    largeBlob?: { support?: string };
    enforceCredentialProtectionPolicy?: boolean;
  };
};

// Received only from a registered browser or OS provider. Apple and Android can
// supply a client-data hash bound to the original request instead of raw JSON.
export type PasskeyRequest = {
  kind: 'create' | 'get';
  origin: string;
  rpId: string;
  data: { challenge: string } | { hash: string };
  ids: string[];
  user?: { id: string; name: string };
  properties?: boolean;
  // Apple can provide only the validated RP and the client-data digest.
  rpOnly?: boolean;
};

export function eligiblePasskeySite(request: PasskeyRequest) {
  if (!request.rpId) return false;
  try {
    checkOrigin(request.origin, request.rpId);
    return true;
  } catch {
    return false;
  }
}

// An item grant is enough even when the account itself is private. Never
// accept a historical revision, an unresolved branch or a withdrawn grant.
export function passkeyHead(view: View, profile: string, revision: string, request: PasskeyRequest) {
  if (request.kind !== 'get' || !eligiblePasskeySite(request)) return;
  const head = view.heads.find((row) => row.id === revision);
  if (
    !head ||
    head.value.kind !== 'passkey' ||
    head.deleted ||
    head.redacted ||
    head.invalid ||
    head.destroyed ||
    !head.credential ||
    head.credential.rpId !== request.rpId ||
    (request.ids.length && !request.ids.includes(head.credential.credentialId)) ||
    view.heads.some((e) => e.item === head.item && e.id !== head.id) ||
    !view.directory.members.some((m) => m.id === profile && (m.item === null || m.item === head.item))
  )
    return;
  return head;
}

export function passkeyRequest(
  kind: 'create' | 'get',
  options: Options,
  system?: { origin: string; hash?: string },
): PasskeyRequest {
  const ext = options.extensions;
  const caller = ext?.remoteDesktopClientOverride;
  if (system ? !!caller : caller?.sameOriginWithAncestors !== true) throw Error('Unverified caller.');
  const origin = system ? system.origin : caller!.origin;
  const rpId = kind === 'create' ? options.rp?.id : options.rpId;
  if (!rpId || ext?.payment || ext?.largeBlob?.support === 'required' || ext?.enforceCredentialProtectionPolicy)
    throw Error('Unsupported passkey request.');
  checkOrigin(origin, rpId);
  const data =
    system?.hash !== undefined
      ? { hash: encode(decode(system.hash, 32, 32)) }
      : { challenge: encode(decode(options.challenge, 4096, 16)) };
  const list = kind === 'create' ? options.excludeCredentials : options.allowCredentials;
  const ids = (list ?? []).map((entry) => {
    if (entry.type !== 'public-key') throw Error('Unsupported credential.');
    return encode(decode(entry.id, 1024));
  });
  if (kind === 'get') return { kind, origin, rpId, data, ids };
  const user = options.user;
  if (
    options.authenticatorSelection?.authenticatorAttachment === 'cross-platform' ||
    !options.pubKeyCredParams?.some((p) => p.type === 'public-key' && p.alg === -7) ||
    !user ||
    typeof user.name !== 'string' ||
    !user.name.trim() ||
    user.name.length > 512
  )
    throw Error('This site requires a different authenticator.');
  decode(user.id, 64);
  return { kind, origin, rpId, data, ids, user: { name: user.name, id: user.id }, properties: ext?.credProps === true };
}

function clientData(request: PasskeyRequest) {
  if ('hash' in request.data) return;
  return utf8(
    JSON.stringify({
      type: 'webauthn.' + request.kind,
      challenge: request.data.challenge,
      origin: request.origin,
      crossOrigin: false,
    }),
  );
}

// The credential supports encrypted backup. Only claim it is backed up
// after the registration has reached the shared log. Multi-device counter = 0.
async function header(rp: string, creation: boolean, backedUp: boolean) {
  return join(await hash(utf8(rp)), Uint8Array.of(0x0d | (creation ? 0x40 : 0) | (backedUp ? 0x10 : 0), 0, 0, 0, 0));
}

const publicCredential = (id: string) => ({ type: 'public-key', id, rawId: id, authenticatorAttachment: 'platform' });

export async function registerPasskey(request: PasskeyRequest) {
  if (request.kind !== 'create' || !request.user || !request.rpId) throw Error('Missing passkey registration.');
  checkOrigin(request.origin, request.rpId);
  const id = crypto.getRandomValues(new Uint8Array(32));
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  if (point.length !== 65 || point[0] !== 4) throw Error('Passkey generation failed.');
  // Canonical CBOR COSE_Key {1: EC2, 3: ES256, -1: P-256, -2: x, -3: y}.
  const cose = join(
    Uint8Array.of(0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 32),
    point.slice(1, 33),
    Uint8Array.of(0x22, 0x58, 32),
    point.slice(33),
  );
  const auth = join(await header(request.rpId, true, false), new Uint8Array(16), Uint8Array.of(0, id.length), id, cose);
  const attestation = join(
    Uint8Array.of(0xa3, 0x63),
    utf8('fmt'),
    Uint8Array.of(0x64),
    utf8('none'),
    Uint8Array.of(0x67),
    utf8('attStmt'),
    Uint8Array.of(0xa0, 0x68),
    utf8('authData'),
    Uint8Array.of(0x58, auth.length),
    auth,
  );
  const bytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const key: Passkey = {
    rpId: request.rpId,
    userHandle: request.user.id,
    credentialId: encode(id),
    privateKey: encode(bytes),
  };
  bytes.fill(0);
  const data = clientData(request);
  const response = {
    ...publicCredential(key.credentialId),
    clientExtensionResults: request.properties ? { credProps: { rk: true } } : {},
    response: {
      clientDataJSON: data && encode(data),
      authenticatorData: encode(auth),
      attestationObject: encode(attestation),
      publicKey: encode(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))),
      publicKeyAlgorithm: -7,
      transports: ['internal'],
    },
  };
  return { key, response };
}

// WebCrypto returns fixed-width r || s. WebAuthn ES256 uses ASN.1 DER.
function integer(value: Uint8Array) {
  let i = 0;
  while (!value[i] && i < value.length - 1) i++;
  const zero = value[i]! >= 128 ? [0] : [];
  return join(Uint8Array.of(2, value.length - i + zero.length, ...zero), value.slice(i));
}

export async function assertPasskey(request: PasskeyRequest, key: Passkey, backedUp: boolean) {
  if (
    request.kind !== 'get' ||
    !request.rpId ||
    request.rpId !== key.rpId ||
    (request.ids.length && !request.ids.includes(key.credentialId))
  )
    throw Error('No matching passkey.');
  checkOrigin(request.origin, key.rpId);
  const data = clientData(request);
  const digest = 'hash' in request.data ? decode(request.data.hash, 32, 32) : await hash(data!);
  const auth = await header(key.rpId, false, backedUp);
  const bytes = decode(key.privateKey, 512);
  const signer = await crypto.subtle.importKey('pkcs8', bytes, algorithm, false, ['sign']).finally(() => bytes.fill(0));
  const raw = new Uint8Array(await crypto.subtle.sign({ ...algorithm, hash: 'SHA-256' }, signer, join(auth, digest)));
  if (raw.length !== 64) throw Error('Invalid signature format.');
  const body = join(integer(raw.slice(0, 32)), integer(raw.slice(32)));
  return {
    ...publicCredential(key.credentialId),
    clientExtensionResults: {},
    response: {
      clientDataJSON: data && encode(data),
      authenticatorData: encode(auth),
      userHandle: key.userHandle,
      signature: encode(join(Uint8Array.of(0x30, body.length), body)),
    },
  };
}
