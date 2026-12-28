import { expect, test } from 'bun:test';
import { readBookScorePairs } from '../../src/library/reading-report-scores.ts';
import { STANDARD_RATING_MEASUREMENT } from '../../src/rating/register.ts';
import { communityFixtureRuntime } from '../community/community-driver.ts';
import { createFigureFixture } from '../rating/support/figure-fixture.ts';

test('reading comparisons pair the current owner with published Global means on the same work', async () => {
  const fixture = await createFigureFixture({ subjects: 2, deferMembership: true });
  try {
    const { access } = communityFixtureRuntime().system;
    const { pool } = fixture.database;
    const ready = fixture.subjectIds[0]!;
    const belowThreshold = fixture.subjectIds[1]!;
    const voter = fixture.globalVoters[0]!;
    for (const account of fixture.globalVoters) await fixture.vote(ready, account, account === voter ? 0 : 17);
    await fixture.vote(belowThreshold, voter, 20);
    const published = await fixture.published(ready, 5);
    await fixture.published(belowThreshold, 1);

    const authenticate = (bearer: string) => access.authenticate(bearer, { pool, deadline: Date.now() + 30_000 });
    const owner = await authenticate(voter.bearer);
    const read = (actor: typeof owner) =>
      readBookScorePairs({ pool, access, actor, deadline: Date.now() + 30_000 }, [belowThreshold, ready, ready]);

    // A real zero and a half-step score share the same mean, even before a Bayesian prior exists.
    const pairs = await read(owner);
    expect([...pairs]).toEqual([
      [
        ready,
        {
          questionId: STANDARD_RATING_MEASUREMENT.questionId,
          questionRevision: 1,
          ownUnits: 0,
          globalMean: 6.8,
          globalCount: 5,
          voteRevision: 1,
          figureRevision: published.revision,
        },
      ],
    ]);
    const other = await read(await authenticate(fixture.globalVoters[1]!.bearer));
    expect(other.get(ready)).toEqual({ ...pairs.get(ready), ownUnits: 17 });
    const missing = await read(await authenticate(fixture.realmMembers[0]!.bearer));
    expect(missing.size).toBe(0);
    await expect(
      read({ ...owner, scopes: owner.scopes.filter((scope) => scope !== 'rating:vote') }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  } finally {
    await fixture.close();
  }
}, 180_000);
