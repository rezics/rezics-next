import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderedDocument } from './support/rendered-document';
import {
  buildCollectionSaveReviewPlan,
  initialCollectionSaveOutcomes,
  rebaseRemainingCollectionDraft,
  remainingCollectionMemberOperations,
  runCollectionSaveSteps,
} from '../src/library/collections/editor/collection-member-edit-plan';
import {
  CollectionSaveReview,
  type CollectionSaveCurrentBasis,
} from '../src/library/collections/editor/collection-save-review/review';
import { CollectionMemberList, CollectionMetadataEditor } from '../src/library/collections/editor/collection-editor';
import { loadEditableCollectionPage } from '../src/library/collections/reader/collection-load';
import type { SessionEnv } from '../src/session/client';
import { m } from '../src/paraglide/messages.js';
import recording from '../src/kernel/recorded/library-collection.json';
import memberRecording from '../src/kernel/recorded/library-collection-members.json';
import { subjectOf } from '../src/library/subject-summary';
import type { CollectionMember } from '../src/library/reads';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { batchRemoveCollectionMembersRecord, transferCollectionMembersRecord, collectionSelection } =
  await import('../src/library/collections/collection-commands');

const collectionId = recording.collection.id;
const memberIds = memberRecording.members.slice(0, 2).map((member) => member.id);
const idempotencyKey = '0192f3a0-6c1e-7b2a-9d4e-0000000000aa';
const destinationCollectionId = '0192f3a0-6c1e-7b2a-9d4e-0000000000bb';
const write = () =>
  new Request('https://site.test/_serverFn/collection', {
    method: 'POST',
    headers: { authorization: 'Bearer owner' },
  });

test('an in-place Collection editor save declares POST instead of a GET departure', () => {
  const editor = renderToStaticMarkup(
    createElement(CollectionMetadataEditor, {
      title: 'Saved title',
      description: '',
      disabled: false,
      onTitleChange: () => undefined,
      onDescriptionChange: () => undefined,
      onSubmit: () => undefined,
      children: null,
    }),
  );
  expect(editor).toMatch(/<form[^>]*\bmethod="post"/);
});

test('captured review and execution plan keep duplicate occurrences distinct and in the same order', () => {
  const sample = memberRecording.members[0]!;
  const other = memberRecording.members[1]!;
  const initial: CollectionMember[] = [
    { ...sample, id: 'same-subject-a', note: 'A before' },
    { ...sample, id: 'same-subject-b', note: 'B before' },
    { ...other, id: 'other-c', note: null },
    { ...other, id: 'removed-d', note: 'Keep this note in the removal review' },
  ];
  const desired = [initial[1]!, { ...initial[0]!, note: 'A after' }, initial[2]!];
  expect(initial[0]!.subjectId).toBe(initial[1]!.subjectId);
  expect(initial[0]!.id).not.toBe(initial[1]!.id);
  const plan = buildCollectionSaveReviewPlan({
    collectionId,
    revision: 7,
    firstPage: true,
    initial,
    desired,
    before: {
      title: 'Before title',
      description: 'Before description',
      visibility: 'private',
      presentationKind: null,
      capabilities: [],
      coverMediaId: null,
    },
    after: {
      title: 'After title',
      description: 'Before description',
      visibility: 'private',
      presentationKind: null,
      capabilities: [],
      coverMediaId: null,
    },
  });
  expect(plan.steps.map((step) => step.id)).toEqual([
    'metadata',
    'remove:removed-d',
    'note:same-subject-a',
    'move:same-subject-b',
  ]);
  const html = renderToStaticMarkup(createElement(CollectionSaveReview, { plan, initial, desired, types: [] }));
  expect([...html.matchAll(/data-review-step="([^"]+)"/g)].map((match) => match[1])).toEqual(
    plan.steps.map((step) => step.id),
  );
  expect(html).toContain('data-member-id="same-subject-a"');
  expect(html).toContain('data-member-id="same-subject-b"');
  expect(html).toContain('Keep this note in the removal review');
  expect(html).toContain('data-operation-kind="remove"');
});

test('save review labels an unavailable Type without changing its captured identity', () => {
  const unknownType = 'schema:UnreleasedCollectionType';
  const releasedType = { id: 'schema:Book', label: 'Released book label' };
  const before = {
    title: 'Shelf',
    description: null,
    visibility: 'private' as const,
    presentationKind: unknownType,
    capabilities: [],
    coverMediaId: null,
  };
  const render = (after: typeof before) => {
    const plan = buildCollectionSaveReviewPlan({
      collectionId,
      revision: 7,
      firstPage: true,
      initial: [],
      desired: [],
      before,
      after,
    });
    const html = renderToStaticMarkup(
      createElement(CollectionSaveReview, { plan, initial: [], desired: [], types: [releasedType] }),
    );
    const content = html.replace(/<[^>]*>/g, '');
    expect(content).toContain(m.collection_choice_type_unavailable());
    expect(content).not.toContain(unknownType);
    return plan;
  };

  const retained = render({ ...before, title: 'Renamed shelf' });
  expect(retained.after.presentationKind).toBe(unknownType);
  const replaced = render({ ...before, presentationKind: releasedType.id });
  expect(replaced.metadataChanges).toContainEqual({
    field: 'presentationKind',
    before: unknownType,
    after: releasedType.id,
  });
});

