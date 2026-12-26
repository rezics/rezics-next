import { expect, test } from 'bun:test';
import { actionCatalogue } from '../../src/http/request.ts';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { compileViewerActionBindings } from '../../src/access/viewer-actions.ts';
import type { LibraryProfilePin } from '../../src/library/profile.ts';
import { readViewerPersonalActionsPage } from '../../src/library/viewer-personal-actions.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { routeOf } from '../../src/route/route.ts';
import { subjectViewerActionResources } from '../../src/semantic/viewer-actions.ts';
import { createSourceStatisticLifecycleFixture } from '../rating/source-statistic-lifecycle-fixture.ts';
import { bindNativeLibraryFixture } from './support/native-library-fixture-binding.ts';

test('the native Collection viewer producer recognizes only the accepted Book profile', async () => {
  const fixture = await createSourceStatisticLifecycleFixture();
  let restoreLibrary: (() => void) | undefined;
  try {
    const { admin, pool } = fixture.database;
    restoreLibrary = bindNativeLibraryFixture({ pool, access: fixture.access, routeKey: fixture.routeKey });
    await admin.query(
      `INSERT INTO semantic.definition_release (route, digest, body, recorded_transaction_id)
       VALUES (0,$1,$2::jsonb,$3) ON CONFLICT (route, digest) DO NOTHING`,
      [bundledDigest, JSON.stringify(bundledRelease), randomUUID()],
    );
    const pinned = await fixture.createSubject();
    const series = await fixture.createSubject();
    const deadline = Date.now() + 60_000;
    const credential = await fixture.bearerForScopes(['subject:read', 'library_entry:read']);
    const reader = await fixture.access.authenticate(credential, { pool, deadline });
    if (reader.kind !== 'account') throw new Error('Expected the authenticated Library owner');

    const entries: [string, LibraryProfilePin][] = [
      [
        pinned,
        {
          provenance: 'profile',
          releaseDigest: bundledDigest,
          acceptingType: 'schema:Book',
          profileId: 'book.reading',
        },
      ],
      [
        series,
        {
          provenance: 'profile',
          releaseDigest: bundledDigest,
          acceptingType: 'schema:TVSeries',
          profileId: 'anime.series',
        },
      ],
    ];
    for (const [subjectId, pin] of entries) {
      await admin.query(
        `INSERT INTO library.entry
         (route,account_id,subject_id,state,revision,created_at,updated_at,transaction_id,incarnation_id,library_profile_pin)
         VALUES($1,$2,$3,'completed',1,now(),now(),$4,$5,$6)`,
        [routeOf(reader.accountId), reader.accountId, subjectId, randomUUID(), randomUUID(), pin],
      );
    }
    const runtime = {
      access: fixture.access,
      resources: subjectViewerActionResources(),
      bindings: compileViewerActionBindings(fixture.app.routes, actionCatalogue(fixture.app)),
      clock: () => new Date(),
    };
    const facts = await readViewerPersonalActionsPage(
      { pool, viewerActionRuntime: () => runtime },
      reader,
      [
        { rowKey: 'pinned', subjectId: pinned, resourceType: 'schema:Book' },
        { rowKey: 'series', subjectId: series, resourceType: 'schema:Book' },
      ],
      STANDARD_QUESTION_ID,
      deadline,
      true,
    );
    expect(facts).toMatchObject({
      state: 'current',
      rows: [
        {
          rowKey: 'pinned',
          subjectId: pinned,
          entry: { state: 'present', entryState: 'completed', bookCompleted: true },
        },
        { rowKey: 'series', subjectId: series, entry: { state: 'present', entryState: 'completed' } },
      ],
    });
    if (facts.state !== 'current') throw new Error('Expected current Collection viewer facts');
    expect(facts.rows[1]!.entry).not.toHaveProperty('bookCompleted');
  } finally {
    restoreLibrary?.();
    await fixture.close();
  }
}, 120_000);
