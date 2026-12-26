import { checkPasskey } from './passkey';
import { chunkCount, type Revision } from './protocol';
import { itemKinds, type Content } from './client';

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
        !Array.isArray(row.chunks) ||
        row.chunks.length !== chunkCount(file.size) ||
        !row.chunks.every(encoded32)
      : row.chunks !== undefined
  )
    throw Error('Invalid attachment reference.');
}

// The signer can be a different client version or a team member. Never pass arbitrary
// decrypted JSON to an editor, download handler, authenticator or credential consumer.
export function content(v: unknown): asserts v is Content {
  const invalid = () => Error('Unsupported item format.');
  if (!record(v) || !itemKinds.some((k) => k === v.kind) || !text(v.title) || !v.title.trim()) throw invalid();
  for (const field of ['username', 'secret', 'notes', 'url', 'otpSecret'])
    if (v[field] !== undefined && !text(v[field])) throw invalid();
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
    checkPasskey(v.passkey as NonNullable<Content['passkey']>, v.url);
  } else if (v.passkey !== undefined) throw invalid();
  if (v.folder !== undefined && !identifier(v.folder)) throw invalid();
  for (const list of [v.links, v.tags])
    if (list !== undefined && (!Array.isArray(list) || !list.every(identifier))) throw invalid();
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