test('partial save reports settled outcomes and retries the original uncertain step without confirmed writes', async () => {
  const initial: CollectionMember[] = memberRecording.members.slice(0, 2).map((member, index) => ({
    ...member,
    id: `partial-${index}`,
    note: `before-${index}`,
  }));
  const desired = initial.map((member, index) => ({ ...member, note: `after-${index}` }));
  const metadata = {
    title: 'Shelf',
    description: null,
    visibility: 'private' as const,
    presentationKind: null,
    capabilities: [],
    coverMediaId: null,
  };
  const plan = buildCollectionSaveReviewPlan({
    collectionId,
    revision: 4,
    firstPage: true,
    initial,
    desired,
    before: metadata,
    after: { ...metadata, title: 'Renamed shelf' },
  });
  const outcomes = initialCollectionSaveOutcomes(plan);
  const calls: { step: string; key: string }[] = [];
  const keys = new Map<string, string>();
  const failures: ('unavailable' | 'forbidden')[] = ['unavailable', 'forbidden'];
  const execute = async (step: (typeof plan.steps)[number]) => {
    const key = keys.get(step.id) ?? `captured-key-${keys.size + 1}`;
    keys.set(step.id, key);
    calls.push({ step: step.id, key });
    const failure = step.id === 'note:partial-0' ? failures.shift() : undefined;
    if (failure) return { stepId: step.id, status: 'refused' as const, reason: failure };
    return {
      stepId: step.id,
      status: 'confirmed' as const,
      targetId: step.id,
      revision: 20 + calls.length,
    };
  };

  const first = await runCollectionSaveSteps(plan.steps, outcomes, execute, () => {});
  expect(first).toEqual({ complete: false, stoppedAt: 1 });
  expect(outcomes.map((outcome) => outcome.status)).toEqual(['confirmed', 'unknown', 'not-sent']);
  expect(outcomes[0]).toMatchObject({ targetId: 'metadata', revision: 21 });
  const originalKey = keys.get('note:partial-0');

  const refused = await runCollectionSaveSteps(plan.steps, outcomes, execute, () => {});
  expect(refused).toEqual({ complete: false, stoppedAt: 1 });
  expect(outcomes.map((outcome) => outcome.status)).toEqual(['confirmed', 'unknown', 'not-sent']);
  expect(outcomes[1]!.reason).toBe('forbidden');
  expect(calls[2]).toEqual(calls[1]);

  const retry = await runCollectionSaveSteps(plan.steps, outcomes, execute, () => {});
  expect(retry).toEqual({ complete: true, stoppedAt: null });
  expect(calls.map((call) => call.step)).toEqual([
    'metadata',
    'note:partial-0',
    'note:partial-0',
    'note:partial-0',
    'note:partial-1',
  ]);
  expect(calls[3]).toEqual(calls[1]);
  expect(keys.get('note:partial-0')).toBe(originalKey);
  expect(outcomes.map((outcome) => outcome.status)).toEqual(['confirmed', 'confirmed', 'confirmed']);
  expect(outcomes.slice(1)).toMatchObject([
    { targetId: 'note:partial-0', revision: 24 },
    { targetId: 'note:partial-1', revision: 25 },
  ]);
});

