import { expect, test } from 'bun:test';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { accessCheck } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createCatalogueResponseAdapter } from '../../src/search/http/catalogue.ts';
import { activeRelease } from '../../src/semantic/definitions.ts';
import openingFloors from '../../src/semantic/list-presentation-opening-floors.sql';
import listPacket from '../../src/semantic/list-public-page-packet.sql';
import floors from '../../src/semantic/public-filter-identity-floors.sql';
import representatives from '../../src/semantic/summaries-representative-editions.sql';
import { observeSql } from '../content/support/sql-observer.ts';
import { createListPresentationFixture } from '../semantic/support/list-presentation-fixture.ts';

const hit = (id: string, type = 'schema:Book') => ({ id, type, labels: { en: 'Atlas' } });

test('standalone guest Book cards share only the compatible opening and close after Summary releases', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const book = await f.create('schema:Book', { 'schema:wordCount': { amount: '+123', unit: '1' } });
    const second = await f.create('schema:Book');
    const edition = await f.create('bf:Instance', { 'schema:exampleOfWork': book });
    const books = [hit(book), hit(second)];
    const active = (await activeRelease(f.pool))!;
    const { access, actor, pool, routeKey, deadline } = await f.deps();
    const catalogue = createCatalogueResponseAdapter({ pool, routeKey });
    const trace = observeSql(pool, true);
    async function fill(subjects = books, shareBookOpening = true, release = active, reader = access) {
      const start = trace.records.length;
      const page = await catalogue.fill(
        { subjects },
        (resource) => accessCheck(reader, actor, 'subject:read', resource, { pool, deadline }),
        ['en'],
        release,
        { deadline, authority: { access: reader, actor }, bookIdentity: true, shareBookOpening },
      );
      return { page, sql: trace.records.slice(start) };
    }
    try {
      const stock = await fill(books, false);
      const { page, sql } = await fill();
      expect(page).toEqual(stock.page);
      expect(page.subjects[0]).toMatchObject({
        summary: { id: book },
        facts: { 'schema:wordCount': [{ kind: 'quantity', amount: '123', unit: '1' }] },
      });
      expect(sql).toHaveLength(stock.sql.length - 5);
      expect(sql.filter((q) => q.statement === representatives['~standard'].query.text)).toHaveLength(1);
      expect(sql.some((q) => q.preparedName === 'semantic_single_summary_language_editions_v1')).toBe(false);
      expect(sql.some((q) => q.statement === openingFloors.sql)).toBe(false);
      const commit = sql.findIndex((q) => q.statement === 'COMMIT');
      expect(commit).toBeGreaterThan(0);
      const opening = sql.slice(0, commit);
      expect(opening.filter((q) => q.preparedName === 'semantic_release_active_v1')).toHaveLength(1);
      expect(opening.some((q) => q.preparedName === 'semantic_list_active_home_release_v1')).toBe(false);
      expect(opening.some((q) => q.statement === listPacket.sql)).toBe(true);
      expect(sql.slice(commit + 1).some((q) => q.statement === floors.sql)).toBe(true);
      expect(sql.slice(commit + 1).some((q) => q.statement === listPacket.sql)).toBe(true);
      expect(f.maximumHeldBackends()).toBe(1);

      // One undisclosed original must leave the others on the complete ordinary List reader.
      const missing = hit(newId(routeOf(book)!));
      for (const other of [hit(edition, 'bf:Instance'), missing]) {
        const mixed = [hit(book), other];
        const current = await fill(mixed);
        expect(current.page).toEqual((await fill(mixed, false)).page);
        expect(current.sql.filter((q) => q.statement === openingFloors.sql)).toHaveLength(1);
        if (other === missing) expect(current.page.subjects[1]?.summary).toBeNull();
      }
      const derived = deriveAccess(access, {});
      const separate = await fill(books, true, active, derived);
      expect(separate.page).toEqual((await fill(books, false, active, derived)).page);
      const firstCommit = separate.sql.findIndex((q) => q.statement === 'COMMIT');
      expect(separate.sql.slice(0, firstCommit).some((q) => q.statement === listPacket.sql)).toBe(false);

      // An identical digest at a different activation is stale even when no Book can be shown.
      await expect(fill([missing], true, { ...active, head: active.head + 1 })).rejects.toMatchObject({
        code: 'search_restart_required',
      });

      trace.armFault({
        match: { statement: floors.sql },
        boundary: 'before',
        error: new ProblemError('semantic_not_ready'),
      });
      const optional = await fill();
      expect(optional.page.subjects[0]?.summary).toEqual(page.subjects[0]?.summary);
      expect(optional.page.subjects[0]).not.toHaveProperty('facts');

      const held = trace.hold({ statement: floors.sql }, 'after');
      const changed = fill();
      try {
        await Promise.race([
          held.entered,
          changed.then(() => {
            throw new Error('Missing independent closing security floors');
          }),
        ]);
        await f.db.admin.query(
          'UPDATE semantic.subject SET security_revision = security_revision + 1 WHERE route = $1 AND subject_id = $2',
          [routeOf(book), book],
        );
      } finally {
        held.release();
      }
      const refused = await changed;
      expect(refused.page.subjects[0]?.summary).toEqual(page.subjects[0]?.summary);
      expect(refused.page.subjects[0]).not.toHaveProperty('facts');
      expect(refused.sql.some((q) => q.statement === openingFloors.sql)).toBe(false);
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);
