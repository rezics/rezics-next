import { itemKinds, type Content } from './client';

const id = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const identifier = (v: unknown): v is string => typeof v === 'string' && id.test(v);
const text = (v: unknown): v is string => typeof v === 'string';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function base64(v: unknown) {
  return text(v) && v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v);
}

// The signer can be a different client version or a team member. Never pass arbitrary
// decrypted JSON to an editor, download handler, authenticator or credential consumer.
export function content(v: unknown): asserts v is Content {
  const invalid = () => Error('Unsupported item format.');
  if (!record(v) || !itemKinds.some((k) => k === v.kind) || !text(v.title) || !v.title.trim()) throw invalid();
  for (const field of ['username', 'secret', 'notes', 'url'])
    if (v[field] !== undefined && !text(v[field])) throw invalid();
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
  if (file !== undefined && (!record(file) || !text(file.type) || !text(file.name) || !base64(file.data)))
    throw invalid();
  const otp = v.otp;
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