test('conflict recovery separates the current basis and preserves only unresolved draft operations', () => {
  const initial: CollectionMember[] = [
    { ...memberRecording.members[0]!, id: 'recover-a', note: 'before' },
    { ...memberRecording.members[1]!, id: 'recover-b', note: null },
    { ...memberRecording.members[2]!, id: 'recover-c', note: null },
  ];
  const desired = [initial[1]!, { ...initial[0]!, note: 'confirmed note' }, initial[2]!];
  const metadata = {
    title: 'Shelf',
    description: null,
    visibility: 'private' as const,
    presentationKind: null,
    capabilities: [],
    coverMediaId: null,
  };
  const plan = buildCollectionSaveReviewPlan({
    collectionId,
    revision: 7,
    firstPage: true,
    initial,
    desired,
    before: metadata,
    after: metadata,
  });
  const outcomes = [
    { stepId: 'metadata', status: 'confirmed' as const, revision: 8 },
    { stepId: 'note:recover-a', status: 'confirmed' as const },
    { stepId: 'move:recover-b', status: 'conflict' as const, reason: 'conflict' as const },
  ];
  const remaining = remainingCollectionMemberOperations(plan, outcomes);
  expect(remaining.map((entry) => entry.id)).toEqual(['move:recover-b']);
  const currentMembers = [initial[2]!, { ...initial[0]!, note: 'confirmed note' }, initial[1]!];
  const currentBasis: CollectionSaveCurrentBasis = {
    id: collectionId,
    revision: 10,
    title: 'Current title',
    description: null,
    visibility: 'private',
    members: currentMembers,
    presentationKind: null,
    presentationTypes: [],
    coverMediaId: null,
  };
  const rebased = rebaseRemainingCollectionDraft(currentBasis.members, remaining, true);
  expect(rebased).toEqual({ ok: true, members: [initial[1], currentMembers[0], currentMembers[1]] });

  const html = renderToStaticMarkup(
    createElement(CollectionSaveReview, {
      plan,
      initial,
      desired,
      outcomes,
      currentBasis,
      basisState: 'ready',
      onReviewCurrent: () => {},
      onDiscard: () => {},
    }),
  );
  expect(html).toContain('data-collection-basis="10"');
  expect(html).toContain('data-remaining-draft');
  expect(html).toContain('data-draft-operation="move:recover-b"');
  expect(html).not.toContain('data-draft-operation="note:recover-a"');
});

test('Named Collection editor review states remain visibly editable with compact generic rows and native bulk commands while only actual curator known totals render member counts', async () => {
  const members: CollectionMember[] = memberRecording.members.map((member) => ({
    ...member,
    subject: { ...subjectOf(member.subject)!, typeLabel: 'Book' },
  }));
  members[0]!.facts = { 'schema:author': [{ kind: 'item', id: 'author', labels: { en: 'A supplied author' } }] };
  const html = renderToStaticMarkup(
    createElement(CollectionMemberList, {
      members,
      editing: true,
      firstPage: true,
      selectedIds: new Set(memberIds),
      onSelectionChange: () => {},
      onMove: () => {},
      onRemove: () => {},
      onNoteChange: () => {},
    }),
  );
  const editor = renderedDocument(html);
  for (const member of members) {
    const row = editor.querySelector(`[data-member="${member.id}"]`)!;
    expect(row.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe(
      String(memberIds.includes(member.id)),
    );
    expect(row.querySelector('[draggable="true"]')).not.toBeNull();
    expect(row.querySelector('textarea')).not.toBeNull();
    expect(row.querySelector(`a[href*="/subjects/${member.subject!.id}/"]`)).not.toBeNull();
  }
  expect(editor.body.textContent).toContain('A supplied author');
  expect(editor.body.textContent).toContain('Book');

  const sessionEnv = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'kernel',
    WEBSITE_SCOPES: 'collection:read',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: () => 'session',
      get: () => ({
        credential: async () => ({
          status: 'active',
          accessToken: 'owner',
          subject: 'curator',
          csrfToken: 'csrf',
        }),
      }),
    } as unknown as SessionEnv['SESSIONS'],
  };
  for (const knownTotal of [91, 0, undefined]) {
    for (const owner of [true, false]) {
      const calls: Request[] = [];
      const client = createKernelClient('https://kernel.test', {
        fetch: async (input, init) => {
          const request = new Request(input, init);
          calls.push(request);
          const path = new URL(request.url).pathname;
          if (path === '/v1/viewerActions') return Response.json({ resources: [] });
          if (path.includes('/follows/')) return Response.json({}, { status: 404 });
          if (path.endsWith('/members'))
            return Response.json({ members: memberRecording.members, next: 'signed-next' });
          return Response.json({
            collection: {
              ...recording.collection,
              membershipKind: 'curated',
              curatorAccountId: owner ? 'curator' : 'someone-else',
              memberCount: knownTotal,
            },
          });
        },
      });
      const page = await loadEditableCollectionPage(
        client,
        new Request('https://site.test/en/collections/' + collectionId, {
          headers: { cookie: `__Host-rezics_session=${'s'.repeat(43)}` },
        }),
        sessionEnv,
        { id: collectionId },
        'session',
      );
      if ('preparing' in page) throw new Error('Expected curated Collection');
      expect(page.memberCount).toBe(owner && knownTotal !== undefined ? knownTotal : null);
      expect(
        calls.find((request) => new URL(request.url).pathname.endsWith('/members'))?.headers.has('authorization'),
      ).toBe(false);
    }
  }
});

