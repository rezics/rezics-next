import { expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { appendHostedRootChapter, type HostedCommandDependencies } from '../../src/content/hosted-chapters-commands.ts';
import readChain from '../../src/content/read-chain.sql';
import * as reads from '../../src/content/reads.ts';
import { RevisionPreconditionError } from '../../src/content/commands.ts';
import { readHostedRevisionSnapshot } from '../../src/content/hosted-version-draft-write.ts';
import { readVersionedHostedPlacement } from '../../src/content/hosted-chapters-version-reads.ts';
import { InvalidHostedStructureError } from '../../src/content/hosted-chapters-model.ts';
import type { HostedRootAppendInput } from '../../src/content/hosted-chapters-model.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { hostedRootAppendBase } from './support/hosted-root-append-setup.ts';
import { observeSql, type SqlExecution } from './support/sql-observer.ts';

setDefaultTimeout(180_000);

/** Native command details complement the mounted author API witness. */
test('native root append retains old drafts/releases, races heads, and replays exact receipts beyond 512', async () => {
  const f = await hostedChaptersFixture();
  const observer = observeSql(f.native.pool);
  try {
    const { parameters, path, source, target, placements, created, published } = await hostedRootAppendBase(f);
    const snapshot = async (revisionId: string) => {
      const selected = await readHostedRevisionSnapshot(f.native.pool, f.catalogueId, revisionId);
      if (!selected) throw new Error('Expected a saved Book revision');
      return selected;
    };
    const original = await snapshot(created.revisionId);
    expect(original.placementCount).toBe(512n);
    const exactPath = `${path}/occurrences/${placements[511]!.occurrenceId}?revisionId=${published.revisionId}`;
    const exactBefore = await f.native.call('GET', exactPath, undefined, { anonymous: true });
    expect(exactBefore.status).toBe(200);
    const dependencies: HostedCommandDependencies = f.commandDependencies();
    const append = (input: HostedRootAppendInput, key = crypto.randomUUID(), other = false) =>
      appendHostedRootChapter(
        dependencies,
        (other ? f.native.system.actors.other : f.native.author).actor,
        f.catalogueId,
        input,
        { idempotencyKey: key, deadline: Date.now() + 120_000, requestId: crypto.randomUUID() },
      );
    const input: HostedRootAppendInput = {
      expectedRevisionId: created.revisionId,
      occurrenceId: f.newOccurrenceId(),
      title: 'After the whole base',
      target,
    };
    await expect(append({ ...input, target: { ...target, sha256: '0'.repeat(64) } })).rejects.toThrow();
    const originalRead = reads.readPostMetadata;
    let changedSource = false;
    const retained = spyOn(reads, 'readPostMetadata').mockImplementation(async (...args) => {
      const result = await originalRead(...args);
      if (args[2] === target.postId && !changedSource) {
        changedSource = true;
        expect((await f.native.revise(source.firstPost, {})).status).toBe(200);
      }
      return result;
    });
    try {
      await expect(append(input)).rejects.toThrow();
      expect(changedSource).toBe(true);
    } finally {
      retained.mockRestore();
    }
    expect(await snapshot(created.revisionId)).toEqual(original);
    const assertBounded = (records: readonly SqlExecution[]) => {
      const writes = records.filter((row) => row.statement.includes('INSERT INTO content.hosted_occurrence('));
      expect(writes).toHaveLength(1);
      // Native metadata admission may repeat retained source checks; it must
      // never select the manuscript bytes or validate earlier placements.
      const probes = records.filter((row) => row.statement === readChain.sql);
      expect(probes.length).toBeGreaterThan(0);
      expect(probes.filter((row) => row.parameters[readChain.params.indexOf('include_body')] === true)).toEqual([]);
    };
    const key = crypto.randomUUID();
    const start = observer.records.length;
    const nativeRead = reads.readPostMetadata;
    let targetObservations = 0;
    const probe = spyOn(reads, 'readPostMetadata').mockImplementation(async (...args) => {
      targetObservations++;
      expect(args[1]).toBe(target.threadId);
      expect(args[2]).toBe(target.postId);
      expect(args[4]).toBe(target.revisionId);
      return nativeRead(...args);
    });
    const first = await append(input, key).finally(() => probe.mockRestore());
    expect(targetObservations).toBe(1);
    assertBounded(observer.records.slice(start));
    const firstSnapshot = await snapshot(first.value.revisionId);
    expect(firstSnapshot).toMatchObject({
      generationId: original.generationId,
      sequence: original.sequence + 1n,
      placementCount: 513n,
    });
    expect(await readVersionedHostedPlacement(f.native.pool, firstSnapshot, input.occurrenceId)).toMatchObject({
      parentId: null,
      ordinal: 512,
      position: 497,
      target,
    });
    expect(await readVersionedHostedPlacement(f.native.pool, original, input.occurrenceId)).toBeNull();
    expect((await f.native.call('GET', `${path}/children`, undefined, { anonymous: true })).value).toMatchObject({
      revisionId: published.revisionId,
      items: [{ occurrenceId: placements[511]!.occurrenceId }],
    });
    const makeNext = (): HostedRootAppendInput => ({
      ...input,
      expectedRevisionId: first.value.revisionId,
      occurrenceId: f.newOccurrenceId(),
    });
    const candidates = [makeNext(), makeNext()];
    const raceStart = observer.records.length;
    const race = await Promise.allSettled(candidates.map((candidate) => append(candidate)));
    expect(race.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const loser = race.find((result) => result.status === 'rejected');
    expect(loser?.status === 'rejected' && loser.reason instanceof RevisionPreconditionError).toBe(true);
    assertBounded(observer.records.slice(raceStart));
    const winner = race.find((result) => result.status === 'fulfilled');
    if (!winner || winner.status !== 'fulfilled') throw new Error('Missing race winner');
    const head = winner.value.value.revisionId;
    expect(await append(input, key)).toMatchObject({ value: first.value, replayed: true });
    await expect(append({ ...input, title: 'Changed operands' }, key)).rejects.toThrow('Idempotency');
    await expect(append({ ...input, expectedRevisionId: head })).rejects.toBeInstanceOf(InvalidHostedStructureError);
    await expect(append(input, key, true)).rejects.toThrow();
    const nextSnapshot = await snapshot(head);
    const nextChapter = candidates[race.indexOf(winner)]!;
    expect(nextSnapshot.placementCount).toBe(514n);
    expect(await readVersionedHostedPlacement(f.native.pool, nextSnapshot, nextChapter.occurrenceId)).toMatchObject({
      parentId: null,
      ordinal: 513,
      position: 498,
      target,
    });
    expect(await snapshot(first.value.revisionId)).toEqual(firstSnapshot);
    expect(await readVersionedHostedPlacement(f.native.pool, firstSnapshot, nextChapter.occurrenceId)).toBeNull();
    expect(
      (
        await f.native.pool.query(
          'SELECT head_revision_id,publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2',
          parameters,
        )
      ).rows[0],
    ).toEqual({ head_revision_id: head, publication_id: published.revisionId });
    // A whole-tree replacement keeps the old snapshots and starts a new ordered draft.
    expect(
      (await f.native.call('POST', `${path}:revise`, { expectedRevisionId: first.value.revisionId, placements: [] }))
        .status,
    ).toBe(412);
    const replacement = await f.native.command(`${path}:revise`, { expectedRevisionId: head, placements: [] }, 200);
    const afterReplacement = await append({
      ...input,
      expectedRevisionId: replacement.revisionId,
      occurrenceId: f.newOccurrenceId(),
    });
    const replaced = await snapshot(afterReplacement.value.revisionId);
    expect(replaced.placementCount).toBe(1n);
    expect(await snapshot(created.revisionId)).toEqual(original);
    expect((await f.native.call('GET', exactPath, undefined, { anonymous: true })).value).toEqual(exactBefore.value);
    await f.native.command(`/v1/posts/${f.catalogueId}:erase`, { reason: 'Withdraw catalogue authority' }, 200);
    await expect(append(input, key)).rejects.toThrow();
    expect((await f.native.call('POST', `${path}:appendRootChapter`, input)).status).toBe(404);
  } finally {
    await observer.close();
    await f.close();
  }
});
