import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { decodeJwt } from 'jose';
import commandFence from '../../src/command/fence.sql';
import { HOSTED_PAGE_LIMIT } from '../../src/content/hosted-chapters-limits.ts';
import type { HostedChapterTarget, HostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import { HOSTED_PUBLICATION_STAGING_STEP_LIMIT } from '../../src/content/hosted-publication-staging-model.ts';
import commitVersion from '../../src/content/hosted-version-commit.sql';
import { readHostedDraftPointSnapshot } from '../../src/content/hosted-version-draft-write.ts';
import readNode from '../../src/content/hosted-version-read-node.sql';
import readOccurrence from '../../src/content/hosted-version-read-occurrence.sql';
import { HOSTED_VERSION_RELEASE_CANDIDATE_PAGE_MAX } from '../../src/content/hosted-version-release-candidate-model.ts';
import readChain from '../../src/content/read-chain.sql';
import readRevisionBatch from '../../src/content/read-revision-batch.sql';
import { captureWithFoldedCost, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { seedHostedSerialDraft } from './support/hosted-serial-draft.ts';
import {
  closeNativeContentPhases,
  type NativeContentCloseObserver,
  type NativeContentClosePhase,
} from './support/native-system-cleanup.ts';
import type { PublicationPost } from './support/post-publication-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
let growth: GrowthDatabase;
beforeAll(async () => {
  f = await hostedChaptersFixture();
  growth = await openGrowthDatabase(f.native.pool.options.connectionString);
}, 180_000);
afterAll(async () => {
  const observe: NativeContentCloseObserver = (phase, state) =>
    console.info(`Hosted serial teardown: ${state} ${phase}`);
  const phases: NativeContentClosePhase[] = [];
  if (growth) phases.push(['growth database close', () => growth.close()]);
  if (f) phases.push(['Hosted fixture close', () => f.close(observe)]);
  await closeNativeContentPhases(phases, observe);
}, 180_000);

test('a growing serial keeps exact public releases and advances preparation in bounded pages', async () => {
  const { native } = f;
  const kernel = native.system.createKernelForPool(growth.pool);
  let author = native.author;
  // Keep the same ordinary author and epoch across long preparations and exact receipt replay.
  async function keepAuthorCurrent() {
    const { exp } = decodeJwt(author.bearer);
    if (exp === undefined) throw new Error('Ordinary Auth bearer lacks expiry');
    if (exp * 1_000 - Date.now() > TEST_REQUEST_DEADLINE_MS) return;
    const { accountId, clientId, authnEpoch, scopes } = author.actor;
    author = await native.system.auth.issue({ accountId, clientId, scopes });
    expect(author.actor).toMatchObject({ accountId, clientId, authnEpoch });
  }
  async function call(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    options: { anonymous?: boolean; kernel?: typeof kernel; head?: string } = {},
  ) {
    const requestBody = body === undefined ? undefined : JSON.stringify(body);
    const response = await (options.kernel ?? native.system.kernel).handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(options.anonymous ? {} : { authorization: `Bearer ${author.bearer}` }),
          ...(method === 'POST' ? { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.head === undefined ? {} : { 'if-match': JSON.stringify(options.head) }),
        },
        ...(requestBody === undefined ? {} : { body: requestBody }),
      }),
    );
    const responseBody = await response.text();
    return {
      status: response.status,
      value: JSON.parse(responseBody) as Record<string, any>,
      httpRequestBodyBytes: Buffer.byteLength(requestBody ?? ''),
      httpResponseBodyBytes: Buffer.byteLength(responseBody),
    };
  }
  async function authorCommand(path: string, body: unknown, status = 201) {
    await keepAuthorCurrent();
    const result = await call('POST', path, body);
    expect(result.status, `${path}: ${JSON.stringify(result.value)}`).toBe(status);
    return result.value;
  }
  async function createSource(body: ReturnType<typeof fromPlainText>) {
    const { thread } = await authorCommand('/v1/threads', {
      title: 'Hosted serial source',
      body,
      licence: 'MIT',
      subjectIds: [],
      placeId: native.realm.realmId,
      visibility: 'published',
    });
    return thread as { id: string; firstPost: PublicationPost };
  }
  async function revise(post: PublicationPost, body: ReturnType<typeof fromPlainText>) {
    await keepAuthorCurrent();
    const result = await call('POST', `/v1/posts/${post.id}/revisions`, { body }, { head: post.revisionId });
    expect(result.status, `Revise exact Hosted source: ${JSON.stringify(result.value)}`).toBe(200);
    return result.value.post as PublicationPost & { sha256: string };
  }

  const measuredScales = {
    'draft outline placements': [] as number[],
    'first preparation page': [] as number[],
    'later preparation page': [] as number[],
    'point publication': [] as number[],
    'point replacement': [] as number[],
    'public TOC': [] as number[],
    'exact public body': [] as number[],
  };
  async function measureHttp(
    operation: keyof typeof measuredScales,
    scale: number,
    request: () => ReturnType<typeof call>,
  ) {
    const { value, capture } = await captureWithFoldedCost(growth, request);
    expect({ status: value.status, error: value.status === 200 ? null : value.value }).toEqual({
      status: 200,
      error: null,
    });
    const { rows, blocks, statements, plans, requestBytes, responseBytes, limitations } = capture.cost;
    expect(plans).toBeGreaterThan(0);
    measuredScales[operation].push(scale);
    const hostedRelations = Object.fromEntries(
      Object.entries(capture.cost.relations).filter(
        ([name, relation]) => relation.identity?.name.startsWith('hosted_') || name.startsWith('content.hosted_'),
      ),
    );
    expect(Object.keys(hostedRelations).length).toBeGreaterThan(0);
    console.info(
      'Hosted native physical growth',
      JSON.stringify({
        operation,
        scale,
        rows,
        blocks,
        statements,
        databaseRequestBytes: requestBytes,
        databaseResponseBytes: responseBytes,
        httpRequestBodyBytes: value.httpRequestBodyBytes,
        httpResponseBodyBytes: value.httpResponseBodyBytes,
        limitations,
        hostedRelations,
      }),
    );
    return { response: value, statements: capture.statements };
  }
  const path = `/v1/hostedCatalogues/${f.catalogueId}`;
  const originalBody = fromPlainText('Opening');
  const source = await createSource(originalBody);
  let sourceHead = source.firstPost;
  const target = f.target(source);
  // Keep source diversity fixed across the size series, with more than one authority page.
  const sourceTargets = [target];
  for (let index = 1; index < 21; index++) {
    const chapter = await createSource(fromPlainText(`Retained source ${index}`));
    sourceTargets.push(f.target(chapter));
  }
  const root = f.newOccurrenceId();
  const part = f.newOccurrenceId();
  const nested = f.newOccurrenceId();
  const placements: HostedPlacement[] = [
    { occurrenceId: root, parentId: null, position: 0, title: 'Part', kind: 'part' },
    { occurrenceId: part, parentId: root, position: 0, title: 'Nested part', kind: 'part' },
    { occurrenceId: nested, parentId: part, position: 0, title: 'Nested chapter', kind: 'chapter', target },
    ...Array.from({ length: 508 }, (_, index): HostedPlacement => ({
      occurrenceId: f.newOccurrenceId(),
      parentId: null,
      position: index + 1,
      title: `Chapter ${index + 2}`,
      kind: 'chapter',
      target: sourceTargets[index % sourceTargets.length]!,
    })),
  ];
  let head: string = (
    await authorCommand('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements,
    })
  ).revisionId;
  let draftChapters = placements.length - 2;
  let lastChapter = placements.at(-1)!.occurrenceId;
  let current: string | null = null;
  const draftDescendants: string[] = [];
  let publishedDescendants: readonly string[] = [];

  const read = (suffix: string, through?: typeof kernel) =>
    call('GET', `${path}${suffix}`, undefined, { anonymous: true, ...(through ? { kernel: through } : {}) });
  const childrenPath = (parentId?: string) =>
    `/children?kind=publication&limit=${HOSTED_PAGE_LIMIT}${parentId ? `&parentId=${parentId}` : ''}`;
  const exact = (revision: string, through?: typeof kernel) =>
    read(`/occurrences/${nested}/body?kind=publication&revisionId=${revision}`, through);
  async function expectCurrent(revisionId: string | null, measureAtSize?: number) {
    const result =
      measureAtSize === undefined
        ? await read(childrenPath())
        : (await measureHttp('public TOC', measureAtSize, () => read(childrenPath(), kernel))).response;
    if (revisionId === null) {
      expect(result.status, JSON.stringify(result.value)).toBe(404);
    } else {
      expect(result.status).toBe(200);
      expect(result.value.revisionId).toBe(revisionId);
      expect(result.value.items.length).toBe(HOSTED_PAGE_LIMIT);
      expect(result.value.items[0].occurrenceId).toBe(root);
      for (const [parent, children] of [
        [root, [part]],
        [part, [nested, ...publishedDescendants.slice(0, HOSTED_PAGE_LIMIT - 1)]],
      ] as const) {
        const branch = await read(childrenPath(parent));
        expect(branch.status, JSON.stringify(branch.value)).toBe(200);
        expect(branch.value.revisionId).toBe(revisionId);
        expect(branch.value.items.map((row: { occurrenceId: string }) => row.occurrenceId)).toEqual(children);
      }
    }
  }

  async function grow(size: number) {
    while (draftChapters < size) {
      lastChapter = f.newOccurrenceId();
      head = (
        await authorCommand(
          `${path}:appendRootChapter`,
          { expectedRevisionId: head, occurrenceId: lastChapter, title: `Chapter ${draftChapters + 1}`, target },
          200,
        )
      ).revisionId;
      placements.push({
        occurrenceId: lastChapter,
        parentId: null,
        position: draftChapters - draftDescendants.length,
        title: `Chapter ${draftChapters + 1}`,
        kind: 'chapter',
        target,
      });
      draftChapters++;
    }
  }

  // Provision an existing large draft with the ordinary ordered generation writer.
  // The bounded HTTP preparation, visibility changes and point writes remain under test.
  async function provisionExistingDraft(size: number, growDescendants = false) {
    while (draftChapters < size) {
      const occurrenceId = f.newOccurrenceId();
      if (!growDescendants) lastChapter = occurrenceId;
      placements.push({
        occurrenceId,
        parentId: growDescendants ? part : null,
        position: growDescendants ? draftDescendants.length + 1 : draftChapters - draftDescendants.length,
        title: `Chapter ${draftChapters + 1}`,
        kind: 'chapter',
        target: sourceTargets[draftChapters % sourceTargets.length]!,
      });
      if (growDescendants) draftDescendants.push(occurrenceId);
      draftChapters++;
    }
    head = await seedHostedSerialDraft(native.pool, f.catalogueId, head, placements);
  }

  async function releaseWhole(size: number) {
    const exactKey = (chapter: HostedChapterTarget) => {
      if (!('threadId' in chapter)) throw new Error('Expected a retained publication post');
      const { threadId, postId, revisionId, sha256 } = chapter;
      return `${threadId}/${postId}/${revisionId}/${sha256}`;
    };
    const pinnedTargets = placements.flatMap((placement) =>
      placement.kind === 'chapter' ? [exactKey(placement.target)] : [],
    );
    expect(new Set(pinnedTargets)).toEqual(new Set(sourceTargets.map(exactKey)));
    const stageId = f.newOccurrenceId();
    const stagePath = `${path}/publicationPreparations/${stageId}`;
    let progress = await authorCommand(
      `${path}:prepareRelease`,
      { stageId, expectedRevisionId: head, expectedPublicationId: current, mode: 'whole' },
      202,
    );
    let steps = 0;
    const placementCount = placements.length;
    const maxSteps = Math.ceil(placementCount / HOSTED_PUBLICATION_STAGING_STEP_LIMIT) * 2 + 10;
    const laterStep = Math.floor(placementCount / (2 * HOSTED_PUBLICATION_STAGING_STEP_LIMIT));
    const firstStep = { stepId: f.newOccurrenceId() };
    while (!progress.candidate?.coverageComplete) {
      expect(++steps).toBeLessThanOrEqual(maxSteps);
      const input = steps === 1 ? firstStep : { stepId: f.newOccurrenceId() };
      const advance = `${stagePath}:advance`;
      await keepAuthorCurrent();
      const next =
        steps === 1 || steps === laterStep
          ? (
              await measureHttp(steps === 1 ? 'first preparation page' : 'later preparation page', size, () =>
                call('POST', advance, input, { kernel }),
              )
            ).response.value
          : await authorCommand(advance, input, 200);
      expect(Number(next.stage.candidateCount) - Number(progress.stage.candidateCount)).toBeLessThanOrEqual(
        HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
      );
      expect(
        Number(next.candidate?.placementCount ?? 0) - Number(progress.candidate?.placementCount ?? 0),
      ).toBeLessThanOrEqual(HOSTED_VERSION_RELEASE_CANDIDATE_PAGE_MAX);
      if (steps === 1) {
        await expectCurrent(current);
        const receipt = await authorCommand(`${stagePath}:advance`, firstStep, 200);
        expect(receipt).toEqual(next);
      }
      progress = next;
    }

    const sealed = await authorCommand(`${stagePath}:seal`, {}, 200);
    expect(sealed.candidate).toMatchObject({
      chapterCount: String(size),
      placementCount: String(placementCount),
      coverageComplete: true,
      sealed: true,
    });
    let activation = await authorCommand(`${stagePath}:startActivation`, {}, 200);
    const authorityTargetCount = String(sourceTargets.length + 1);
    expect(activation.totalTargetCount).toBe(authorityTargetCount);
    let authorityPages = 0;
    while (activation.state !== 'ready') {
      expect(authorityPages++).toBeLessThan(4);
      activation = await authorCommand(`${stagePath}:advanceActivation`, {}, 200);
    }
    expect(activation.checkedTargetCount).toBe(authorityTargetCount);
    expect(authorityPages).toBeGreaterThan(1);
    await expectCurrent(current);
    const result = await authorCommand(`${stagePath}:activate`, {}, 200);
    expect(result.state).toBe('activated');
    expect(result.publicationId).toEqual(expect.any(String));
    current = result.publicationId;
    publishedDescendants = [...draftDescendants];
    await expectCurrent(current, size);
    console.info('Hosted serial preparation growth', {
      chapters: size,
      placements: placementCount,
      unrelatedDescendants: publishedDescendants.length,
      steps,
      authorityTargetCount,
      authorityPages,
    });
    return result.publicationId as string;
  }

  const bytes = (body: ReturnType<typeof fromPlainText>) =>
    Buffer.from(serializeDocument(body), 'utf8').toString('base64');

  function boundJsonRows<Row>(value: unknown): Row[] {
    const rows: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(rows)) throw new Error('Expected a JSON array at the native SQL boundary');
    return rows as Row[];
  }

  async function measureOutline(placementCount: number) {
    await grow(placementCount - 2);
    const snapshot = await readHostedDraftPointSnapshot(native.pool, f.catalogueId, head);
    expect(snapshot?.placementCount).toBe(BigInt(placementCount));
    expect(snapshot?.chapterCount).toBe(BigInt(draftChapters));
    await keepAuthorCurrent();
    const { response } = await measureHttp('draft outline placements', placementCount, () =>
      call('GET', `${path}/outline?kind=structure&revisionId=${head}&limit=${HOSTED_PAGE_LIMIT}`, undefined, {
        kernel,
      }),
    );
    expect(response.value.revisionId).toBe(head);
    expect(response.value.items.map((item: { occurrenceId: string }) => item.occurrenceId)).toEqual(
      placements.slice(0, HOSTED_PAGE_LIMIT).map(({ occurrenceId }) => occurrenceId),
    );
  }

  async function measurePoint(
    operation: 'point publication' | 'point replacement',
    scale: number,
    occurrenceId: string,
    request: () => ReturnType<typeof call>,
  ) {
    const observer = observeSql(growth.pool);
    try {
      const { response, statements } = await measureHttp(operation, scale, request);
      const records = observer.records;
      expect(
        statements.some((statement) =>
          /(?:INSERT INTO|UPDATE) content\.hosted_(?:placement|append)\b/i.test(statement),
        ),
      ).toBe(false);
      const commits = records.filter((record) => record.statement === commitVersion.sql);
      expect(commits).toHaveLength(1);
      // The native commit binds node, occurrence and sibling-root deltas at $6 through $8.
      const indexNodes = boundJsonRows<{ index_kind: string }>(commits[0]!.parameters[5]);
      const occurrences = boundJsonRows<{ occurrence_id: string }>(commits[0]!.parameters[6]);
      const siblingRoots = boundJsonRows<{ parent_id: string | null }>(commits[0]!.parameters[7]);
      expect(occurrences.map(({ occurrence_id }) => occurrence_id)).toEqual([occurrenceId]);
      if (operation === 'point replacement') {
        expect(indexNodes).toHaveLength(0);
        expect(siblingRoots).toEqual([]);
      } else {
        expect(siblingRoots.map(({ parent_id }) => parent_id)).toEqual([null]);
        expect([...new Set(indexNodes.map(({ index_kind }) => index_kind))].sort()).toEqual([
          'chapter',
          'preorder',
          'sibling',
        ]);
      }
      const occurrenceProbes = records.filter((record) => record.statement === readOccurrence.sql);
      expect([...new Set(occurrenceProbes.map((record) => record.parameters[3]))]).toEqual([occurrenceId]);
      const metadataProbes = records.filter((record) => record.statement === readChain.sql);
      expect(metadataProbes.length).toBeGreaterThan(0);
      for (const record of records) {
        const query =
          record.statement === readChain.sql
            ? readChain
            : record.statement === readRevisionBatch.sql
              ? readRevisionBatch
              : null;
        if (query) expect(record.parameters[query.params.indexOf('include_body')]).toBe(false);
      }
      const revisionId = response.value.revisionId;
      const pointerWrites = records.filter((record) =>
        record.statement.startsWith('UPDATE content.hosted_catalogue SET publication_id='),
      );
      expect(pointerWrites.map(({ parameters }) => parameters.slice(1))).toEqual([
        [f.catalogueId, head, revisionId, current],
      ]);
      const events = records
        .filter((record) => record.statement === commandFence['~standard'].query.text)
        .flatMap((record) =>
          boundJsonRows<{ type: string; subject: string; data: unknown }>(
            record.parameters[commandFence.params.indexOf('events')],
          ),
        )
        .filter((event) => event.type === 'com.rezics.content.hosted-catalogue.publish.v1');
      expect(events.map(({ subject, data }) => ({ subject, data }))).toEqual([
        { subject: f.catalogueId, data: { catalogueId: f.catalogueId, revisionId } },
      ]);
      console.info('Hosted native point footprint', {
        operation,
        draftChapters,
        draftPlacements: placements.length,
        publicChapters: Number(commits[0]!.parameters[11]),
        publicPlacements: Number(commits[0]!.parameters[10]),
        publicUnrelatedDescendants: publishedDescendants.length,
        occurrenceProbes: occurrenceProbes.length,
        orderNodeProbes: records.filter((record) => record.statement === readNode.sql).length,
        metadataProbes: metadataProbes.length,
        orderNodesWritten: indexNodes.length,
        occurrenceVersions: occurrences.length,
        siblingRootVersions: siblingRoots.length,
        snapshots: commits.length,
        pointerWrites: pointerWrites.length,
        publicationEvents: events.length,
      });
      return response.value;
    } finally {
      await observer.close();
    }
  }

  async function publishLast(size: number) {
    const previous = current;
    await grow(size);
    await expectCurrent(previous);
    expect((await read(`/occurrences/${lastChapter}/metadata?kind=publication&revisionId=${previous}`)).status).toBe(
      404,
    );
    await keepAuthorCurrent();
    const published = await measurePoint('point publication', size, lastChapter, () =>
      call(
        'POST',
        `${path}:publishChapter`,
        {
          expectedRevisionId: head,
          expectedPublicationId: previous,
          occurrenceId: lastChapter,
          target,
          parentId: null,
          beforeOccurrenceId: null,
          selectedAncestors: [],
        },
        { kernel },
      ),
    );
    current = published.revisionId;
    await expectCurrent(current);
    const chapter = await read(`/occurrences/${lastChapter}/metadata?kind=publication&revisionId=${current}`);
    expect(chapter.status).toBe(200);
    expect(chapter.value.occurrence.target).toEqual(target);
  }

  async function selectDraftTarget(occurrenceId: string, selectedTarget: typeof target) {
    const index = placements.findIndex((placement) => placement.occurrenceId === occurrenceId);
    const placement = placements[index];
    if (placement?.kind !== 'chapter') throw new Error('The draft target fixture needs a selected chapter');
    head = (
      await authorCommand(
        `${path}:updateDraftPoint`,
        { expectedRevisionId: head, occurrenceId, title: placement.title, target: selectedTarget },
        200,
      )
    ).revisionId;
    placements[index] = { ...placement, target: selectedTarget };
  }

  async function prepareReplacement(occurrenceId: string, selectedBody: ReturnType<typeof fromPlainText>) {
    const revised = await revise(sourceHead, selectedBody);
    sourceHead = revised;
    expect(revised.sha256).toMatch(/^[0-9a-f]{64}$/);
    const selectedTarget = { ...target, revisionId: revised.revisionId, sha256: revised.sha256 };
    await selectDraftTarget(occurrenceId, selectedTarget);
    return selectedTarget;
  }

  async function publishReplacement(size: number, occurrenceId: string, selectedTarget: typeof target) {
    await keepAuthorCurrent();
    const replacement = await measurePoint('point replacement', size, occurrenceId, () =>
      call(
        'POST',
        `${path}:replacePublishedChapter`,
        { expectedRevisionId: head, expectedPublicationId: current, occurrenceId, target: selectedTarget },
        { kernel },
      ),
    );
    current = replacement.revisionId;
    return replacement.revisionId as string;
  }

  async function replaceRootControl(size: number) {
    const occurrenceId = placements[3]!.occurrenceId;
    const selectedBody = fromPlainText(`Exact root chapter revision ${String(size).padStart(5, '0')}`);
    const selectedTarget = await prepareReplacement(occurrenceId, selectedBody);
    const release = await publishReplacement(size, occurrenceId, selectedTarget);
    const opened = await read(`/occurrences/${occurrenceId}/body?kind=publication&revisionId=${release}`);
    expect(opened.status).toBe(200);
    expect(opened.value.occurrence.target).toEqual(selectedTarget);
    expect(opened.value.document.canonicalBytes).toBe(bytes(selectedBody));
    // Keep the next whole-release sample on the fixed set of original exact targets.
    await selectDraftTarget(occurrenceId, target);
  }

  for (const placementCount of [511, 512, 513]) await measureOutline(placementCount);
  await expectCurrent(null);
  const originalPublicationId = await releaseWhole(511);
  const { response: original } = await measureHttp('exact public body', 511, () =>
    exact(originalPublicationId, kernel),
  );
  expect(original.value.occurrence.target).toEqual(target);
  expect(original.value.document.canonicalBytes).toBe(bytes(originalBody));

  for (const size of [512, 513]) await publishLast(size);
  const rootWidth = placements.filter(({ parentId }) => parentId === null).length;
  await replaceRootControl(513);
  for (const size of [1_000, 10_000]) {
    // The 1,000-chapter control grows only descendants of the other root branch.
    await provisionExistingDraft(size, size === 1_000);
    const wholePublicationId = await releaseWhole(size);
    const { response: selected } = await measureHttp('exact public body', size, () =>
      exact(wholePublicationId, kernel),
    );
    expect(selected.value.occurrence.target).toEqual(target);
    expect(selected.value.document.canonicalBytes).toBe(original.value.document.canonicalBytes);
    if (size === 1_000) {
      expect(placements.filter(({ parentId }) => parentId === null)).toHaveLength(rootWidth);
      expect(publishedDescendants).toHaveLength(size - 513);
      const lastDescendant = publishedDescendants.at(-1)!;
      const descendant = await read(
        `/occurrences/${lastDescendant}/metadata?kind=publication&revisionId=${wholePublicationId}`,
      );
      expect(descendant.status).toBe(200);
      expect(descendant.value.occurrence).toMatchObject({ occurrenceId: lastDescendant, parentId: part });
      await replaceRootControl(size);
    }
    await publishLast(size + 1);
    const retained = await exact(originalPublicationId);
    expect(retained.status).toBe(200);
    expect(retained.value.document.canonicalBytes).toBe(original.value.document.canonicalBytes);
  }
  await grow(10_002);
  const selectedBody = fromPlainText('Explicitly selected replacement');
  const selectedTarget = await prepareReplacement(nested, selectedBody);
  await revise(sourceHead, fromPlainText('Unselected newer source body'));
  const replacement = await publishReplacement(10_002, nested, selectedTarget);
  const selected = await exact(replacement);
  expect(selected.status).toBe(200);
  expect(selected.value.occurrence.target).toEqual(selectedTarget);
  expect(selected.value.document.canonicalBytes).toBe(bytes(selectedBody));
  expect((await exact(originalPublicationId)).value.document.canonicalBytes).toBe(
    original.value.document.canonicalBytes,
  );

  expect((await read(`/occurrences/${lastChapter}/metadata?kind=publication&revisionId=${current}`)).status).toBe(404);
  await keepAuthorCurrent();
  expect(
    (await call('GET', `${path}/occurrences/${lastChapter}/metadata?kind=structure&revisionId=${head}`)).status,
  ).toBe(200);

  expect(measuredScales['draft outline placements']).toEqual([511, 512, 513]);
  expect(measuredScales['point replacement']).toEqual([513, 1_000, 10_002]);
  expect(measuredScales['first preparation page']).toEqual([511, 1_000, 10_000]);
  expect(measuredScales['later preparation page']).toEqual([511, 1_000, 10_000]);
  expect(measuredScales['point publication']).toEqual([512, 513, 1_001, 10_001]);
  expect(measuredScales['public TOC']).toEqual([511, 1_000, 10_000]);
  expect(measuredScales['exact public body']).toEqual([511, 1_000, 10_000]);
}, 480_000);
