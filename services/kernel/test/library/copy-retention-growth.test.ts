import { afterAll, beforeAll, expect, test } from 'bun:test';
import { compileCatalogue } from '@rezics/definitions/compile';
import { fixture } from '../../../../packages/definitions/test/support/library-profiles.ts';
import { createCopyCommands } from '../../src/library/copies.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { authenticateAccount } from '../support/admitted-access.ts';
import { checkGrowth, openGrowthDatabase, seed, type GrowthDatabase } from '../support/growth.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

const scopes = ['subject:read', 'copy:create', 'copy:update', 'copy:delete', 'copy:read', 'copy:list'];
let db: GrowthDatabase, f: NativeProfileFixture;
let owner: Awaited<ReturnType<NativeProfileFixture['identity']>>, other: typeof owner, remote: typeof owner;
let commands: ReturnType<typeof createCopyCommands>;
let subjectId: string;
const now = Date.now();
const clock = () => new Date(now);
beforeAll(async () => {
  db = await openGrowthDatabase();
  f = await createProfileEntryFixture({ pool: db.pool, clock, projectLinks: false });
  owner = await f.identity(scopes, 4095);
  other = await f.identity(scopes, 4095);
  remote = await f.identity(scopes, 4094);
  await f.activate(
    await f.publish(
      await compileCatalogue(
        fixture({
          id: 'fixture.copy-retention-growth',
          copies: { kinds: [{ id: 'installation', statuses: [{ id: 'licensed' }] }] },
        }),
      ),
    ),
  );
  subjectId = await f.createSubject('game');
  commands = createCopyCommands({ pool: db.pool, access: f.access, tokens: f.tokens, clock });
}, 120_000);
afterAll(async () => {
  await f?.close();
  await db?.close();
});
async function actor(person = owner) {
  return authenticateAccount(f.access, { pool: db.pool, deadline: deadlineFor(30_000) }, person.actor);
}
const input = () => ({ subjectId, kind: 'installation', status: 'licensed', note: 'native growth holding' });
async function grow(scale: number, previous: number) {
  await seed(
    db,
    {
      name: 'copy-retention-native-noise',
      hotPartition: 4095,
      async write(_target, { ordinal }) {
        // Every unrelated live/deleted identity and its provenance/receipts/outbox come
        // from the actual owning command, including other-owner and other-partition noise.
        const person = [owner, other, remote][ordinal % 3]!;
        const current = await actor(person);
        const item = await commands.createCopy(current, input(), entryKey());
        if (ordinal % 2 === 0) await commands.deleteCopy(current, item.value.id, item.value.revision, entryKey());
      },
    },
    { from: previous, to: scale },
  );
}

test('lifecycle point work stays constant at 64/512/4096 unrelated native live/deleted identities and histories', async () => {
  let currentActor = await actor();
  let selected = await commands.createCopy(currentActor, input(), entryKey());
  const sibling = await commands.createCopy(currentActor, input(), entryKey());
  await checkGrowth(db, {
    name: 'copy lifecycle native whole command',
    scales: [64, 512, 4096],
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    async grow(_db, scale, previous) {
      await grow(scale, previous);
    },
    async prepare() {
      currentActor = await actor();
    },
    async warmup() {
      currentActor = await actor();
      await exercise();
    },
    async operation() {
      await exercise();
    },
  });
  async function exercise() {
    const id = selected.value.id,
      before = selected.value.revision,
      key = entryKey();
    const d1 = await commands.deleteCopy(currentActor, id, before, key);
    expect((await commands.deleteCopy(currentActor, id, before, key)).replayed).toBe(true);
    const descriptor = { deletionId: d1.transactionId, revision: before + 1 };
    const undo = await commands.restoreCopy(currentActor, id, descriptor, entryKey());
    await expect(commands.restoreCopy(currentActor, id, descriptor, entryKey())).rejects.toMatchObject({
      code: 'copy_restore_occupied',
    });
    // Two different fresh commands compete for one current episode/revision.
    const results = await Promise.allSettled(
      [entryKey(), entryKey()].map((key) => commands.deleteCopy(currentActor, id, undo.value.revision, key)),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const winner = results.find((result) => result.status === 'fulfilled');
    if (!winner || winner.status !== 'fulfilled') throw new Error('No native deletion won');
    await expect(commands.restoreCopy(currentActor, id, descriptor, entryKey())).rejects.toMatchObject({
      code: 'copy_restore_stale',
    });
    selected = await commands.restoreCopy(
      currentActor,
      id,
      { deletionId: winner.value.transactionId, revision: undo.value.revision + 1 },
      entryKey(),
    );
    expect((await commands.readCopy(currentActor, sibling.value.id)).revision).toBe(1);
  }
}, 240_000);
