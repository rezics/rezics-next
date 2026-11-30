import { expect, mock, test } from 'bun:test';
import type { AchievementEvidenceResult } from '../../src/achievement/contract.ts';
import {
  AchievementPostObservationPending,
  createAchievementPostObservation,
  type AchievementFirstPostClaim,
  type AchievementPostObservationPorts,
  type AchievementPostPublication,
} from '../../src/achievement/post-observation.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId } from '../../src/route/route.ts';

const accountId = newId(401);
const postId = newId(43);
const sourceEventId = newId(32);
const occurredAt = '2026-11-30T12:30:00.123456Z';
const source = 'approved-post';
const key = { source, accountId, sourceId: postId } as const;
const locator = { partition: 2, epoch: 3, position: '17', eventId: sourceEventId };
const event: CloudEvent = {
  specversion: '1.0',
  id: sourceEventId,
  source: 'urn:rezics:log:2.3',
  type: 'com.rezics.content.post.published.v1',
  subject: postId,
  datacontenttype: 'application/json',
  sequence: '0000000000000000017',
  time: occurredAt,
  data: {
    actorId: accountId,
    itemId: postId,
    threadId: newId(43),
    revisionId: newId(43),
    placeId: newId(71),
    kind: 'discussion',
    subjectIds: [],
    activityAt: occurredAt,
  },
};
const opening: AchievementPostPublication = { accountId, sourceEventId, postId, occurredAt, documentKind: 'opening' };
const receipt = { ...key, eventId: sourceEventId };
const committed: AchievementEvidenceResult = { receipt, unlocks: [{ key: 'contribution', version: 1 }] };
const evidence = {
  ...receipt,
  occurredAt,
  profileSafe: true,
  contentPublication: { epoch: locator.epoch, position: locator.position },
};

function fixture(
  options: {
    publication?: AchievementPostPublication | null;
    claim?: AchievementFirstPostClaim;
    existing?: AchievementEvidenceResult;
    recorded?: AchievementEvidenceResult;
  } = {},
) {
  const findEvidence = mock<AchievementPostObservationPorts['findEvidence']>(async () => options.existing ?? null);
  const readPublicPostPublication = mock<AchievementPostObservationPorts['readPublicPostPublication']>(async () =>
    options.publication === undefined ? opening : options.publication,
  );
  const readFirstPostClaim = mock<AchievementPostObservationPorts['readFirstPostClaim']>(
    async () => options.claim ?? { kind: 'outside-policy' },
  );
  const recordEvidence = mock<AchievementPostObservationPorts['recordEvidence']>(
    async () => options.recorded ?? committed,
  );
  const ports = { findEvidence, readPublicPostPublication, readFirstPostClaim, recordEvidence };
  const observation = createAchievementPostObservation(ports);
  return { ...ports, observe: observation.run, observeLocator: observation.runPublication };
}

test('a current public reply records Achievement evidence without reading or making a first claim', async () => {
  const trial = fixture({ publication: { ...opening, documentKind: 'reply' }, claim: { kind: 'unclaimed' } });
  expect(await trial.observe(event)).toEqual({ kind: 'recorded', result: committed });
  expect(trial.findEvidence).toHaveBeenCalledWith(key);
  expect(trial.readPublicPostPublication).toHaveBeenCalledWith(locator);
  expect(trial.readFirstPostClaim).not.toHaveBeenCalled();
  expect(trial.recordEvidence).toHaveBeenCalledTimes(1);
  expect(trial.recordEvidence).toHaveBeenCalledWith(evidence);
});

test('an exact committed result replays without current disclosure, first-claim or write calls', async () => {
  const trial = fixture({ existing: committed, publication: null });
  expect(await trial.observe(event)).toEqual({ kind: 'replayed', result: committed });
  expect(trial.findEvidence).toHaveBeenCalledWith(key);
  expect(trial.readPublicPostPublication).not.toHaveBeenCalled();
  expect(trial.readFirstPostClaim).not.toHaveBeenCalled();
  expect(trial.recordEvidence).not.toHaveBeenCalled();

  const copiedEvent = { ...event, id: newId(32) };
  await expect(trial.observe(copiedEvent)).rejects.toThrow('receipt does not match');
  expect(trial.recordEvidence).not.toHaveBeenCalled();
});

