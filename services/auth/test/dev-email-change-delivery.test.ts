import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { localStackEmailChangeDelivery } from '../scripts/dev-email-change-delivery.ts';
import type { EmailChangeDeliveryMessage } from '../src/email-change-delivery.ts';

const scratch = resolve(import.meta.dir, '../../../.temp');
const proof = {
  deliveryId: '../../verification-id',
  accountId: 'account-id',
  kind: 'verify-new',
  email: 'new@example.test',
  token: 'mailbox-proof',
  url: 'http://localhost/confirm#proof=mailbox-proof',
  expiresAt: new Date('2026-12-01T00:10:00Z'),
} satisfies EmailChangeDeliveryMessage;

test('local mail retains exact private receipts and erases message contents', async () => {
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(resolve(scratch, 'email-change-'));
  try {
    const mailbox = resolve(directory, 'mailbox');
    await mkdir(mailbox, { mode: 0o755 });
    const sender = localStackEmailChangeDelivery(mailbox);
    const receiver = localStackEmailChangeDelivery(mailbox);
    const key = { deliveryId: proof.deliveryId, accountId: proof.accountId, kind: proof.kind };
    const accepted = { ...key, state: 'accepted' } as const;
    const deliveries = await Promise.all([sender.deliver(proof), receiver.deliver(proof)]);
    expect(deliveries).toEqual([accepted, accepted]);
    expect(await receiver.lookup(key)).toEqual(accepted);
    await expect(receiver.deliver({ ...proof, email: 'other@example.test' })).rejects.toThrow('already bound');
    await expect(receiver.lookup({ ...key, accountId: 'different-account' })).rejects.toThrow('already bound');

    const filename = `${createHash('sha256').update(key.deliveryId).digest('hex')}.json`;
    const path = resolve(mailbox, filename);
    expect(await readdir(mailbox)).toEqual([filename]);
    expect((await stat(mailbox)).mode & 0o777).toBe(0o700);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const stored = JSON.parse(await readFile(path, 'utf8'));
    expect(stored.message).toEqual({ ...proof, expiresAt: proof.expiresAt.toISOString() });

    const notice = {
      deliveryId: 'notice-id',
      accountId: proof.accountId,
      kind: 'changed',
      email: 'old@example.test',
    } satisfies EmailChangeDeliveryMessage;
    await receiver.deliver(notice);
    const noticeFilename = `${createHash('sha256').update(notice.deliveryId).digest('hex')}.json`;
    expect(JSON.parse(await readFile(resolve(mailbox, noticeFilename), 'utf8')).message).toEqual(notice);

    const erased = { ...key, state: 'erased' } as const;
    expect(await receiver.erase(key)).toEqual(erased);
    expect(await sender.lookup(key)).toEqual(erased);
    expect(await sender.deliver(proof)).toEqual(erased);
    expect(await sender.erase(key)).toEqual(erased);
    const tombstone = JSON.parse(await readFile(path, 'utf8'));
    expect(tombstone).toEqual({ binding: stored.binding, state: 'erased' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('local mail fences late dispatch and refuses a symlinked mailbox', async () => {
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(resolve(scratch, 'email-change-'));
  try {
    const mailbox = resolve(directory, 'mailbox');
    const sender = localStackEmailChangeDelivery(mailbox);
    const key = { deliveryId: proof.deliveryId, accountId: proof.accountId, kind: proof.kind };
    expect(await sender.lookup(key)).toBeNull();
    expect(await sender.erase(key)).toEqual({ ...key, state: 'erased' });
    expect(await sender.deliver(proof)).toEqual({ ...key, state: 'erased' });

    const concurrent = { ...proof, deliveryId: 'racing-delivery' };
    await Promise.all([sender.deliver(concurrent), sender.erase(concurrent)]);
    expect((await sender.lookup(concurrent))?.state).toBe('erased');
    for (const filename of await readdir(mailbox)) {
      expect(await readFile(resolve(mailbox, filename), 'utf8')).not.toContain('mailbox-proof');
    }

    const target = resolve(directory, 'outside');
    await mkdir(target, { mode: 0o700 });
    await writeFile(resolve(target, 'original'), 'untouched');
    const linked = resolve(directory, 'symlink');
    await symlink(target, linked);
    await expect(localStackEmailChangeDelivery(linked).deliver(proof)).rejects.toThrow();
    expect(await readdir(target)).toEqual(['original']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
