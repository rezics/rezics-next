import { checkPasskey, checkStoredPasskey } from './passkey';
import { credentialOrigin } from './credentials';
import { chunkCount, type Revision } from './protocol';
import { categories, itemKinds, type Content } from './client';

const id = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const identifier = (v: unknown): v is string => typeof v === 'string' && id.test(v);
const text = (v: unknown): v is string => typeof v === 'string';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function encoded32(v: unknown): v is string {
  return text(v) && /^[A-Za-z0-9+/]{43}=$/.test(v) && btoa(atob(v)) === v;
}

export function checkAttachment(value: Content, vault: string, row: Revision) {
  const { file } = value;
  if (
    file
      ? file.vault !== vault ||
        file.item !== row.item ||
        file.revision !== row.id ||
        file.version !== row.fileVersion ||
        !Array.isArray(row.chunks) ||
        row.chunks.length !== chunkCount(file.size) ||
        !row.chunks.every(encoded32)
      : row.chunks !== undefined || row.fileVersion !== undefined
  )
    throw Error('Invalid attachment reference.');
}

function organization(value: unknown) {
  if (!record(value) || !identifier(value.vault)) return false;
  if ((value.type === 'folder' || value.type === 'tag' || value.type === 'filter') && 'target' in value) return false;
  const optional = (v: unknown) => v === undefined || typeof v === 'boolean';
  switch (value.type) {
    case 'folder':
    case 'tag':
      return optional(value.removed);
    case 'filter': {
      const f = value.filter;
      return (
        optional(value.removed) &&
        record(f) &&
        categories.some((kind) => kind === f.category) &&
        (f.query === undefined || text(f.query)) &&
        (f.tag === undefined || identifier(f.tag)) &&
        optional(f.favorite) &&
        optional(f.withoutPasskey)
      );
    }
    case 'location':
      return identifier(value.target) && (value.folder === undefined || identifier(value.folder));
    case 'favorite':
      return identifier(value.target) && typeof value.active === 'boolean';
    case 'membership':
      return identifier(value.target) && identifier(value.tag) && typeof value.active === 'boolean';
    default:
      return false;
  }
}

export function content(v: unknown): asserts v is Content {
  validate(v, checkPasskey);
}

export function storedContent(v: unknown): asserts v is Content {
  validate(v, checkStoredPasskey);
}

// The signer can be a different client version or a team member. Never pass arbitrary
// decrypted JSON to an editor, download handler, authenticator or credential consumer.
function validate(v: unknown, validatePasskey: typeof checkPasskey): asserts v is Content {
  const invalid = () => Error('Unsupported item format.');
  if (!record(v) || !text(v.title) || !v.title.trim()) throw invalid();
  if (v.kind === 'organization') {
    if (!organization(v.organization) || Object.keys(v).some((k) => !['kind', 'title', 'organization'].includes(k)))
      throw invalid();
    return;
  }
  if (!itemKinds.some((k) => k === v.kind) || v.organization !== undefined || 'folder' in v || 'tags' in v)
    throw invalid();
  if (
    v.account !== undefined &&
    (!identifier(v.account) ||
      !['password', 'totp', 'passkey', 'recovery', 'api', 'ssh', 'key', 'certificate'].includes(String(v.kind)))
  )
    throw invalid();
  for (const field of ['username', 'secret', 'notes', 'url', 'otpSecret'])
    if (v[field] !== undefined && !text(v[field])) throw invalid();
  if (v.kind === 'login' && [v.secret, v.otp, v.localOtp, v.otpSecret, v.spent].some((f) => f !== undefined))
    throw invalid();
  if (v.account && (v.kind === 'password' || v.kind === 'passkey' || v.kind === 'totp')) {
    if (v.url !== undefined && (!text(v.url) || credentialOrigin(v.url) !== v.url)) throw invalid();
    const extra = v.kind === 'totp' ? ['otp', 'localOtp', 'secret'] : v.kind === 'passkey' ? ['passkey'] : ['secret'];
    const allowed = new Set(['title', 'kind', 'url', 'account', 'username', ...extra]);
    if (Object.keys(v).some((k) => v[k] !== undefined && !allowed.has(k))) throw invalid();
    if (v.kind === 'password' && !v.secret) throw Error('Enter a password.');
    if (v.kind === 'totp' && !v.otp) throw invalid();
  }
  if (v.links !== undefined && (!Array.isArray(v.links) || !v.links.every(identifier))) throw invalid();
  if (v.kind === 'passkey') {
    if (
      !identifier(v.account) ||
      !text(v.username) ||
      !v.username.trim() ||
      !text(v.url) ||
      v.secret !== undefined ||
      v.otp !== undefined ||
      v.file !== undefined
    )
      throw invalid();
    validatePasskey(v.passkey as NonNullable<Content['passkey']>, v.url);
  } else if (v.passkey !== undefined) throw invalid();
  if (v.spent !== undefined && (!Array.isArray(v.spent) || !v.spent.every(text))) throw invalid();
  if (
    v.fields !== undefined &&
    (!Array.isArray(v.fields) || !v.fields.every((f) => record(f) && text(f.name) && text(f.value)))
  )
    throw invalid();
  const file = v.file;
  if (
    file !== undefined &&
    (!record(file) ||
      !text(file.type) ||
      !text(file.name) ||
      typeof file.size !== 'number' ||
      !Number.isSafeInteger(file.size) ||
      file.size < 0 ||
      !identifier(file.id) ||
      !identifier(file.vault) ||
      !identifier(file.item) ||
      !identifier(file.revision) ||
      !identifier(file.version) ||
      !encoded32(file.key) ||
      'data' in file)
  )
    throw invalid();
  const otp = v.otp;
  const local = v.localOtp;
  if (local !== undefined) {
    if (
      !record(local) ||
      !identifier(local.id) ||
      Object.keys(local).length !== 1 ||
      !otp ||
      v.otpSecret !== undefined ||
      (v.kind === 'totp' && v.secret !== undefined)
    )
      throw invalid();
  } else if (v.kind === 'totp' ? !v.secret || v.otpSecret !== undefined : (otp !== undefined) !== !!v.otpSecret)
    throw invalid();
  if (
    otp !== undefined &&
    (!record(otp) ||
      !['SHA1', 'SHA256', 'SHA512'].some((a) => a === otp.algorithm) ||
      (otp.digits !== 6 && otp.digits !== 8) ||
      typeof otp.period !== 'number' ||
      !Number.isSafeInteger(otp.period) ||
      otp.period < 1)
  )
    throw invalid();
}
