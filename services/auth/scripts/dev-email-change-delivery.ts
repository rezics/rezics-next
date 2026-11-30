import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { link, mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type {
  EmailChangeDelivery,
  EmailChangeDeliveryKey,
  EmailChangeDeliveryMessage,
  EmailChangeDeliveryReceipt,
} from '../src/email-change-delivery.ts';

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function snapshot(input: EmailChangeDeliveryMessage) {
  const { deliveryId, accountId, kind, email } = input;
  const recipient = { deliveryId, accountId, kind, email };
  if (kind === 'changed') return recipient;
  return { ...recipient, token: input.token, url: input.url, expiresAt: input.expiresAt.toISOString() };
}

type DeliveryRecord = { binding: string } & (
  | { state: 'accepted'; message: ReturnType<typeof snapshot> }
  | { state: 'erased' }
);

function errorCode(error: unknown) {
  return (error as NodeJS.ErrnoException).code;
}

async function privateDirectory(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const directory = await open(path, constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_RDONLY);
  try {
    const { mode, uid } = await directory.stat();
    const owner = process.geteuid?.();
    if (owner !== undefined && uid !== owner) throw new Error('Local mail directory must belong to the issuer');
    if ((mode & 0o777) !== 0o700) await directory.chmod(0o700);
  } finally {
    await directory.close();
  }
}

async function readRecord(path: string, binding: string): Promise<DeliveryRecord | null> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error) => {
    if (errorCode(error) === 'ENOENT') return null;
    throw error;
  });
  if (!file) return null;
  try {
    const info = await file.stat();
    const owner = process.geteuid?.();
    if (!info.isFile() || (info.mode & 0o777) !== 0o600 || (owner !== undefined && info.uid !== owner))
      throw new Error('Local mail receipt must be private');
    const contents = await file.readFile('utf8');
    let record: DeliveryRecord;
    try {
      record = JSON.parse(contents) as DeliveryRecord;
    } catch {
      throw new Error('Invalid local mail receipt');
    }
    if (!record || (record.state !== 'accepted' && record.state !== 'erased'))
      throw new Error('Invalid local mail receipt');
    if (record.binding !== binding) throw new Error('Local mail delivery ID is already bound');
    return record;
  } finally {
    await file.close();
  }
}

async function withStagingDirectory<T>(prefix: string, use: (staging: string) => Promise<T>): Promise<T> {
  const staging = await mkdtemp(prefix);
  try {
    return await use(staging);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function writeCandidate(staging: string, record: DeliveryRecord) {
  const candidate = resolve(staging, 'message.json');
  const file = await open(candidate, 'wx', 0o600);
  try {
    await file.chmod(0o600);
    await file.writeFile(`${JSON.stringify(record)}\n`, 'utf8');
    await file.sync();
  } finally {
    await file.close();
  }
  return candidate;
}

async function publishFirst(candidate: string, path: string) {
  try {
    await link(candidate, path);
    return true;
  } catch (error) {
    if (errorCode(error) === 'EEXIST') return false;
    throw error;
  }
}

/** Local receiver for native development journeys. Filenames contain no recipient or proof. */
export function localStackEmailChangeDelivery(path: string): EmailChangeDelivery {
  const directory = resolve(path);

  async function locate(key: EmailChangeDeliveryKey) {
    await privateDirectory(directory);
    const identity = hash(key.deliveryId);
    const binding = hash(JSON.stringify([key.deliveryId, key.accountId, key.kind]));
    return {
      path: resolve(directory, `${identity}.json`),
      staging: resolve(directory, `.${identity}.incoming`),
      binding,
    };
  }

  function receipt(
    { deliveryId, accountId, kind }: EmailChangeDeliveryKey,
    state: EmailChangeDeliveryReceipt['state'],
  ): EmailChangeDeliveryReceipt {
    return { deliveryId, accountId, kind, state };
  }

  return {
    async deliver(input) {
      const message = snapshot(input);
      const target = await locate(message);
      const read = () => readRecord(target.path, target.binding);
      let record = await read();
      if (!record) {
        // Erase publishes the terminal receipt before removing this message's staging directory.
        // A pending writer then either observes the tombstone or loses its private staging path.
        try {
          await privateDirectory(target.staging);
          const prefix = resolve(target.staging, 'dispatch-');
          const pending = { binding: target.binding, state: 'accepted', message } as const;
          record = await withStagingDirectory(prefix, async (staging) => {
            const current = await read();
            if (current) return current;
            const candidate = await writeCandidate(staging, pending);
            return (await publishFirst(candidate, target.path)) ? pending : read();
          });
        } catch (error) {
          if (errorCode(error) !== 'ENOENT') throw error;
          record = await read();
          if (!record) throw error;
        }
      }
      if (!record) throw new Error('Local mail receipt unavailable');
      if (record.state === 'accepted' && JSON.stringify(record.message) !== JSON.stringify(message))
        throw new Error('Local mail delivery ID is already bound');
      await rm(target.staging, { recursive: true, force: true });
      return receipt(message, record.state);
    },
    async lookup(key) {
      const target = await locate(key);
      const record = await readRecord(target.path, target.binding);
      if (record) await rm(target.staging, { recursive: true, force: true });
      return record ? receipt(key, record.state) : null;
    },
    async erase(key) {
      const target = await locate(key);
      const current = await readRecord(target.path, target.binding);
      if (current?.state !== 'erased') {
        const erased = { binding: target.binding, state: 'erased' } as const;
        await withStagingDirectory(resolve(directory, '.erase-'), async (staging) => {
          const candidate = await writeCandidate(staging, erased);
          if (!current && (await publishFirst(candidate, target.path))) return;
          const previous = current ?? (await readRecord(target.path, target.binding));
          if (!previous) throw new Error('Local mail receipt unavailable');
          // A present immutable receipt can only move to this same terminal tombstone.
          if (previous.state === 'accepted') await rename(candidate, target.path);
        });
      }
      await rm(target.staging, { recursive: true, force: true });
      return receipt(key, 'erased');
    },
  };
}
