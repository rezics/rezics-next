import { expect, test } from 'bun:test';
import canonicalize from 'canonicalize';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { digest } from '../../scripts/restore/evidence.ts';
import {
  openLivePlan,
  verifyObservation,
  type LiveCustody,
  type LiveObservation,
  type LivePlan,
} from '../../scripts/restore/live-evidence.ts';
import { newId } from '../../src/route/route.ts';

const invalid = 'Invalid restore evidence';

async function issue(path: string, record: unknown, key: KeyObject) {
  const bytes = Buffer.from(canonicalize(record)!);
  await writeFile(path, bytes);
  await writeFile(path + '.sig', sign(null, bytes, key));
  return digest(bytes);
}

test('a live installation authorizes only its signed homes and the exact two independent original observations', async () => {
  const root = resolve(import.meta.dir, '../../../../.temp');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'live-receiving-'));
  try {
    const recovery = generateKeyPairSync('ed25519');
    const custody = generateKeyPairSync('ed25519');
    const file = join(directory, 'plan.json');
    const proof = join(directory, 'custody.json');
    const installation = (database: string) => ({
      database,
      systemIdentifier: '9876543210',
      timeline: 2,
      incarnation: crypto.randomUUID(),
    });
    const plan: LivePlan = {
      format: 'rezics.live-receiving/v1',
      auth: { ...installation('auth'), admission: null },
      platform: installation('platform'),
      main: installation('main'),
      firstPartition: 7,
      lastPartition: 9,
      issuedAt: Date.now() - 1000,
      expiresAt: Date.now() + 60000,
      ownerInstallation: digest('operator'),
      writerFence: digest('fence'),
    };
    const open = (pin: string, root = custody.publicKey) => openLivePlan(file, pin, recovery.publicKey, root);
    const pin = await issue(file, plan, recovery.privateKey);
    await expect(open(pin, recovery.publicKey)).rejects.toThrow(invalid);
    await expect(open(digest('another plan'))).rejects.toThrow(invalid);
    const inventory = await open(pin);
    expect(inventory.select(7)).toBeGreaterThan(0);
    expect(() => inventory.select(10)).toThrow(invalid);
    const binding = (owner: string, revision: string) => ({
      partition: 7,
      sourceGeneration: crypto.randomUUID(),
      sourceEpoch: 2,
      sourceOwner: owner,
      controlRevision: revision,
      databaseIdentity: plan.auth.systemIdentifier + '/' + plan.auth.database,
      restoreGeneration: plan.auth.incarnation,
      receivingIncarnation: plan.auth.incarnation,
      ownerInstallation: plan.ownerInstallation,
      writerFence: plan.writerFence,
    });
    const actual: LiveObservation = {
      obligation: {
        route: 112,
        accountId: newId(112),
        version: 1,
        at: '2026-12-01 08:04:43.123456+00',
        minimumAuthnEpoch: '6',
        receiptId: crypto.randomUUID(),
        ordinal: '4000',
      },
      mainOrdinal: '300',
      continuationId: crypto.randomUUID(),
      nativeObligationId: '9007199254741003',
      platformBinding: binding('platform', '7'),
      mainBinding: binding('main', '3'),
    };
    const record: LiveCustody = {
      format: 'rezics.live-custody/v1',
      planDigest: pin,
      ...actual,
      physicalClosure: digest('physical'),
      receivingClosure: digest('receiving'),
      externalClosure: digest('external'),
    };
    await issue(proof, record, recovery.privateKey);
    await expect(inventory.readCustody(proof)).rejects.toThrow(invalid);
    await issue(proof, record, custody.privateKey);
    const verified = await inventory.readCustody(proof);
    verifyObservation(verified, actual);
    for (const changed of [
      { mainOrdinal: actual.obligation.ordinal },
      { nativeObligationId: '9007199254741004' },
      { continuationId: crypto.randomUUID() },
      { mainBinding: { ...actual.mainBinding, sourceGeneration: crypto.randomUUID() } },
      { platformBinding: { ...actual.platformBinding, controlRevision: '8' } },
      { obligation: { ...actual.obligation, receiptId: crypto.randomUUID() } },
      { obligation: { ...actual.obligation, at: '2026-12-01 08:04:43.123457+00' } },
    ])
      expect(() => verifyObservation(verified, { ...actual, ...changed })).toThrow(invalid);
    for (const changed of [
      { planDigest: digest('previous') },
      { physicalClosure: '0'.repeat(64) },
      { mainBinding: { ...actual.mainBinding, writerFence: digest('unrelated') } },
      { platformBinding: { ...actual.platformBinding, receivingIncarnation: crypto.randomUUID() } },
    ]) {
      await issue(proof, { ...record, ...changed }, custody.privateKey);
      await expect(inventory.readCustody(proof)).rejects.toThrow(invalid);
    }
    for (const changed of [
      { main: plan.platform },
      { expiresAt: Date.now() - 1 },
      { auth: { ...plan.auth, admission: '' } },
    ]) {
      await expect(open(await issue(file, { ...plan, ...changed }, recovery.privateKey))).rejects.toThrow(invalid);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
