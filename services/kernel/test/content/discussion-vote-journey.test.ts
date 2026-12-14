import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import timeInverse from '../../src/access/permission-time-empty-inverse.sql';
import counts from '../../src/content/reaction-count-page.sql';
import chain from '../../src/content/read-chain.sql';
import slots from '../../src/content/reaction-viewer.sql';
import { observeSql } from './support/sql-observer.ts';
import {
  createReactionRelayBase,
  snapshotReactionOperation,
  type CallOptions,
  type ReactionEventCapture,
  type ReactionWorkRuntime,
} from './reaction-relay-convergence-fixture.ts';

const message = (text: string) => ({ body: fromPlainText(text), licence: 'CC0-1.0', subjectIds: [] });

// Run through the HTTP handler with real Auth. The two actors use only the mounted vote kinds.
test('readers can find an edited reply and confirm a vote before a paused relay catches up', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { author, other } = world;
  const { pool } = world.system.database;
  let effects: ReactionWorkRuntime | undefined;
  const timings: { operation: string; ms: number; bytes: number; status: number }[] = [];
  const visibility: { operation: string; ms: number }[] = [];
  const request = async (operation: string, method: string, path: string, options: CallOptions = {}, status = 200) => {
    const start = performance.now();
    const result = await world.call(method, path, options);
    timings.push({
      operation,
      ms: performance.now() - start,
      bytes: Buffer.byteLength(result.text),
      status: result.response.status,
    });
    expect(result.response.status, result.text).toBe(status);
    return result;
  };
  const publish = async (op: string, path: string, body: unknown, revisionId?: string) => {
    const options = {
      bearer: author.bearer,
      key: crypto.randomUUID(),
      body,
      ...(revisionId ? { headers: { 'if-match': JSON.stringify(revisionId) } } : {}),
    };
    const status = revisionId ? 200 : 201;
    const first = await request(op, 'POST', path, options, status);
    const acknowledged = performance.now();
    return {
      value: first.value!,
      visible: (operation = op) => visibility.push({ operation, ms: performance.now() - acknowledged }),
      async retry() {
        const replay = await request(op + '-retry', 'POST', path, options, status);
        expect(replay.value).toEqual(first.value);
      },
    };
  };
  try {
    const openingInput = message('Opening text');
    const parentInput = message('Reply parent');
    const replyInput = message('Nested reply');
    const editInput = message('Edited reply');
    const opening = await publish('thread', '/v1/threads', {
      ...openingInput,
      title: 'Revisited discussion',
      placeId: world.mainTarget.realmId,
      visibility: 'published',
    });
    const threadId: string = opening.value.thread.id;
    const threadPath = `/v1/threads/${threadId}`;
    const secondReader = { bearer: other.bearer };
    const thread = await request('thread-next-reader', 'GET', threadPath, secondReader);
    expect(thread.value?.thread.firstPost).toMatchObject({
      id: opening.value.thread.firstPost.id,
      body: openingInput.body,
    });
    opening.visible();
    await opening.retry();
    const postsPath = threadPath + '/posts';
    const parentPost = await publish('parent', postsPath, parentInput);
    const parent = parentPost.value.post;
    await parentPost.retry();
    const earlierIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const input = message(`Earlier reply ${i}`);
      const response = await publish('ordinary-reply', postsPath, input);
      const id = response.value.post.id;
      const current = await request('ordinary-reply-next-reader', 'GET', `/v1/posts/${id}`, secondReader);
      expect(current.value?.post).toMatchObject({ id, body: input.body });
      response.visible();
      earlierIds.push(id);
    }
    const reply = await publish('reply', postsPath, { ...replyInput, parentId: parent.id });
    const child = reply.value.post;
    const postPath = `/v1/posts/${child.id}`;
    const before = await request('reply-next-reader', 'GET', postPath, secondReader);
    expect(before.value?.post).toMatchObject({
      id: child.id,
      parentId: parent.id,
      revisionId: child.revisionId,
      body: replyInput.body,
    });
    reply.visible();
    await reply.retry();
    const revision = await publish('edit', postPath + '/revisions', editInput, child.revisionId);
    const edited = revision.value.post;
    expect(edited.revisionId).not.toBe(child.revisionId);
    const expected = {
      id: child.id,
      parentId: parent.id,
      revisionId: edited.revisionId,
      body: editInput.body,
    };
    const after = await request('edit-next-reader', 'GET', postPath, secondReader);
    expect(after.value?.post).toMatchObject(expected);
    revision.visible();
    await revision.retry();
    const asAuthor = await request('edit-author', 'GET', postPath, { bearer: author.bearer });
    expect(asAuthor.value?.post).toMatchObject(expected);

    // Locate the exact child, follow its off-page parent and return to the same nested reply.
    const locate = await request('locate', 'GET', `${postsPath}/${child.id}/location`, secondReader);
    expect(locate.value?.cursor).toBeString();
    const destination = threadPath + '/reading-page?cursor=' + encodeURIComponent(locate.value!.cursor);
    const page = await request('located-page', 'GET', destination, secondReader);
    expect(page.value?.replies.items).toMatchObject([{ ...expected, viewerReaction: null }]);
    expect(page.value?.currentness.reactions).toBe('unavailable');
    for (const target of [page.value?.thread, page.value?.thread.firstPost, page.value?.replies.items[0]]) {
      expect(target).toHaveProperty('viewerReaction', null);
      expect(target).not.toHaveProperty('reactions');
    }
    const related = await request('off-page-parent', 'GET', `/v1/posts/${parent.id}`, secondReader);
    expect(related.value?.post).toMatchObject({ id: parent.id, body: parentInput.body });
    expect((await request('return-page', 'GET', destination, secondReader)).value?.replies.items).toMatchObject([
      expected,
    ]);
    const first = await request('reading-guest', 'GET', threadPath + '/reading-page');
    expect(first.value?.replies.items).toHaveLength(20);
    expect(first.text).not.toContain('viewerReaction');
    const more = await request(
      'reading-next',
      'GET',
      threadPath + '/reading-page?cursor=' + encodeURIComponent(first.value!.replies.next),
    );
    expect(more.value?.replies.items).toHaveLength(2);
    expect(more.value?.replies.items[1]).toMatchObject(expected);

    if (process.env.REZICS_DISCUSSION_TIMING === '1') {
      for (const [op, path] of [
        ['point', postPath],
        ['reading-member', threadPath + '/reading-page'],
        ['reading-guest', threadPath + '/reading-page'],
        ['locate', postsPath + '/' + child.id + '/location'],
        ['direct', destination],
      ] as const) {
        const trace = observeSql(pool, true);
        try {
          const current = await request('trace-' + op, 'GET', path, op === 'reading-guest' ? {} : secondReader);
          const buyerReads = trace.records.filter(({ statement }) =>
            statement.includes("content_post->'benefit'"),
          ).length;
          if (op === 'reading-member' || op === 'reading-guest') {
            // Published, unrestricted replies require no Commerce grant in either round.
            expect(current.value?.replies.items).toHaveLength(20);
            expect(buyerReads).toBe(0);
          }
          const selected = trace.records.filter(({ statement }) => statement === chain.sql);
          const mounted = op === 'reading-member' || op === 'reading-guest' || op === 'direct';
          expect(selected.length).toBeGreaterThan(0);
          for (const query of selected)
            expect(query.preparedName).toBe(mounted ? 'content_reading_chain_v1' : undefined);
          const plans = new Map<string, string>();
          const preparations = trace.records.filter(
            ({ statement }) => statement === timeInverse.sql || statement === timeInverse['~standard'].query.text,
          );
          // Both the opening and the located page hydrate the signed reader.
          if (mounted && op !== 'reading-guest') expect(preparations.length).toBeGreaterThanOrEqual(2);
          else expect(preparations).toHaveLength(0);
          for (const { statement, preparedName } of trace.records) {
            if (!preparedName?.startsWith('content_reading_')) continue;
            expect(mounted).toBe(true);
            expect(plans.get(preparedName) ?? statement).toBe(statement);
            plans.set(preparedName, statement);
          }
          expect(plans.size).toBeLessThanOrEqual(5);
          if (op === 'reading-member' || op === 'reading-guest') {
            const metadata =
              op === 'reading-member' ? 'content_reading_discussion_heads_v1' : 'content_reading_post_batch_v1';
            expect(plans.has(metadata)).toBeTrue();
            expect(plans.has('content_reading_revision_batch_v1')).toBeTrue();
          }
          const openingReads = selected.filter(
            ({ parameters }) => parameters[chain.params.indexOf('kind')] === 'opening',
          ).length;
          const exactBodyReads = selected.filter(
            ({ parameters }) => parameters[chain.params.indexOf('include_body')] === true,
          ).length;
          console.info(
            'discussion-sql',
            JSON.stringify({ op, count: trace.records.length, buyerReads, openingReads, exactBodyReads }),
          );
        } finally {
          await trace.close();
        }
      }
      const repeated = [];
      for (let round = 0; round < 12; round++) {
        for (const [operation, path, options] of [
          ['member', threadPath + '/reading-page', secondReader],
          ['guest', threadPath + '/reading-page', {}],
          ['return', destination, secondReader],
        ] as const) {
          const startCpu = process.cpuUsage();
          const start = performance.now();
          const result = await world.call('GET', path, options);
          const ms = performance.now() - start;
          const cpu = process.cpuUsage(startCpu);
          repeated.push({
            operation,
            ms,
            cpuMs: (cpu.user + cpu.system) / 1000,
            status: result.response.status,
            bytes: Buffer.byteLength(result.text),
          });
          expect(result.response.status, result.text).toBe(200);
          if (operation === 'return') expect(result.value?.replies.items).toMatchObject([expected]);
          else {
            expect(result.value?.replies.items).toHaveLength(20);
            expect(result.value?.replies.items[0].id).toBe(parent.id);
          }
        }
      }
      console.info('reading-samples', JSON.stringify(repeated));
    }

    // Stall only the selected post's reaction query. A reader on another checkout must still finish.
    for (const [part, statement] of [
      ['counts', counts.sql],
      ['slot', slots.sql],
    ] as const) {
      const trace = observeSql(pool);
      const hold = trace.hold({ statement }, 'before');
      const stalled = request(part + '-stalled', 'GET', postPath, secondReader);
      try {
        await Promise.race([
          hold.entered,
          stalled.then(() => {
            throw new Error('Post did not read the expected reaction data');
          }),
        ]);
        const otherPost = await request(part + '-independent', 'GET', `/v1/posts/${parent.id}`, secondReader);
        expect(otherPost.value?.post).toMatchObject({ id: parent.id, body: parentInput.body });
        hold.release();
        expect((await stalled).value?.post).toMatchObject(expected);

        trace.armFault({ match: { statement }, boundary: 'before', error: new AccessUnavailableError('overloaded') });
        const failed = await request(part + '-unavailable', 'GET', postPath, secondReader, 503);
        expect(failed.value?.code).toBe('overloaded');
        expect(failed.value).not.toHaveProperty('post');
        // The full reading page advertises the missing dependency and retains the selected body.
        trace.armFault({ match: { statement }, boundary: 'before', error: new AccessUnavailableError('overloaded') });
        const partial = await request(part + '-reading', 'GET', destination, secondReader);
        expect(partial.value?.query.cursor).toBe(locate.value!.cursor);
        expect(partial.value?.replies.items).toMatchObject([expected]);
        expect(partial.value?.currentness).toMatchObject({ source: 'current', reactions: 'unavailable' });
        expect(partial.value?.reactionsAsOf).toBeNull();
        for (const target of [
          partial.value?.thread,
          partial.value?.thread.firstPost,
          partial.value?.replies.items[0],
        ]) {
          expect(target).not.toHaveProperty('reactions');
          if (part === 'counts') expect(target).toHaveProperty('viewerReaction', null);
          else expect(target).not.toHaveProperty('viewerReaction');
        }
        const retried = await request(part + '-recovered', 'GET', postPath, secondReader);
        expect(retried.value?.post).toMatchObject({ ...expected, viewerReaction: null, reactions: {} });
      } finally {
        hold.release();
        await stalled.catch(() => {});
        await trace.close();
      }
    }

    await request(
      'paused-kind',
      'PUT',
      postPath + '/reaction',
      { ...secondReader, key: crypto.randomUUID(), body: { kind: 'like' } },
      403,
    );
    effects = await world.startEffects();
    // Concentrate both votes on one post, then repeat the same operations on two posts.
    for (const hot of [true, false]) {
      const shape = hot ? 'same' : 'distinct';
      const voters = [
        { person: other, id: child.id as string },
        { person: author, id: hot ? (child.id as string) : world.mainTarget.postId },
      ];
      let previous: 'upvote' | 'downvote' | null = null;
      for (const kind of ['upvote', 'downvote', null] as const) {
        const step = shape + '-' + (kind ?? 'clear');
        await effects.pause();
        const changes: Awaited<ReturnType<ReactionEventCapture['read']>>[] = [];
        const acknowledged = new Map<string, number>();
        for (const { person, id } of voters) {
          const capture = await effects.captureBeforeWrite(person.accountId);
          const key = crypto.randomUUID();
          const method = kind ? 'PUT' : 'DELETE';
          const path = `/v1/posts/${id}`;
          const vote = (operation: string) =>
            request(
              operation,
              method,
              path + '/reaction',
              { bearer: person.bearer, key, ...(kind ? { body: { kind } } : {}) },
              kind ? 200 : 204,
            );
          const response = await vote(step);
          const observed = performance.now();
          if (!acknowledged.has(id)) acknowledged.set(id, observed);
          if (kind) expect(response.value).toEqual({ kind });
          const mine = await request(step + '-mine', 'GET', path, { bearer: person.bearer });
          expect(mine.value?.post.viewerReaction).toBe(kind);
          expect(mine.value?.post.reactions).toEqual(previous ? { [previous]: hot ? 2 : 1 } : {});
          visibility.push({ operation: step + '-mine', ms: performance.now() - observed });
          const written = await capture.read();
          expect(written.event.data).toMatchObject({ actorId: person.accountId, targetId: id, kind });
          changes.push(written);
          const committed = await snapshotReactionOperation(pool, person.accountId, id, key);
          expect(committed.receipt).toHaveLength(1);
          // Treat the acknowledgement as lost. Exact retry must change no slot, event, or receipt.
          const retried = await vote(step + '-retry');
          expect(retried.value).toEqual(response.value);
          expect(await snapshotReactionOperation(pool, person.accountId, id, key)).toEqual(committed);
        }
        // Deferred counts cannot take the post body away. Private slots never appear for guests.
        const pending = await request(step + '-guest-pending', 'GET', postPath);
        expect(pending.value?.post).toMatchObject(expected);
        expect(pending.value?.post).not.toHaveProperty('viewerReaction');
        const resume = performance.now();
        await effects.resume();
        for (const { envelope, eventSeq } of changes) await effects.waitForEffect(envelope, eventSeq);
        if (process.env.REZICS_DISCUSSION_TIMING === '1')
          console.info('vote-drain', JSON.stringify({ step, count: changes.length, ms: performance.now() - resume }));
        for (const id of new Set(voters.map(({ id }) => id))) {
          const fresh = await request(step + '-public', 'GET', `/v1/posts/${id}`);
          expect(fresh.value?.post.reactions).toEqual(kind ? { [kind]: hot ? 2 : 1 } : {});
          expect(fresh.value?.post).not.toHaveProperty('viewerReaction');
          visibility.push({ operation: step + '-public', ms: performance.now() - acknowledged.get(id)! });
        }
        previous = kind;
      }
    }

    // Compare 32 committed changes from two voters against one or four
    // targets. Hold the consumer only. Reads and writes stay fully native.
    const relay = effects;
    for (const [shape, targets] of [
      ['hot', [child.id as string]],
      ['spread', earlierIds.slice(0, 4)],
    ] as const) {
      const stage = 'backlog-' + shape;
      const queued: Awaited<ReturnType<ReactionEventCapture['read']>>[] = [];
      const firstKey = crypto.randomUUID();
      await relay.pause();
      const started = performance.now();
      let oldest = 0;
      let latest = 0;
      for (let step = 0; step < 16; step++) {
        const id = targets[Math.floor(step / 4) % targets.length]!;
        const kind = step % 2 ? 'downvote' : 'upvote';
        for (const person of [other, author]) {
          const capture = await relay.captureBeforeWrite(person.accountId);
          const accepted = await request(stage + '-ack', 'PUT', `/v1/posts/${id}/reaction`, {
            bearer: person.bearer,
            key: queued.length === 0 ? firstKey : crypto.randomUUID(),
            body: { kind },
          });
          latest = performance.now();
          if (!queued.length) oldest = latest;
          expect(accepted.value).toEqual({ kind });
          const submitted = await capture.read();
          expect(submitted.event.data).toMatchObject({ actorId: person.accountId, targetId: id, kind });
          queued.push(submitted);
        }
      }
      expect(queued).toHaveLength(32);
      const firstId = targets[0]!;
      // A delayed retry of the first accepted write must not undo the latest change.
      const prior = await snapshotReactionOperation(pool, other.accountId, firstId, firstKey);
      expect(prior.receipt).toHaveLength(1);
      const replay = await request(stage + '-delayed-retry', 'PUT', `/v1/posts/${firstId}/reaction`, {
        ...secondReader,
        key: firstKey,
        body: { kind: 'upvote' },
      });
      expect(replay.value).toEqual({ kind: 'upvote' });
      expect(await snapshotReactionOperation(pool, other.accountId, firstId, firstKey)).toEqual(prior);
      for (const id of targets) {
        const pending = await request(stage + '-pending', 'GET', `/v1/posts/${id}`, secondReader);
        expect(pending.value?.post).toMatchObject({ id, viewerReaction: 'downvote' });
        expect(pending.value?.post.reactions).toEqual({});
      }
      const resumed = performance.now();
      await relay.resume();
      for (let index = 0; index < queued.length; index += 4)
        await Promise.all(
          queued.slice(index, index + 4).map(({ envelope, eventSeq }) => relay.waitForEffect(envelope, eventSeq)),
        );
      const drained = performance.now();
      const confirm = async (id: string, operation: string) => {
        const fresh = await request(stage + operation, 'GET', `/v1/posts/${id}`);
        expect(fresh.value?.post.reactions).toEqual({ downvote: 2 });
        expect(fresh.value?.post).not.toHaveProperty('viewerReaction');
      };
      for (const id of targets) await confirm(id, '-public');
      const visible = performance.now();
      await relay.replay(queued[0]!.event);
      await confirm(firstId, '-after-stale-replay');
      if (process.env.REZICS_DISCUSSION_TIMING === '1')
        console.info(
          'vote-backlog',
          JSON.stringify({
            shape,
            targets: targets.length,
            changes: queued.length,
            submitMs: latest - started,
            heldMs: resumed - oldest,
            drainMs: drained - resumed,
            confirmMs: visible - drained,
            latestToPublicMs: visible - latest,
          }),
        );
    }

    // A clear accepted while the consumer is paused must survive a process
    // restart. The second voter retains an independent downvote on this reply.
    await effects.pause();
    const capture = await effects.captureBeforeWrite(other.accountId);
    await request(
      'restart-clear',
      'DELETE',
      postPath + '/reaction',
      {
        ...secondReader,
        key: crypto.randomUUID(),
      },
      204,
    );
    const queued = await capture.read();
    expect(queued.event.data).toMatchObject({ actorId: other.accountId, targetId: child.id, kind: null });
    const beforeRestart = await request('restart-pending', 'GET', postPath, secondReader);
    expect(beforeRestart.value?.post).toMatchObject({ viewerReaction: null, reactions: { downvote: 2 } });
    const stopped = performance.now();
    await effects.stop();
    effects = undefined;
    effects = await world.startEffects();
    const resume = performance.now();
    await effects.resume();
    await effects.waitForEffect(queued.envelope, queued.eventSeq);
    const drained = performance.now();
    const restarted = await request('restart-guest', 'GET', postPath);
    expect(restarted.value?.post.reactions).toEqual({ downvote: 1 });
    expect(restarted.value?.post).not.toHaveProperty('viewerReaction');
    const switched = await request('restart-other-voter', 'GET', postPath, { bearer: author.bearer });
    expect(switched.value?.post).toMatchObject({ viewerReaction: 'downvote', reactions: { downvote: 1 } });
    if (process.env.REZICS_DISCUSSION_TIMING === '1')
      console.info(
        'vote-restart',
        JSON.stringify({ changes: 1, restartMs: resume - stopped, drainMs: drained - resume }),
      );

    // The write projects the candidate before returning 201. Charge the first
    // real board read immediately and require the exact acknowledged opening.
    const { realmId } = world.mainTarget;
    const contribution = message('New post visible from the Realm');
    const published = await publish('board-thread', '/v1/threads', {
      ...contribution,
      title: 'New board discussion',
      placeId: realmId,
      visibility: 'published',
    });
    const { id, firstPost } = published.value.thread;
    const board = `/v1/publication-places/${realmId}/threads?kind=discussion&sort=newest&limit=20`;
    const refresh = async (operation: string, options?: CallOptions) => {
      const result = await request(operation, 'GET', board, options);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      expect(result.value?.placeId).toBe(realmId);
      const matches = result.value?.threads.filter((entry: { id: string }) => entry.id === id);
      expect(matches).toMatchObject([
        { id, firstPost: { id: firstPost.id, revisionId: firstPost.revisionId, body: contribution.body } },
      ]);
      return matches[0];
    };
    await refresh('board-next-reader', secondReader);
    published.visible();
    await published.retry();
    const publicThread = await refresh('board-guest');
    expect(publicThread).not.toHaveProperty('viewerReaction');
    expect(publicThread.firstPost).not.toHaveProperty('viewerReaction');
  } finally {
    if (process.env.REZICS_DISCUSSION_TIMING === '1') {
      console.info('discussion-samples', JSON.stringify(timings));
      console.info('visibility-samples', JSON.stringify(visibility));
    }
    try {
      await effects?.stop();
    } finally {
      await world.system.close();
    }
  }
}, 240_000);
