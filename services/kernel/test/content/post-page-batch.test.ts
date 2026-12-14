import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import permission from '../../src/access/permission-check.sql';
import discussionPermission from '../../src/access/permission-discussion-read.sql';
import counts from '../../src/content/reaction-count-page.sql';
import {
  listThreadPosts,
  readPostMetadata,
  type NativePostMetadata,
  type RetainContentRead,
} from '../../src/content/reads.ts';
import chain from '../../src/content/read-chain.sql';
import posts from '../../src/content/read-post-batch.sql';
import range from '../../src/content/page-posts.sql';
import { readingPageRawLimit } from '../../src/content/reading-page.ts';
import discussionHeads from '../../src/content/read-discussion-heads.sql';
import erasurePost from '../../src/content/read-first-erasure-post.sql';
import revisions from '../../src/content/read-revision-batch.sql';
import { createReactionRelayBase, type ReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { observeSql, permissionResourceId, permissionResourceIds } from './support/sql-observer.ts';

async function checkOpeningVoteReadback(world: ReactionRelayBase) {
  const { threadId, postId } = await world.createThread(world.mainBoardId, 'Single opening');
  const path = '/v1/threads/' + threadId + '/posts?limit=20';
  const member = { bearer: world.other.bearer };
  const read = () => world.call('GET', path, member);
  const vote = async (kind: 'upvote' | 'downvote' | null) => {
    const response = await world.call(kind ? 'PUT' : 'DELETE', '/v1/posts/' + postId + '/reaction', {
      ...member,
      key: crypto.randomUUID(),
      ...(kind ? { body: { kind } } : {}),
    });
    expect(response.response.status, response.text).toBe(kind ? 200 : 204);
  };
  await vote('upvote');
  const trace = observeSql(world.system.database.pool);
  try {
    const confirmed = await read();
    expect(confirmed.response.status, confirmed.text).toBe(200);
    expect(confirmed.value?.next).toBeNull();
    expect(confirmed.value?.posts).toMatchObject([{ id: postId, threadId, viewerReaction: 'upvote' }]);
    const buyers = trace.records.filter(({ statement }) => statement.includes("content_post->'benefit'"));
    expect(buyers).toHaveLength(2);
    for (const { parameters } of buyers) expect(parameters).toContain(postId);
    // One initial Thread baseline, then the admitted root and both selected
    // observations. The last observation must still follow private hydration.
    const reads = trace.records.filter(({ statement }) => statement === chain.sql);
    const kinds = reads.map(({ parameters }) => parameters[chain.params.indexOf('kind')]);
    expect(kinds.filter((kind) => kind === 'opening')).toHaveLength(1);
    expect(kinds.filter((kind) => kind === 'thread_post')).toHaveLength(3);
    const bodies = reads.filter(({ parameters }) => parameters[chain.params.indexOf('include_body')] === true);
    expect(bodies).toHaveLength(3);

    const other = await world.call('GET', path, { bearer: world.author.bearer });
    expect(other.response.status, other.text).toBe(200);
    expect(other.value?.posts).toMatchObject([{ id: postId, viewerReaction: null }]);
    const guest = await world.call('GET', path);
    expect(guest.response.status, guest.text).toBe(200);
    expect(guest.value?.posts[0].id).toBe(postId);
    expect(confirmed.value?.posts[0].revisionId).toBe(guest.value?.posts[0].revisionId);
    expect(confirmed.value?.posts[0].body).toEqual(guest.value?.posts[0].body);
    expect(guest.text).not.toContain('viewerReaction');

    for (const occurrence of [1, 2]) {
      trace.armFault({
        match: { statement: buyers[0]!.statement, occurrence },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      const failed = await read();
      expect(failed.response.status, failed.text).toBe(503);
      expect(failed.value).not.toHaveProperty('posts');
      expect(failed.text).not.toContain('viewerReaction');
    }
    for (const kind of ['downvote', null, 'upvote'] as const) {
      await vote(kind);
      expect((await read()).value?.posts).toMatchObject([{ id: postId, viewerReaction: kind }]);
    }

    const hold = trace.hold({ statement: counts.sql }, 'after');
    const waiting = read();
    try {
      await Promise.race([
        hold.entered,
        waiting.then(() => {
          throw new Error('Opening page returned before reading the totals');
        }),
      ]);
      await world.command(
        'POST',
        '/v1/threads/' + threadId + ':takeDown',
        { reason: 'Withdraw the opening during vote readback' },
        { bearer: world.governance.bearer, expectedStatus: 200 },
      );
    } finally {
      hold.release();
      await waiting.catch(() => {});
    }
    const hidden = await waiting;
    expect(hidden.response.status, hidden.text).toBe(404);
    expect(hidden.value).not.toHaveProperty('posts');
    expect(hidden.text).not.toContain('Single opening');
    expect(hidden.text).not.toContain('viewerReaction');
  } finally {
    await trace.close();
  }
}

test('a reply page rechecks its off-page ancestors and exact buyer evidence before exposing bodies', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { pool } = world.system.database;
  const path = `/v1/threads/${world.mainTarget.threadId}/posts`;
  const member = { bearer: world.other.bearer };
  const create = async (text: string, parentId?: string) => {
    const body = fromPlainText(text);
    const { post } = await world.command<{ post: { id: string; parentId: string | null } }>('POST', path, {
      body,
      licence: 'CC0-1.0',
      subjectIds: [],
      ...(parentId ? { parentId } : {}),
    });
    return { id: post.id, parentId: parentId ?? null, body };
  };
  try {
    await checkOpeningVoteReadback(world);
    const top = await create('Root reply');
    // The catalogue and chapter metadata readers require the exact opening
    // revision at both observations, without selecting the document body.
    const threadId = world.mainTarget.threadId;
    const openingId = world.mainTarget.postId;
    const header = await world.call('GET', '/v1/threads/' + threadId);
    expect(header.response.status, header.text).toBe(200);
    const revisionId: string = header.value!.thread.firstPost.revisionId;
    const deps = { pool, clock: () => new Date(), access: world.system.access, tokens: world.system.tokenKeys };
    const guestContext = { actor: { kind: 'anonymous' as const }, deadline: Date.now() + 30_000 };
    const metadata = observeSql(pool);
    try {
      let finish!: Parameters<RetainContentRead<NativePostMetadata>>[0];
      const initial = await readPostMetadata(deps, threadId, openingId, guestContext, revisionId, (check) => {
        finish = check;
      });
      expect(initial.value).toMatchObject({ id: openingId, threadId, revisionId, documentKind: 'opening' });
      expect(initial.value).not.toHaveProperty('body');
      expect((await finish()).value).toEqual(initial.value);
      const probes = metadata.records.filter(({ statement }) => statement === chain.sql);
      const linked = probes.filter(({ parameters }) => parameters[chain.params.indexOf('kind')] === 'thread_post');
      expect(linked).toHaveLength(3);
      for (const { parameters } of linked) {
        expect(parameters[chain.params.indexOf('id')]).toBe(openingId);
        expect(parameters[chain.params.indexOf('thread_id')]).toBe(threadId);
      }
      expect(probes.every(({ parameters }) => parameters[chain.params.indexOf('include_body')] === false)).toBe(true);
      const revisions = probes.filter(({ parameters }) => parameters[chain.params.indexOf('kind')] === 'revision');
      expect(revisions).toHaveLength(3);
      for (const { parameters } of revisions) expect(parameters[chain.params.indexOf('id')]).toBe(revisionId);
      expect((await readPostMetadata(deps, threadId, top.id, guestContext, revisionId)).value).toBeNull();
    } finally {
      await metadata.close();
    }
    const protectedThread = await world.createThread(world.mainBoardId, 'Protected reply');
    const { post: protectedPost } = await world.command<{ post: { id: string } }>(
      'POST',
      `/v1/threads/${protectedThread.threadId}/posts`,
      { body: fromPlainText('Restricted text'), visibility: 'protected', subjectIds: [], licence: 'CC0-1.0' },
    );
    const listing = observeSql(pool, true);
    try {
      const display = () => world.call('GET', '/v1/threads/' + threadId + '/reading-page', member);
      const result = await display();
      expect(result.response.status, result.text).toBe(200);
      expect(result.value?.replies.items).toMatchObject([top]);
      const isPurchase = (statement: string) => statement.includes("content_post->'benefit'");
      expect(listing.records.some(({ statement }) => isPurchase(statement))).toBe(false);
      // Both fresh signed decisions must follow their own reopened metadata,
      // even though document bytes are fetched only before personal hydration.
      const totals = listing.records.findIndex(({ statement }) => statement === counts.sql);
      expect(totals).toBeGreaterThan(0);
      const heads = listing.records.filter(({ statement }) => statement === discussionHeads.sql);
      expect(heads).toHaveLength(4);
      const ranges = listing.records.filter(({ statement }) => statement === range.sql);
      expect(ranges).toHaveLength(0);
      for (const [i, row] of heads.entries()) {
        expect(row.parameters[discussionHeads.params.indexOf('thread_id')]).toBe(threadId);
        const position = listing.records.indexOf(row);
        const limit = row.parameters[discussionHeads.params.indexOf('first_limit')];
        const ids = row.parameters[discussionHeads.params.indexOf('post_ids')];
        if (i % 2 === 0) {
          // One ordered seek supplies the raw interval and its exact source rows.
          expect(limit).toBe(readingPageRawLimit());
          expect(ids).toEqual([]);
        } else {
          expect(limit).toBe(0);
          expect(ids).toEqual([openingId, top.id]);
          // Each later disclosure must independently reopen after Access preparation.
          const previous = listing.records.indexOf(heads[i - 1]!);
          const between = listing.records.slice(previous + 1, position);
          expect(between.some(({ statement }) => /^COMMIT/.test(statement))).toBeTrue();
        }
      }
      const revisionsRead = listing.records.filter(({ statement }) => statement === revisions.sql);
      expect(revisionsRead).toHaveLength(1);
      const fetched = revisionsRead[0]!;
      expect(fetched.parameters[revisions.params.indexOf('include_body')]).toBeTrue();
      const keys = JSON.parse(String(fetched.parameters[revisions.params.indexOf('keys')]));
      expect(keys.map((key: { id: string }) => key.id)).toEqual([result.value!.replies.items[0].revisionId]);
      const openings = listing.records.filter(
        ({ statement, parameters }) =>
          statement === chain.sql && parameters[chain.params.indexOf('include_body')] === true,
      );
      expect(openings.map((row) => row.parameters[chain.params.indexOf('id')])).toEqual([revisionId]);
      // Each half discloses the opening before private admission. Only the
      // independently reopened set can close it afterwards on this path.
      const linked = listing.records.filter(
        ({ statement, parameters }) =>
          statement === chain.sql &&
          parameters[chain.params.indexOf('kind')] === 'thread_post' &&
          parameters[chain.params.indexOf('id')] === openingId,
      );
      expect(linked).toHaveLength(2);
      const erasures = listing.records.filter(({ statement }) => statement === erasurePost.sql);
      const points = listing.records.filter(({ statement }) =>
        statement.startsWith('SELECT 1 FROM content.thread_watch'),
      );
      expect(erasures).toHaveLength(2);
      expect(points).toHaveLength(2);
      const order = [
        linked[0]!,
        erasures[0]!,
        heads[0]!,
        heads[1]!,
        points[0]!,
        linked[1]!,
        points[1]!,
        erasures[1]!,
        heads[2]!,
        heads[3]!,
      ].map((record) => listing.records.indexOf(record));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(result.value?.authorErasure).toEqual({ authorId: world.other.accountId, mayErase: false });
      // Eligibility may use a matched row only inside the checkout that
      // reopened it. Neither side of hydration should select that row twice.
      for (const current of [...linked, heads[1]!, heads[3]!]) {
        const following = listing.records
          .slice(listing.records.indexOf(current) + 1)
          .filter((row) => row.connectionId === current.connectionId);
        const commit = following.findIndex(({ statement }) => statement === 'COMMIT');
        expect(commit).toBeGreaterThan(0);
        const redundant = following
          .slice(0, commit)
          .filter(
            ({ statement, parameters }) =>
              statement === chain.sql &&
              ['thread', 'post'].includes(String(parameters[chain.params.indexOf('kind')])) &&
              [threadId, openingId].includes(String(parameters[chain.params.indexOf('id')])),
          );
        expect(redundant).toHaveLength(0);
      }
      // Hydration can authorize the same pair independently. Bind each page
      // decision to the reopened metadata and its own connection.
      const decisions = [heads[1]!, heads[3]!].map((metadata, index) => {
        const start = listing.records.indexOf(metadata);
        const end = index === 0 ? listing.records.indexOf(fetched) : listing.records.length;
        const page = listing.records
          .slice(start + 1, end)
          .filter(
            (row) =>
              row.connectionId === metadata.connectionId &&
              (row.statement === permission.sql || row.statement === permission['~standard'].query.text) &&
              row.parameters[permission.params.indexOf('action')] === 'post:read' &&
              row.parameters[permission.params.indexOf('actor_id')] === world.other.accountId &&
              permissionResourceIds(row, permission.params).length > 1,
          );
        expect(page).toHaveLength(1);
        expect(permissionResourceIds(page[0]!, permission.params)).toEqual([openingId, top.id]);
        return page[0]!;
      });
      expect(decisions.map((row) => listing.records.indexOf(row) < totals)).toEqual([true, false]);
      expect(fetched.connectionId).toBe(decisions[0]!.connectionId);
      expect(listing.records.indexOf(fetched)).toBeGreaterThan(listing.records.indexOf(decisions[0]!));
      expect(listing.records.indexOf(fetched)).toBeLessThan(totals);
      const last = decisions[1]!;
      const occurrence = listing.records
        .slice(0, listing.records.indexOf(last) + 1)
        .filter(({ statement }) => statement === last.statement).length;
      const start = listing.records.length;
      const ordinary = await world.call('GET', path + '?limit=2', member);
      expect(ordinary.response.status, ordinary.text).toBe(200);
      const other = listing.records.slice(start).filter(({ statement }) => isPurchase(statement));
      expect(other).toHaveLength(4);
      for (const id of [openingId, top.id])
        expect(other.filter(({ parameters }) => parameters.includes(id))).toHaveLength(2);
      for (const lookup of other) expect(lookup.preparedName).toBeUndefined();

      // A warmed connection cannot substitute a previous result for the final observation.
      listing.armFault({
        match: { statement: last.statement, occurrence },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      const failed = await display();
      expect(failed.response.status, failed.text).toBe(503);
      expect(failed.value).not.toHaveProperty('replies');
      expect(failed.text).not.toContain('Root reply');

      // A single protected reply prevents the public-floor batch. A failed
      // buyer observation cannot be treated as no purchase or a public grant.
      const protectedPage = () => world.call('GET', `/v1/threads/${protectedThread.threadId}/reading-page`, member);
      const beforeProtected = listing.records.length;
      const limited = await protectedPage();
      expect(limited.response.status, limited.text).toBe(200);
      expect(limited.text).not.toContain('Restricted text');
      const probes = listing.records.slice(beforeProtected).filter(({ statement }) => isPurchase(statement));
      const selected = probes.findIndex(({ parameters }) => parameters.includes(protectedPost.id));
      expect(selected).toBeGreaterThanOrEqual(0);
      listing.armFault({
        match: { statement: probes[selected]!.statement, occurrence: selected + 1 },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      const unavailable = await protectedPage();
      expect(unavailable.response.status, unavailable.text).toBe(503);
      expect(unavailable.value).not.toHaveProperty('replies');
    } finally {
      await listing.close();
    }
    // Neither a new revision nor withdrawn eligibility may return an old
    // document or its personal controls under the original reply key.
    for (const change of [
      'member deletion',
      'guest deletion',
      'member denial',
      'member edit',
      'thread denial',
      'opening denial',
    ]) {
      const signed = change !== 'guest deletion';
      const replacement = fromPlainText('Replacement reply');
      const separate = await world.createThread(world.mainBoardId, 'Withdraw while reading');
      const { post } = await world.command<{ post: { id: string; revisionId: string } }>(
        'POST',
        `/v1/threads/${separate.threadId}/posts`,
        { body: fromPlainText('Temporary reply'), subjectIds: [], licence: 'CC0-1.0' },
      );
      const observation = observeSql(pool);
      // Losing just the opening during the second erasure probe leaves a
      // readable reply. A partial set must still lose the enclosing Thread.
      const paused = observation.hold(
        change === 'opening denial'
          ? { statement: erasurePost.sql, occurrence: 2 }
          : { statement: change === 'thread denial' ? discussionHeads.sql : counts.sql },
        'after',
      );
      const pending = world.call('GET', `/v1/threads/${separate.threadId}/reading-page`, signed ? member : {});
      try {
        await Promise.race([
          paused.entered,
          pending.then(() => {
            throw new Error(`The page completed before ${change}`);
          }),
        ]);
        if (change === 'thread denial')
          await seedResourceDenial(pool, routeOf(post.id)!, separate.threadId, world.other.accountId, ['thread:read']);
        else if (change === 'opening denial')
          await seedResourceDenial(pool, separate.postRoute, separate.postId, world.other.accountId, ['post:read']);
        else if (change === 'member denial')
          await seedResourceDenial(pool, routeOf(post.id)!, post.id, world.other.accountId, ['post:read']);
        else if (change === 'member edit')
          await world.command(
            'POST',
            `/v1/posts/${post.id}/revisions`,
            { body: replacement, subjectIds: [], licence: 'CC0-1.0' },
            { headers: { 'if-match': JSON.stringify(post.revisionId) }, expectedStatus: 200 },
          );
        else await world.command('DELETE', `/v1/posts/${post.id}`, undefined);
      } finally {
        paused.release();
        await observation.close();
      }
      const withdrawn = await pending;
      const concealed = change === 'thread denial' || change === 'opening denial';
      expect(withdrawn.response.status, withdrawn.text).toBe(concealed ? 404 : 503);
      if (!concealed) expect(withdrawn.value?.code).toBe('dependency_unavailable');
      expect(withdrawn.value).not.toHaveProperty('thread');
      expect(withdrawn.value).not.toHaveProperty('authorErasure');
      expect(withdrawn.value).not.toHaveProperty('watch');
      expect(withdrawn.value).not.toHaveProperty('replies');
      expect(withdrawn.text).not.toContain('Temporary reply');
      expect(withdrawn.text).not.toContain(post.id);
      if (change === 'member edit') {
        const updated = await world.call('GET', `/v1/threads/${separate.threadId}/reading-page`, member);
        expect(updated.response.status, updated.text).toBe(200);
        expect(updated.value?.replies.items[0]).toMatchObject({
          id: post.id,
          body: replacement,
        });
        expect(updated.text).not.toContain(post.revisionId);
      }
      if (change === 'member denial') {
        const page = `/v1/threads/${separate.threadId}/reading-page`;
        const denied = await world.call('GET', page, member);
        expect(denied.response.status, denied.text).toBe(200);
        expect(denied.value?.replies.items).toEqual([]);
        expect(denied.text).not.toContain(post.id);
        expect((await world.call('GET', page)).value?.replies.items).toMatchObject([{ id: post.id }]);
      }
    }
    const parent = await create('Intermediate parent', top.id);
    const firstChild = await create('First nested reply', parent.id);
    const secondChild = await create('Second nested reply', parent.id);
    const free = await create('Still visible');
    const first = await world.call('GET', path + '?limit=3', member);
    expect(first.response.status, first.text).toBe(200);
    expect(first.value?.posts.map((row: { id: string }) => row.id)).toEqual([
      world.mainTarget.postId,
      top.id,
      parent.id,
    ]);
    expect(first.value?.next).toBeString();
    const cursor: string = first.value!.next;
    const actor = world.system.actors.other.actor;
    const clientId = `discussion-reader-${crypto.randomUUID()}`;
    await world.system.nativeAuth.internal.registerClient({
      clientId,
      firstParty: true,
      scopes: [...world.system.auth.ordinaryScopes],
    });
    const otherClient = await world.system.auth.issue({
      accountId: actor.accountId,
      clientId,
      scopes: world.system.auth.ordinaryScopes,
    });
    // The setup credentials outlive their original request evidence. Validate
    // each switch on its own authenticated request before checking the cursor.
    for (const credential of [world.system.actors.author, otherClient]) {
      const deadline = Date.now() + 30_000;
      const switched = await world.system.access.authenticate(credential.bearer, { pool, deadline });
      expect(switched).toMatchObject({
        kind: 'account',
        accountId: credential.actor.accountId,
        clientId: credential.actor.clientId,
        authnEpoch: credential.actor.authnEpoch,
      });
      await expect(listThreadPosts(deps, threadId, { actor: switched, deadline }, cursor, 3)).rejects.toThrow(
        'Invalid content cursor',
      );
    }
    await expect(
      listThreadPosts(
        deps,
        threadId,
        {
          actor: { ...actor, authnEpoch: actor.authnEpoch + 1 },
          deadline: Date.now() + 30_000,
        },
        cursor,
        3,
      ),
    ).rejects.toThrow();
    const next = path + '?limit=3&cursor=' + encodeURIComponent(cursor);
    const read = () => world.call('GET', next, member);
    const trace = observeSql(pool);
    try {
      const before = await read();
      expect(before.response.status, before.text).toBe(200);
      expect(before.value?.posts).toMatchObject([firstChild, secondChild, free]);
      expect(before.value?.next).toBeNull();
      const linked = trace.records.filter(
        ({ statement, parameters }) =>
          statement === chain.sql &&
          ['opening', 'thread_post'].includes(String(parameters[chain.params.indexOf('kind')])),
      );
      expect(linked.some(({ parameters }) => parameters[chain.params.indexOf('kind')] === 'opening')).toBe(true);
      expect(linked.some(({ parameters }) => parameters[chain.params.indexOf('kind')] === 'thread_post')).toBe(true);
      for (const { parameters } of linked) {
        expect(parameters[chain.params.indexOf('include_body')]).toBe(false);
        expect(parameters[chain.params.indexOf('thread_id')]).toBe(world.mainTarget.threadId);
      }
      const buyers = trace.records.filter(({ statement }) => statement.includes("content_post->'benefit'"));
      // Only selected posts receive a buyer probe. Both off-page parents need ordinary, independent access.
      expect(buyers).toHaveLength(6);
      for (const buyer of buyers) {
        const commands = trace.records.filter(
          ({ connectionId, statement }) =>
            connectionId === buyer.connectionId &&
            (statement === buyer.statement || /^(BEGIN|SET LOCAL|COMMIT|ROLLBACK)\b/.test(statement)),
        );
        const position = commands.indexOf(buyer);
        expect(commands[position - 1]?.statement).toMatch(
          /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout = '[1-9][0-9]*ms'$/,
        );
        expect(commands[position + 1]?.statement).toBe('COMMIT');
      }
      for (const { id } of [firstChild, secondChild, free])
        expect(buyers.filter(({ parameters }) => parameters.includes(id))).toHaveLength(2);
      // All five native Post decisions still run in each phase. Only the
      // redundant point read of the already reopened metadata disappears.
      const selectedIds = new Set([firstChild.id, secondChild.id, free.id, parent.id, top.id]);
      const hydration = trace.records.findIndex(({ statement }) => statement === counts.sql);
      expect(hydration).toBeGreaterThan(0);
      const postDecisions = trace.records.flatMap((record, index) => {
        // Match the wire text and decode the bindings of the plan that actually executed.
        const query = [permission, discussionPermission].find(
          (candidate) => record.statement === candidate['~standard'].query.text || record.statement === candidate.sql,
        );
        if (!query || record.parameters[query.params.indexOf('action')] !== 'post:read') return [];
        return [{ id: permissionResourceId(record, query.params), beforeHydration: index < hydration }];
      });
      for (const id of selectedIds)
        expect(postDecisions.filter((row) => row.id === id).map((row) => row.beforeHydration)).toEqual([true, false]);
      expect(
        trace.records.filter(
          ({ statement, parameters }) =>
            statement === chain.sql &&
            parameters[chain.params.indexOf('kind')] === 'post' &&
            selectedIds.has(String(parameters[chain.params.indexOf('id')])),
        ),
      ).toHaveLength(0);
      const pathBatches = trace.records.filter(({ statement }) => statement === posts.sql);
      expect(pathBatches).toHaveLength(9);
      for (const offset of [0, 3, 6]) {
        expect(
          pathBatches
            .slice(offset, offset + 3)
            .map(({ parameters }) => JSON.parse(String(parameters[0])).map((key: { id: string }) => key.id)),
        ).toEqual([[firstChild.id, secondChild.id, free.id], [parent.id], [top.id]]);
      }
      const bodyBatches = trace.records.filter(
        ({ statement, parameters }) =>
          statement === revisions.sql && parameters[revisions.params.indexOf('include_body')] === true,
      );
      expect(bodyBatches).toHaveLength(2);
      trace.armFault({
        match: { statement: buyers[0]!.statement },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      const refused = await read();
      expect(refused.response.status, refused.text).toBe(503);
      expect(refused.value).not.toHaveProperty('posts');
      expect((await read()).value?.posts).toMatchObject([firstChild, secondChild, free]);

      const firstGuestPage = await world.call('GET', path + '?limit=3');
      expect(firstGuestPage.response.status, firstGuestPage.text).toBe(200);
      expect(firstGuestPage.value?.next).toBeString();
      const guestNext = path + '?limit=3&cursor=' + encodeURIComponent(firstGuestPage.value!.next);
      const guestStart = trace.records.length;
      const available = await world.call('GET', guestNext);
      expect(available.response.status, available.text).toBe(200);
      expect(available.value?.posts).toMatchObject([firstChild, secondChild, free]);
      expect(available.text).not.toContain('viewerReaction');
      const observed = trace.records.slice(guestStart);
      expect(observed.filter(({ statement }) => statement === posts.sql)).toHaveLength(9);
      expect(
        observed.some(
          ({ statement, parameters }) =>
            statement === chain.sql && selectedIds.has(String(parameters[chain.params.indexOf('id')])),
        ),
      ).toBe(false);
      expect(observed.some(({ statement }) => statement.includes("content_post->'benefit'"))).toBe(false);

      // Withdraw the ancestor after both initial authorizations but before either retained read.
      const hold = trace.hold({ statement: counts.sql }, 'after');
      const guestHold = trace.hold({ statement: counts.sql, occurrence: 2 }, 'after');
      const pending = read();
      const guestPending = world.call('GET', guestNext);
      try {
        await Promise.race([
          Promise.all([hold.entered, guestHold.entered]),
          Promise.race([pending, guestPending]).then(() => {
            throw new Error('Post page never reached reaction hydration');
          }),
        ]);
        const key = crypto.randomUUID();
        const withdraw = () =>
          world.command(
            'POST',
            `/v1/posts/${parent.id}:takeDown`,
            { reason: 'Withdraw this ancestor' },
            {
              key,
              bearer: world.governance.bearer,
              expectedStatus: 200,
            },
          );
        const removed = await withdraw();
        expect(await withdraw()).toEqual(removed);
        const audit = await pool.query(
          `SELECT reach.actor_account_id, reach.action, decision.security_revision::text AS revision
             FROM access.governance_reach reach
             LEFT JOIN content.moderation_decision decision
               ON decision.route=reach.route AND decision.target_id=reach.resource_id
              AND decision.recorded_transaction_id=reach.transaction_id
            WHERE reach.route=$1 AND reach.resource_id=$2`,
          [routeOf(parent.id), parent.id],
        );
        expect(audit.rows).toEqual([
          {
            actor_account_id: world.governance.accountId,
            action: 'moderation:takedown',
            revision: removed.securityRevision,
          },
        ]);
        const discovery = await pool.query(
          'SELECT 1 FROM content.realm_discovery_operation WHERE route=$1 AND target_id=$2',
          [routeOf(parent.id), parent.id],
        );
        expect(discovery.rows).toEqual([]);
      } finally {
        hold.release();
        guestHold.release();
      }
      for (const after of await Promise.all([pending, guestPending])) {
        expect(after.response.status, after.text).toBe(200);
        expect(after.value?.posts).toMatchObject([free]);
        expect(after.text).not.toContain(firstChild.id);
        expect(after.text).not.toContain(secondChild.id);
      }
    } finally {
      await trace.close();
    }
    const guest = await world.call('GET', path + '?limit=3');
    expect(guest.response.status, guest.text).toBe(200);
    expect(guest.value?.posts[2]).toMatchObject({ id: parent.id, availability: 'withheld', body: null, sha256: null });
    expect(guest.text).not.toContain('Intermediate parent');
    expect(guest.text).not.toContain('viewerReaction');

    const erased = await create('Erased reply bytes');
    await world.command('DELETE', `/v1/posts/${erased.id}`, undefined);
    const readingPath = `/v1/threads/${threadId}/reading-page`;
    const concealed = async (personal: boolean) => {
      const result = await world.call('GET', readingPath, personal ? member : {});
      expect(result.response.status, result.text).toBe(200);
      const { replies, actions } = result.value!;
      for (const id of [parent.id, erased.id]) {
        const entry = replies.items.find((item: { id: string }) => item.id === id);
        expect(entry).toMatchObject({ body: null, sha256: null, removed: true });
        for (const key of ['authorId', 'revisionId', 'decisionId', 'reactions', 'viewerReaction'])
          expect(entry).not.toHaveProperty(key);
        expect(actions.references.some((ref: { id: string }) => ref.id === id)).toBe(false);
      }
      expect(result.text).not.toContain('Erased reply bytes');
      expect(result.text).not.toContain('Intermediate parent');
      expect(result.text).not.toContain('Invisible draft candidate');
      const visible = replies.items.find((item: { id: string }) => item.id === free.id);
      expect(visible).toMatchObject(free);
      if (personal) expect(visible).toHaveProperty('viewerReaction', null);
      else expect(result.text).not.toContain('viewerReaction');
    };
    await concealed(false);
    await concealed(true);

    // Even a new private draft changes the reader's original candidate
    // interval. Do not return the acquired slots under a different frontier.
    const frontier = observeSql(pool);
    const barrier = frontier.hold({ statement: counts.sql }, 'before');
    const waiting = world.call('GET', readingPath, member);
    try {
      await Promise.race([
        barrier.entered,
        waiting.then((result) => {
          throw new Error(`Reading page returned ${result.response.status} before hydration`);
        }),
      ]);
      await world.command('POST', path, {
        body: fromPlainText('Invisible draft candidate'),
        subjectIds: [],
        licence: 'CC0-1.0',
        visibility: 'draft',
      });
    } finally {
      barrier.release();
      await frontier.close();
    }
    const changed = await waiting;
    expect(changed.response.status, changed.text).toBe(503);
    expect(changed.value?.code).toBe('dependency_unavailable');
    expect(changed.value).not.toHaveProperty('thread');
    expect(changed.text).not.toContain('viewerReaction');
    await concealed(true);

    // Reusing the enclosing root for interval selection cannot carry it across
    // a reaction read. The second observation must conceal a withdrawn thread.
    const removal = observeSql(pool);
    const block = removal.hold({ statement: counts.sql }, 'after');
    const reading = world.call('GET', `/v1/threads/${threadId}/reading-page`);
    try {
      await Promise.race([
        block.entered,
        reading.then((result) => {
          throw new Error(`Reading page returned ${result.response.status} before reaction hydration`);
        }),
      ]);
      await world.command(
        'POST',
        `/v1/threads/${threadId}:takeDown`,
        { reason: 'Withdraw during reading' },
        {
          bearer: world.governance.bearer,
          expectedStatus: 200,
        },
      );
    } finally {
      block.release();
      await removal.close();
    }
    const hidden = await reading;
    expect(hidden.response.status, hidden.text).toBe(404);
    expect(hidden.text).not.toContain('Still visible');
    expect(hidden.value).not.toHaveProperty('thread');
  } finally {
    await world.system.close();
  }
}, 180_000);