test('an opening outside policy or later than the account claim records only in Achievement', async () => {
  for (const claim of [{ kind: 'outside-policy' }, { kind: 'claimed', sourceEventId: newId(32) }] as const) {
    const trial = fixture({ claim });
    expect(await trial.observe(event)).toEqual({ kind: 'recorded', result: committed });
    expect(trial.readFirstPostClaim).toHaveBeenCalledWith({ accountId, occurredAt });
    expect(trial.recordEvidence).toHaveBeenCalledWith(evidence);
  }
});

test('an exact opening claim delegates to Incentive and an unclaimed opening remains retryable', async () => {
  const first = fixture({ claim: { kind: 'claimed', sourceEventId } });
  expect(await first.observe(event)).toEqual({ kind: 'delegated' });
  expect(first.recordEvidence).not.toHaveBeenCalled();

  const pending = fixture({ claim: { kind: 'unclaimed' } });
  await expect(pending.observe(event)).rejects.toBeInstanceOf(AchievementPostObservationPending);
  expect(pending.recordEvidence).not.toHaveBeenCalled();
  pending.readFirstPostClaim.mockResolvedValue({ kind: 'claimed', sourceEventId });
  expect(await pending.observe(event)).toEqual({ kind: 'delegated' });
  expect(pending.recordEvidence).not.toHaveBeenCalled();

  const invalid = fixture({ claim: { kind: 'claimed', sourceEventId: '' } });
  await expect(invalid.observe(event)).rejects.toThrow('invalid event ID');
  expect(invalid.recordEvidence).not.toHaveBeenCalled();
});

test('a non-public source does not elect, and a mismatched Content witness fails closed', async () => {
  const unavailable = fixture({ publication: null });
  expect(await unavailable.observe(event)).toEqual({ kind: 'ignored' });
  expect(unavailable.readFirstPostClaim).not.toHaveBeenCalled();
  expect(unavailable.recordEvidence).not.toHaveBeenCalled();
  for (const witness of [
    { sourceEventId: newId(32) },
    { accountId: newId(401) },
    { postId: newId(43) },
    { occurredAt: '2026-11-30T12:30:00.123457Z' },
  ]) {
    const trial = fixture({ publication: { ...opening, ...witness } });
    await expect(trial.observe(event)).rejects.toThrow('Content publication witness does not match');
    expect(trial.readFirstPostClaim).not.toHaveBeenCalled();
    expect(trial.recordEvidence).not.toHaveBeenCalled();
  }
});

test('an invalid source address cannot even look up an existing award', async () => {
  const trial = fixture();
  for (const changed of [
    { type: 'com.rezics.content.post.created.v1' },
    { source: 'urn:rezics:log:3.3' },
    { subject: newId(43) },
  ]) {
    expect(await trial.observe({ ...event, ...changed })).toEqual({ kind: 'ignored' });
  }
  expect(trial.findEvidence).not.toHaveBeenCalled();
  expect(trial.readPublicPostPublication).not.toHaveBeenCalled();
});

test('an owner refusing current admission does not report a recorded observation', async () => {
  const trial = fixture({ recorded: { receipt: null, unlocks: [] } });
  expect(await trial.observe(event)).toEqual({ kind: 'ignored' });
  expect(trial.recordEvidence).toHaveBeenCalledTimes(1);
});

test('durable work reopens only the exact Content locator and never writes for a hidden or mismatched source', async () => {
  const valid = fixture();
  expect(await valid.observeLocator(locator)).toEqual({ kind: 'recorded', result: committed });
  expect(valid.readPublicPostPublication).toHaveBeenCalledWith(locator);
  expect(valid.readFirstPostClaim).toHaveBeenCalledWith({ accountId, occurredAt });
  expect(valid.recordEvidence).toHaveBeenCalledWith(evidence);

  const replay = fixture({ existing: committed });
  expect(await replay.observeLocator(locator)).toEqual({ kind: 'replayed', result: committed });
  expect(replay.recordEvidence).not.toHaveBeenCalled();
  expect(replay.readFirstPostClaim).not.toHaveBeenCalled();

  const hidden = fixture({ publication: null });
  expect(await hidden.observeLocator(locator)).toEqual({ kind: 'ignored' });
  expect(hidden.recordEvidence).not.toHaveBeenCalled();
  const wrong = fixture({ publication: { ...opening, sourceEventId: newId(32) } });
  await expect(wrong.observeLocator(locator)).rejects.toThrow('witness does not match the locator');
  expect(wrong.recordEvidence).not.toHaveBeenCalled();
});