test('selected removal and transfer each send one native request with exact IDs, observed CAS, receipt key and native Undo', async () => {
  const requests: Request[] = [];
  const removed = memberIds.map((memberId, index) => ({ memberId, deletionId: `episode-${index}`, revision: 8 }));
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json(
        new URL(request.url).pathname.endsWith(':batchRemove')
          ? { collection: { revision: 8 }, removed }
          : { source: { revision: 9 }, destination: { revision: 14 }, members: [] },
      );
    },
  });
  const selection = { collectionId, memberIds, revision: 7, idempotencyKey };
  expect(await batchRemoveCollectionMembersRecord(client, write(), {}, selection)).toEqual({
    ok: true,
    revision: 8,
    undo: removed.map((episode) => ({ collectionId, ...episode })),
  });
  expect(
    await transferCollectionMembersRecord(
      client,
      write(),
      {},
      {
        ...selection,
        revision: 8,
        destinationCollectionId,
        destinationRevision: 13,
        after: null,
      },
    ),
  ).toEqual({ ok: true, revision: 9, destinationRevision: 14 });
  expect(requests).toHaveLength(2);
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/collections/${collectionId}/members:batchRemove`,
    `/v1/collections/${collectionId}/members:move`,
  ]);
  expect(await requests[0]!.json()).toEqual({ revision: 7, memberIds });
  expect(await requests[1]!.json()).toEqual({
    revision: 8,
    memberIds,
    destinationCollectionId,
    destinationRevision: 13,
    after: null,
  });
  for (const request of requests) {
    expect(request.method).toBe('POST');
    expect(request.headers.get('authorization')).toBe('Bearer owner');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
  }
  for (const memberIds of [[], ['one', 'one'], Array.from({ length: 101 }, (_, index) => String(index))])
    expect(() => collectionSelection({ ...selection, memberIds })).toThrow();
});

test('flat presentation comparisons keep correction focus, Escape and native Save handoff without a write', async () => {
  const { Window } = await import('happy-dom');
  const { CollectionPresentationFields } = await import('../src/library/collections/editor/collection-editor');
  const { m } = await import('../src/paraglide/messages.js');
  const window = new Window({ url: 'https://site.test/en/collections/example', width: 320 });
  const restoreDomGlobals = installReactGlobals(window, {}, { preserveWritability: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let writes = 0;
  const longLabel = 'Books with annotations · 注釈付きの本と多言語の版情報 · Livres avec annotations';
  const click = (selector: string) => act(async () => host.querySelector<HTMLButtonElement>(selector)!.click());
  const recordWrite = () => {
    writes++;
  };
  host.addEventListener('submit', (event) => {
    event.preventDefault();
    recordWrite();
  });
  try {
    await act(async () =>
      root.render(
        createElement(
          'div',
          null,
          createElement(
            'form',
            { id: 'collection-edit-form' },
            createElement(CollectionPresentationFields, {
              types: [{ id: 'schema:Book', label: longLabel }],
              savedKind: null,
              kind: 'schema:Book',
              onKindChange: recordWrite,
              coverMediaId: null,
              onCoverChange: recordWrite,
            }),
          ),
          createElement('button', { type: 'submit', form: 'collection-edit-form' }, 'Save'),
        ),
      ),
    );
    const trigger = host.querySelector<HTMLButtonElement>('[data-presentation-review-trigger]')!;
    for (const field of ['type', 'cover']) {
      await click('[data-presentation-review-trigger]');
      expect(window.document.activeElement?.id).toContain('-review-heading');
      const comparison = host.querySelector(`[data-${field}-comparison]`)!;
      const correction = comparison.querySelector<HTMLButtonElement>('[data-correct-presentation]')!;
      expect(correction.parentElement?.querySelector('h4')).not.toBeNull();
      expect(comparison.textContent).toContain(field === 'type' ? longLabel : m.collection_choice_saved_native());
      const readings = [...comparison.querySelectorAll(`[data-${field}-reading]`)];
      expect(readings.map((node) => node.getAttribute(`data-${field}-reading`))).toEqual(['saved', 'draft']);
      await act(async () => correction.click());
      expect(host.querySelector('[data-presentation-review]')).toBeNull();
      expect(window.document.activeElement?.id).toContain(`-${field}`);
    }
    await click('[data-presentation-review-trigger]');
    await act(async () =>
      host
        .querySelector('[data-presentation-review]')!
        .dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    );
    expect(window.document.activeElement).toBe(trigger);
    expect(host.querySelector('[data-presentation-review]')).toBeNull();
    await click('[data-presentation-review-trigger]');
    await click('[data-review-return-save]');
    expect(window.document.activeElement).toBe(host.querySelector('button[type="submit"]'));
    expect(host.querySelector('[data-presentation-review]')).toBeNull();
    expect(writes).toBe(0);
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});
