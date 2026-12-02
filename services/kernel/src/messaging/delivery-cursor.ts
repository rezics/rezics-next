import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { routeOf } from '../route/contract.ts';

const VERSION = 1;
const PURPOSE = 'rezics/messaging/delivery-cursor/v1';
const HEADER_BYTES = 2;
const NONCE_BYTES = 12;
const POSITION_BYTES = 8;
const TAG_BYTES = 16;
const TOKEN_BYTES = HEADER_BYTES + NONCE_BYTES + POSITION_BYTES + TAG_BYTES;
const MAX_POSITION = 9_223_372_036_854_775_807n;

export const MESSAGING_DELIVERY_CURSOR_LENGTH = Math.ceil((TOKEN_BYTES * 4) / 3);

export type MessagingDeliveryKeys = Readonly<{ current: number; keys: ReadonlyMap<number, Uint8Array> }>;

function associatedData(header: Uint8Array, accountId: string): Buffer {
  return Buffer.concat([header, Buffer.from(`${PURPOSE}\0${accountId}`, 'utf8')]);
}

function encryptionKey(key: Uint8Array): Buffer {
  return createHmac('sha256', key).update(PURPOSE).digest();
}

/** An account's scanned position can cover undisclosed changes, so keep it confidential. */
export function sealMessagingDeliveryCursor(keys: MessagingDeliveryKeys, accountId: string, position: string): string {
  if (routeOf(accountId) === null) throw new TypeError('Invalid Messaging cursor account');
  if (typeof position !== 'string' || !/^(?:0|[1-9][0-9]{0,18})$/.test(position))
    throw new TypeError('Invalid Messaging cursor position');
  const numericPosition = BigInt(position);
  if (numericPosition > MAX_POSITION) throw new RangeError('Invalid Messaging cursor position');

  const kid = keys.current;
  const key = keys.keys.get(kid);
  if (!Number.isInteger(kid) || kid < 0 || kid > 255 || !key || key.byteLength < 32)
    throw new Error('The current token key must exist and contain at least 32 bytes');

  const header = Buffer.from([VERSION, kid]);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(key), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(header, accountId));
  const plaintext = Buffer.alloc(POSITION_BYTES);
  plaintext.writeBigUInt64BE(numericPosition);
  return Buffer.concat([header, nonce, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]).toString(
    'base64url',
  );
}

export function openMessagingDeliveryCursor(
  keys: MessagingDeliveryKeys,
  accountId: string,
  cursor: string,
): string | null {
  if (
    routeOf(accountId) === null ||
    typeof cursor !== 'string' ||
    cursor.length !== MESSAGING_DELIVERY_CURSOR_LENGTH ||
    !/^[A-Za-z0-9_-]+$/.test(cursor)
  )
    return null;
  const bytes = Buffer.from(cursor, 'base64url');
  if (bytes.length !== TOKEN_BYTES || bytes.toString('base64url') !== cursor || bytes[0] !== VERSION) return null;

  const key = keys.keys.get(bytes[1]!);
  if (!key || key.byteLength < 32) return null;
  const nonceEnd = HEADER_BYTES + NONCE_BYTES;
  const positionEnd = nonceEnd + POSITION_BYTES;
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(key), bytes.subarray(HEADER_BYTES, nonceEnd), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(associatedData(bytes.subarray(0, HEADER_BYTES), accountId));
    decipher.setAuthTag(bytes.subarray(positionEnd));
    const plaintext = Buffer.concat([decipher.update(bytes.subarray(nonceEnd, positionEnd)), decipher.final()]);
    const position = plaintext.readBigUInt64BE();
    return position <= MAX_POSITION ? position.toString() : null;
  } catch {
    return null;
  }
}
