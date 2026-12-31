import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
  useSearch,
} from '@tanstack/react-router';
import { fromPlainText, serializeDocument } from '@rezics/document';
import {
  KnowledgePrivateAccessEntry,
  type KnowledgePrivateOperations,
  type KnowledgePrivatePageAccess,
} from '../../../knowledge/private-page';
import { KnowledgeNavigationReturnLink, useKnowledgeNavigationReturn } from '../../../knowledge/navigation-return-link';
import { KnowledgeNotebookCollaborationPanel } from '../../../knowledge/notebook-collaboration-panel';
import { savedLinkExample } from './saved-link-example';
import { admitTitlePage } from '../../../knowledge/title-read';
import { backlinkExample } from './backlinks-example';
import { bodyExample, type BodyScenario } from './body-example';
import { titleExample, type TitleScenario } from './title-example';
import { notebookAccessExample } from './notebook-access-example';
import { KnowledgeNavigationEntry, type KnowledgeNavigationOperations } from '../../../knowledge/navigation-page';
import { admitKnowledgeOutline } from '../../../knowledge/navigation';
import { knowledgeCreateSubject } from '../../../kernel/fake/knowledge-create-entry';
import { KnowledgeDocumentCaller, type KnowledgeDocumentVisit } from '../../../knowledge/route';
import { referenceBlock, writeReference } from '../../../knowledge/reference-model';
import { quotationSha256 } from '../../../knowledge/quotation-location';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import type { KnowledgeHistoryRevision } from '../../../knowledge/history';
import { readerSessionSource } from '../../../reader/lifetime';
import { sessionQuery } from '../../../session/query';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/app-shell';
import { getLocale, type Locale } from '../../../paraglide/runtime.js';
import {
  knowledgeLongStudyBody,
  knowledgeAdmitted,
  knowledgeBody,
  knowledgeDocumentId,
  knowledgeOtherRevisionId,
  knowledgePublicationId,
  knowledgeRevisionId,
  knowledgeSubjectId,
  knowledgeViewports,
} from './knowledge-document-fixtures';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const archiveId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const manualTitle = 'Harbour operations';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const csrfToken = 'illustrative-workspace-session';
const credential = 'illustrative-workspace-credential';
const structureRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000030';
const secondDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000031';
const longDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000032';
const currentPlacementId = '0192f3a0-6c1e-7b2a-9d4e-000000000040';
const siblingPlacementId = '0192f3a0-6c1e-7b2a-9d4e-000000000041';
const childCursor = 'illustrative-child-continuation';
const notebookTitle = 'The lighthouse: a character notebook';
const documentTitle = 'The promise and its cost';
const privateCitation = 'The keeper’s unpublished notes';
const publicCitation = 'Unavailable reference';
const longTitle =
  'Leaving the lighthouse before dawn — how the last ferry changes the meaning of a promise in the closing scene';

const access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }> = {
  state: 'ready',
  viewer,
  csrfToken,
  owner: 'illustrative-workspace',
  read: 'available',
  createNotebook: 'available',
  listNotebooks: 'available',
  readOutline: 'available',
  createDocument: 'available',
  revise: 'available',
  publication: 'available',
  publicationPreview: 'available',
  history: 'available',
  compare: 'available',
};
type Scenario =
  | BodyScenario
  | TitleScenario
  | 'manuals'
  | 'handover'
  | 'shared'
  | 'notebook'
  | 'writing'
  | 'long'
  | 'reading'
  | 'recovery'
  | 'closedHistory'
  | 'deniedHistory'
  | 'choosePassage'
  | 'quickLink'
  | 'backlinks'
  | 'linked'
  | 'branches'
  | 'filterBranch'
  | 'publication';

/** Contract-shaped examples for interface review; these callbacks are not a native publisher or proof. */
function exampleSources(scenario: Scenario, sourceId = notebookId) {
  const manual = scenario === 'manuals' || scenario === 'handover';
  const archived = sourceId === archiveId;
  const linked = scenario === 'linked' || scenario === 'backlinks';
  const signal = crypto.randomUUID();
  const sceneVersion = (text: string, signalLine: number) => {
    let line = 0;
    return fromPlainText(text, 'text', () => (line++ === signalLine ? signal : crypto.randomUUID()));
  };
  const base: KnowledgePrivateHead = {
    accountId: viewer,
    notebookId: sourceId,
    documentId: knowledgeDocumentId,
    revisionId: knowledgeOtherRevisionId,
    publicationId: scenario === 'reading' ? knowledgePublicationId : null,
    title: documentTitle,
    language: 'en',
    licence: 'CC-BY-SA-4.0',
    subjectIds: [knowledgeSubjectId],
    references: [],
    body:
      scenario === 'backlinks'
        ? sceneVersion(
            'Two flashes mean her sister is waiting.\nMara folds the letter into her pocket.\nThe keeper has left the gate open.\nA bell sounds from the quay.\nThe ticket is still dry.\nThe keeper watches from the tower.\nMara could stay. She boards the last ferry to keep her promise.',
            0,
          )
        : knowledgeBody(
            'A promise changes what Mara is willing to risk. The decision remains hers, even when the ferry horn makes the cost of waiting audible.\nThe private scene notes remain independent of this selected analysis.',
          ),
  };
  const previous: KnowledgePrivateHead = {
    ...base,
    revisionId: knowledgeRevisionId,
    title: 'A promise at the lighthouse',
    body:
      scenario === 'backlinks'
        ? sceneVersion(
            'The last ferry leaves in a minute. Mara has no choice but to run.\nOne lamp means the keeper is home.',
            1,
          )
        : knowledgeBody(
            'Mara leaves because the ferry is about to depart. The first draft treats the decision as inevitable.',
          ),
  };
  const citation = { id: 'keeper', role: 'cites', target: { kind: 'document', documentId: secondDocumentId } } as const;
  const notebookDocument =
    scenario === 'publication'
      ? { ...base, ...writeReference({ body: base.body, references: [] }, citation, privateCitation) }
      : base;
  const heads = new Map<string, KnowledgePrivateHead>([
    [knowledgeDocumentId, notebookDocument],
    [
      secondDocumentId,
      {
        ...base,
        documentId: secondDocumentId,
        title: 'Inspiration: the offered cup',
        body: knowledgeBody(
          'Keep the second cup visible before the argument begins. An ordinary gesture can hold a relationship without explaining it.\nReference question: where else does an offered object become a promise?',
        ),
      },
    ],
    [longDocumentId, { ...base, documentId: longDocumentId, title: longTitle, body: knowledgeLongStudyBody }],
  ]);
  const children = scenario === 'filterBranch' ? Array.from({ length: 129 }, (_, index) => {
    const id = (offset: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(offset + index).padStart(12, '0')}`;
    const title = index === 128 ? 'The last ferry home' : 'Lantern signal ' + (index + 1);
    const documentId = id(1000);
    heads.set(documentId, {
      ...base,
      title,
      documentId,
      revisionId: id(2000),
      subjectIds: index === 128 ? [knowledgeCreateSubject.id] : [],
      body: knowledgeBody(title + ' · Field observations from the lighthouse.'),
    });
    return { title, documentId, placementId: id(3000), parentPlacementId: currentPlacementId, position: String(index + 1) };
  }) : undefined;
  if (scenario === 'choosePassage' || scenario === 'quickLink') {
    for (const [index, documentId] of [secondDocumentId, longDocumentId].entries()) {
      const pier = index === 0 ? 'South' : 'North';
      heads.set(documentId, {
        ...base,
        documentId,
        revisionId: index === 0 ? '0192f3a0-6c1e-7b2a-9d4e-000000000081' : '0192f3a0-6c1e-7b2a-9d4e-000000000082',
        title: 'Shift report',
        body: knowledgeBody([
          pier + ' pier · Evening watch',
          '18:00 · The pilot signals from the breakwater.',
          'The gate was still open.',
          'The crew lowered the ramp.',
          'A loose rope caught in the chain.',
          'The last bus departed without Mara.',
          '23:10 · The last ferry left the harbour.',
          'The gate was still open.',
          'Her sister brought back the key.',
        ].join('\n')),
      });
    }
  }
  if (manual) {
    heads.clear();
    for (const [index, station] of ['South pier', 'North pier'].entries()) {
      const documentId = archived
        ? '0192f3a0-6c1e-7b2a-9d4e-00000000005' + index
        : index === 0
          ? knowledgeDocumentId
          : secondDocumentId;
      heads.set(documentId, {
        ...base,
        documentId,
        title: 'Shift manual',
        placement: {
          placementId: index === 0 ? currentPlacementId : siblingPlacementId,
          notebookSubjectId: knowledgeSubjectId,
          notebookTitle: manualTitle,
          structureRevisionId,
        },
        body: knowledgeBody(
          archived
            ? station +
                ' · Winter archive\nThe relief rota ended in March. Keep this copy for the end-of-season review.'
            : station +
                ' · Summer service\n' +
                (index === 0
                  ? 'Update the ferry board after each sailing. Leave the chalk in the ticket office.'
                  : 'Post the next shift at the gate before the last ferry. Collect corrections in the duty log.'),
        ),
      });
    }
  }
  const scenes = [
    'Tide tables',
    'Arrival',
    'Inventory',
    'The radio',
    'Letters home',
    'Bad weather',
    'Water supply',
    'Watch change',
    'The first guest',
    'Morning fog',
    'A borrowed coat',
    'The telephone',
    'The oil room',
    'The argument',
    'Storm watch',
    'The broken handle',
    'The long walk',
    'Signal fires',
    'Two empty cups',
    'Crossing at dusk',
    'Crossing at dusk',
    ...(scenario === 'backlinks' ? ['Crossing at dusk', 'Crossing at dusk'] : []),
    'Winter lights',
  ].map((title, index) => {
    const id = (offset: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(offset + index).padStart(12, '0')}`;
    const documentId = id(100);
    if (linked) {
      heads.set(documentId, {
        ...base,
        documentId,
        revisionId: id(200),
        title,
        body: knowledgeBody(
          scenario === 'backlinks' && index === 21
            ? 'The harbour master leaves a second lamp burning for the pilot. The signal is easy to mistake.'
            : scenario === 'backlinks' && index === 22
              ? 'A later outline follows the crossing from the keeper’s point of view.'
              : index === 20
                ? 'From the ferry, Mara sees her sister light the lamp twice. She has kept her promise.'
                : index === 19
                  ? 'At the quay, her sister watches the empty ferry pull in. The lamps are still dark.'
                  : `${title} — scene notes for the lighthouse manuscript.`,
        ),
      });
    }
    return {
      placementId: id(300),
      parentPlacementId: currentPlacementId,
      documentId,
      position: String(index + 1),
      title,
    };
  });
  const saved = new Map([
    [knowledgeRevisionId, previous],
    [knowledgeOtherRevisionId, notebookDocument],
  ]);
  function publicDocument(head: KnowledgePrivateHead) {
    const draft = { body: head.body, references: head.references ?? [] };
    // The fixture's cited notebook document has no public selection.
    const hidden = draft.references.find(
      (ref) => ref.id === citation.id && ref.target?.kind === 'document' && ref.target.documentId === secondDocumentId,
    );
    const disclosed = hidden ? writeReference(draft, { ...hidden, target: null }, publicCitation) : draft;
    return knowledgeAdmitted({
      documentId: head.documentId,
      revisionId: head.revisionId,
      title: head.title,
      language: head.language,
      licence: head.licence,
      ...disclosed,
    });
  }
  const publicSelections = new Map(
    scenario === 'reading' ? [[`${base.documentId}/${base.revisionId}`, publicDocument(notebookDocument)]] : [],
  );
  let reviewed: { head: KnowledgePrivateHead; document: ReturnType<typeof publicDocument>; digest: string } | undefined;
  let failedOutline = false;
  let failedHistory = false;
  let failedBranch = false;
  const historyRevision = (revisionId: string): KnowledgeHistoryRevision => {
    const head = saved.get(revisionId)!;
    return {
      ...head,
      source: serializeDocument(head.body),
      sha256: revisionId === knowledgeRevisionId ? 'a'.repeat(64) : 'b'.repeat(64),
      references: head.references ?? [],
      provenance: null,
    };
  };
  const citationSearch = scenario === 'findCitation' || scenario === 'citationTitles';
  const bodies =
    citationSearch || scenario === 'pageText' || scenario === 'pageTextMoved' || scenario === 'pageTextDenied'
      ? bodyExample(scenario, heads, base, structureRevisionId)
      : undefined;
  const titles =
    scenario === 'interrupted' || scenario === 'renamed' || scenario === 'revoked'
      ? titleExample(scenario, heads, base, structureRevisionId)
      : undefined;
  const withDigest = async (head: KnowledgePrivateHead) => ({
    ...head, sha256: await quotationSha256(serializeDocument(head.body)),
  });
  const operations: KnowledgePrivateOperations = {
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async (address) => {
      const head = bodies?.open(address.documentId) ?? heads.get(address.documentId)!;
      return { state: 'ready', viewer, csrfToken, credential, head: scenario === 'quickLink' ? await withDigest(head) : head };
    },
    listNotebooks: async () => ({
      state: 'ready',
      page: {
        notebooks: manual
          ? scenario === 'handover'
            ? []
            : [archiveId, notebookId].map((id) => ({
                notebookId: id,
                subjectId: knowledgeSubjectId,
                title: manualTitle,
                structureRevisionId,
                createdAt: '2026-11-01T09:00:00Z',
              }))
          : [
              {
                notebookId,
                subjectId: knowledgeSubjectId,
                title: notebookTitle,
                structureRevisionId,
                createdAt: '2026-11-01T09:00:00Z',
              },
            ],
        next: null,
      },
    }),
    ...(citationSearch && bodies ? {
      referenceSearch: (id, binding) =>
        id === notebookId && binding.viewer === viewer && binding.csrfToken === csrfToken
          ? { findTitles: bodies.findTitles, findBodies: bodies.findBodies }
          : {},
    } satisfies Pick<KnowledgePrivateOperations, 'referenceSearch'> : {}),
    ...(scenario === 'quickLink' ? {
      referenceSearch: (id, binding) =>
        id === notebookId && binding.viewer === viewer && binding.csrfToken === csrfToken ? {
          findTitles: async (request) => admitTitlePage(200, {
            notebookId, structureRevisionId, titleRevisionId: structureRevisionId, parentPlacementId: null,
            titlePrefix: request.titlePrefix, next: null,
            placements: [...heads.values()].map((head, index) => ({
              placementId: '0192f3a0-6c1e-7b2a-9d4e-00000000004' + index,
              documentId: head.documentId, title: head.title, parentPlacementId: null, ancestors: [],
            })).filter(row => row.title.toLowerCase().startsWith(request.titlePrefix.toLowerCase())),
          }, notebookId, request),
        } : {},
      backlinks: {
        readNotebooks: async () => ({ state: 'ready', page: { kind: 'owned', notebooks: [], next: null } }),
        read: async (address, request) => {
          const saved = await Promise.all([...heads.values()].map(withDigest));
          return savedLinkExample(saved.find(head => head.documentId === address.documentId)!, request, saved);
        },
      },
    } satisfies Pick<KnowledgePrivateOperations, 'referenceSearch' | 'backlinks'> : {}),
    ...(linked || scenario === 'quickLink' || scenario === 'choosePassage' || citationSearch
      ? ({
          inspectReference: async ({ target, notebookId: requested }, binding) => {
            if (binding.viewer !== viewer || binding.csrfToken !== csrfToken) return { state: 'retired' };
            if (requested !== notebookId || !('documentId' in target)) return { state: 'not-found' };
            const head = bodies?.open(target.documentId) ?? heads.get(target.documentId);
            if (!head) return { state: 'not-found' };
            const { documentId, revisionId, title, body } = head;
            if (target.kind === 'revision' && target.blockId) {
              if (scenario === 'choosePassage' && documentId === secondDocumentId) return { state: 'denied' };
              if (!referenceBlock(body, target.blockId)) return { state: 'not-found' };
            }
            const sha256 = await quotationSha256(serializeDocument(body));
            if (target.kind === 'revision' && (revisionId !== target.revisionId || sha256 !== target.sha256))
              return { state: 'not-found' };
            return {
              state: 'ready',
              documentId,
              revisionId,
              title,
              body,
              sha256,
              mediaSelection: { representation: 'authoring', documentId, revisionId, sourceSha256: sha256 },
            };
          },
        } satisfies Pick<KnowledgePrivateOperations, 'inspectReference'>)
      : {}),
    readOutline: async (request, binding) => {
      if (binding.viewer !== viewer || binding.csrfToken !== csrfToken) return { state: 'retired' };
      if (request.notebookId !== sourceId) return { state: 'not-found', status: 404 };
      if (bodies) return bodies.outline(request.parentPlacementId, request.cursor);
      if (titles) return titles.outline(request.parentPlacementId);
      if (children && (request.parentPlacementId || request.appliedSubjectId)) {
        const { parentPlacementId, appliedSubjectId, cursor } = request;
        const branch = parentPlacementId === currentPlacementId ? children : [];
        const scope = appliedSubjectId ?? 'all';
        if (cursor && !cursor.startsWith(scope + '/')) return { state: 'stale', status: 409 };
        const start = cursor ? Number(cursor.split('/')[1]) : 0;
        const end = start + (appliedSubjectId ? 128 : 20);
        const placements = branch.slice(start, end).filter(({ documentId }) =>
          !appliedSubjectId || heads.get(documentId)!.subjectIds.includes(appliedSubjectId),
        );
        return admitKnowledgeOutline(200, {
          notebookId: sourceId,
          parentPlacementId,
          structureRevisionId,
          placements,
          next: end < branch.length ? scope + '/' + end : null,
        }, request);
      }
      const currentBranch = (scenario === 'branches' || linked) && request.parentPlacementId === currentPlacementId;
      const siblingBranch = scenario === 'branches' && request.parentPlacementId === siblingPlacementId;
      const continued = currentBranch && request.cursor === childCursor;
      if (request.cursor !== null && !continued) return { state: 'stale', status: 409 };
      if (scenario === 'recovery' && !failedOutline) {
        failedOutline = true;
        return { state: 'unavailable', status: 503 };
      }
      if (continued && !failedBranch) {
        failedBranch = true;
        return { state: 'unavailable', status: 503 };
      }
      return admitKnowledgeOutline(
        200,
        {
          notebookId: sourceId,
          structureRevisionId,
          parentPlacementId: request.parentPlacementId,
          placements: request.parentPlacementId
            ? linked
              ? currentBranch
                ? continued
                  ? scenes.slice(20)
                  : scenes.slice(0, 20)
                : []
              : continued || siblingBranch
                ? [
                    {
                      placementId: siblingBranch
                        ? '0192f3a0-6c1e-7b2a-9d4e-000000000061'
                        : '0192f3a0-6c1e-7b2a-9d4e-000000000060',
                      documentId: longDocumentId,
                      parentPlacementId: request.parentPlacementId,
                      position: '4',
                      title: siblingBranch ? 'The offered cup: scene connections' : 'The promise: scene connections',
                    },
                  ]
                : []
            : [...heads.values()].slice(0, 3).map((head, index) => ({
                placementId: `0192f3a0-6c1e-7b2a-9d4e-00000000004${index}`,
                documentId: head.documentId,
                parentPlacementId: null,
                position: String(index + 1),
                title: head.title,
              })),
          next: currentBranch && request.cursor === null ? childCursor : null,
        },
        request,
      );
    },
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async (intent) => {
      const head = heads.get(intent.documentId)!;
      if (head.revisionId !== intent.expectedHeadRevisionId) return { state: 'conflict', status: 412 };
      const next = { ...head, ...intent, revisionId: crypto.randomUUID() };
      heads.set(intent.documentId, next);
      saved.set(next.revisionId, next);
      return { state: 'acknowledged', receipt: { documentId: next.documentId, revisionId: next.revisionId } };
    },
    preview: async (input, binding) => {
      const head = heads.get(input.documentId);
      if (binding.viewer !== viewer || binding.csrfToken !== csrfToken) return { state: 'retired' };
      if (!head || head.notebookId !== input.notebookId) return { state: 'not-found' };
      if (
        head.revisionId !== input.expectedHeadRevisionId ||
        head.revisionId !== input.revisionId ||
        head.publicationId !== input.expectedPublicationId
      )
        return { state: 'conflict' };
      const document = publicDocument(head);
      document.sha256 = await quotationSha256(serializeDocument(document.body));
      document.sourceSha256 = await quotationSha256(serializeDocument(head.body));
      // This opaque fixture digest binds the review to the selected saved projection.
      const digest = await quotationSha256(JSON.stringify([input, document]));
      reviewed = { head, document, digest };
      return {
        state: 'ready',
        preview: {
          previewSha256: digest,
          document: {
            documentId: document.documentId,
            revisionId: document.revisionId,
            title: document.title,
            language: document.language,
            licence: document.licence,
            subjectId: document.subjectId,
            subjectIds: head.subjectIds,
            body: document.body,
            references: document.references ?? [],
            sourceSha256: document.sourceSha256,
          },
        },
      };
    },
    selectPublication: async (intent) => {
      const head = heads.get(intent.documentId);
      if (!head) return { state: 'not-found', status: 404 };
      if (
        intent.binding.viewer !== viewer ||
        intent.binding.csrfToken !== csrfToken ||
        intent.binding.credential !== credential
      )
        return { state: 'retired' };
      if (head.revisionId !== intent.expectedHeadRevisionId || head.publicationId !== intent.expectedPublicationId)
        return { state: 'conflict', status: 412 };
      const publicationId = intent.revisionId === null ? null : knowledgePublicationId;
      if (intent.revisionId !== null) {
        if (
          !reviewed ||
          reviewed.head !== head ||
          reviewed.document.revisionId !== intent.revisionId ||
          intent.previewSha256 !== reviewed.digest
        )
          return { state: 'conflict', status: 412 };
        publicSelections.set(`${intent.documentId}/${intent.revisionId}`, reviewed.document);
      } else {
        for (const [id, selected] of publicSelections) {
          if (selected.documentId === head.documentId) publicSelections.delete(id);
        }
      }
      reviewed = undefined;
      heads.set(head.documentId, { ...head, publicationId });
      return {
        state: 'acknowledged',
        receipt: { documentId: head.documentId, revisionId: intent.revisionId, publicationId },
      };
    },
    history: {
      read: async () => {
        if (scenario === 'recovery' && !failedHistory) {
          failedHistory = true;
          return { state: 'unavailable' };
        }
        return {
          state: 'ready',
          page: {
            documentId: knowledgeDocumentId,
            next: null,
            revisions: [...saved.values()]
              .filter((head) => head.documentId === knowledgeDocumentId)
              .map((head, index) => ({
                revisionId: head.revisionId,
                title: head.title,
                language: head.language,
                licence: head.licence,
                sha256: historyRevision(head.revisionId).sha256,
                savedBy: 'owner' as const,
                createdAt: `2026-11-0${index + 1}T09:00:00Z`,
              })),
          },
        };
      },
      compare: async (_address, pair) => ({
        state: 'ready',
        comparison: {
          documentId: knowledgeDocumentId,
          left: historyRevision(pair.leftRevisionId),
          right: historyRevision(pair.rightRevisionId),
        },
      }),
    },
  };
  const navigation: KnowledgeNavigationOperations = {
    ...(bodies ? { findTitles: bodies.findTitles, findBodies: bodies.findBodies } : {}),
    ...(titles ? { findTitles: titles.findTitles } : {}),
    read: async (request) => {
      if (request.kind === 'owned') {
        const result = await operations.listNotebooks(null, { viewer, csrfToken });
        return result.state === 'ready'
          ? { state: 'ready', page: { kind: 'owned', ...result.page } }
          : { state: 'unavailable' };
      }
      const result = await operations.readOutline(
        { ...request, cursor: request.cursor ?? null },
        { viewer, csrfToken },
      );
      return result.state === 'ready'
        ? { state: 'ready', page: { kind: 'outline', ...result.page } }
        : { state: result.state === 'denied' ? 'denied' : 'unavailable' };
    },
  };
  return {
    operations:
      scenario === 'backlinks'
        ? backlinkExample(operations, heads, previous, base, scenes, notebookTitle, structureRevisionId)
        : operations,
    navigation,
    publicSelections,
  };
}

function WorkspaceExample({
  scenario,
  teamAccess = false,
  review = false,
}: {
  scenario: Scenario;
  teamAccess?: boolean;
  review?: boolean;
}) {
  const locale = getLocale();
  const [client] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: viewer, csrfToken });
    return client;
  });
  const router = useMemo(() => {
    const sources = exampleSources(scenario);
    const manuals = scenario === 'manuals';
    const archive = manuals ? exampleSources(scenario, archiveId) : undefined;
    const archiveAccess = manuals ? notebookAccessExample(credential, false) : undefined;
    const shared = scenario === 'shared' || scenario === 'handover' || (!!sources.navigation.findTitles && !sources.navigation.findBodies);
    const editing = scenario === 'handover';
    const collaborators = notebookAccessExample(credential, teamAccess || manuals, manuals);
    function Notebook() {
      const { notebookId } = useParams({ from: '/knowledge/notebooks/$notebookId' });
      const archived = notebookId === archiveId;
      const returning = useKnowledgeNavigationReturn();
      return (
        <KnowledgeNavigationEntry
          address={{ kind: 'outline', notebookId, parentPlacementId: null }}
          access="available"
          returning={returning}
          notebookTitle={manuals || editing ? manualTitle : sources.navigation.findTitles ? 'Harbour operations' : notebookTitle}
          role={editing ? 'editor' : shared ? 'reader' : undefined}
          primaryAction={
            shared ? undefined : (
              <KnowledgeNotebookCollaborationPanel
                key={`collaborators-${notebookId}`}
                notebookId={notebookId}
                locale={locale}
                operations={archived && archiveAccess ? archiveAccess : collaborators}
              />
            )
          }
          locale={locale}
          binding="illustrative-workspace"
          operations={archived && archive ? archive.navigation : sources.navigation}
        />
      );
    }
    function Editor() {
      const params = useParams({ from: '/knowledge/notebooks/$notebookId/documents/$documentId' });
      return (
        <KnowledgePrivateAccessEntry
          address={{ kind: 'resume', notebookId: params.notebookId, documentId: params.documentId }}
          access={
            sources.navigation.findBodies ? { ...access, search: scenario === 'findCitation' ? 'available' : 'denied', navigationBinding: 'illustrative-workspace', history: 'denied', compare: 'denied' } : shared
              ? {
                  ...access,
                  collaborationRole: editing ? 'editor' : 'reader',
                  createNotebook: 'denied',
                  listNotebooks: 'denied',
                  createDocument: 'denied',
                  revise: editing ? 'available' : 'denied',
                  publication: 'denied',
                  publicationPreview: 'denied',
                  history: 'denied',
                  compare: 'denied',
                }
              : scenario === 'quickLink' ? { ...access, backlinks: 'available', publication: 'denied', publicationPreview: 'denied' }
              : scenario === 'backlinks' && params.documentId === knowledgeDocumentId
                ? { ...access, backlinks: 'available', metadata: 'available' }
                : scenario === 'closedHistory'
                  ? { ...access, history: 'unavailable' }
                  : scenario === 'deniedHistory'
                    ? { ...access, history: 'denied' }
                    : access
          }
          notebookReturn={
            <KnowledgeNavigationReturnLink address={params} locale={locale} binding="illustrative-workspace" embedded />
          }
          locale={locale}
          operations={params.notebookId === archiveId && archive ? archive.operations : sources.operations}
        />
      );
    }
    function Reader() {
      const params = useParams({ from: '/knowledge/documents/$id' });
      const search = useSearch({ from: '/knowledge/documents/$id' });
      const request = { documentId: params.id, revisionId: search.revisionId ?? null, locale };
      const open = (): KnowledgeDocumentVisit => {
        const selected = request.revisionId
          ? sources.publicSelections.get(`${request.documentId}/${request.revisionId}`)
          : [...sources.publicSelections.values()].findLast((document) => document.documentId === request.documentId);
        return {
          request,
          sessionRevision: readerSessionSource(client).publicReadSnapshot(),
          page:
            selected?.documentId === request.documentId
              ? { state: 'ready', document: selected }
              : { state: 'not-found', status: 404 },
        };
      };
      const [visit, setVisit] = useState(open);
      return (
        <KnowledgeDocumentCaller visit={visit} request={request} loading={false} onRetry={() => setVisit(open())} />
      );
    }
    const root = createRootRoute({
      component: () => (
        <AppShell communities={null} notifications={null}>
          <Outlet />
        </AppShell>
      ),
    });
    const notebook = createRoute({
      getParentRoute: () => root,
      path: '/knowledge/notebooks/$notebookId',
      component: Notebook,
    });
    const editor = createRoute({
      getParentRoute: () => root,
      path: '/knowledge/notebooks/$notebookId/documents/$documentId',
      component: Editor,
    });
    const reader = createRoute({
      getParentRoute: () => root,
      path: '/knowledge/documents/$id',
      component: Reader,
      validateSearch: (search: Record<string, unknown>): { revisionId?: string } =>
        typeof search.revisionId === 'string' ? { revisionId: search.revisionId } : {},
    });
    const owned = createRoute({
      getParentRoute: () => root,
      path: '/knowledge',
      component: () => (
        <KnowledgeNavigationEntry
          address={{ kind: 'owned' }}
          access="available"
          locale={locale}
          binding="illustrative-workspace"
          operations={sources.navigation}
        />
      ),
    });
    const initial = review
      ? `/knowledge/notebooks/${notebookId}/documents/${knowledgeDocumentId}`
      : manuals
        ? '/knowledge'
        : scenario === 'notebook' || scenario === 'linked' || scenario === 'backlinks' || shared || sources.navigation.findBodies
          ? `/knowledge/notebooks/${notebookId}`
          : scenario === 'reading'
            ? `/knowledge/documents/${knowledgeDocumentId}?revisionId=${knowledgeOtherRevisionId}`
            : `/knowledge/notebooks/${notebookId}/documents/${scenario === 'long' ? longDocumentId : knowledgeDocumentId}`;
    return createRouter({
      routeTree: root.addChildren([owned, notebook, editor, reader]),
      history: createMemoryHistory({ initialEntries: [initial] }),
    });
  }, [client, scenario, locale, teamAccess, review]);
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Content/Knowledge/Workspace',
  id: 'pages-knowledge-workspace',
  component: WorkspaceExample,
  args: { scenario: 'writing' },
  argTypes: { scenario: { control: false }, teamAccess: { control: false }, review: { control: false } },
  globals: { visitor: 'Signed In' },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Manual review through the installed notebook, editor and reader route shapes, using contract-shaped examples. Browse three documents, write, inspect revisions, review one saved publication and return from the public reader. Recovery in navigation and history is independent of the retained writing. Existing History and Publication stories retain comparison, uncertain replay and explicit confirmation examples. These examples are not native acceptance or a publisher.',
      },
    },
  },
} satisfies Meta<typeof WorkspaceExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PageText: Story = {
  args: { scenario: 'pageText' },
  parameters: { docs: { description: { story: 'Find text → brass key. Pause after 64, retry at 128 and continue after 512. Open the two shift reports and return to the refreshed group. The first record changes on open.' } } },
};
// From Season 1 find “brass key” in the unopened reports. South changes on inspection.
export const FindCitation: Story = { args: { scenario: 'findCitation' } };
export const CitationTitles: Story = { args: { scenario: 'citationTitles' } };
export const PageTextDenied: Story = { args: { scenario: 'pageTextDenied' } };
export const PageTextMoved: Story = { args: { scenario: 'pageTextMoved' } };
export const FindPage: Story = { args: { scenario: 'interrupted' } };
export const FindPageAfterRename: Story = { args: { scenario: 'renamed' } };
export const FindPageAccessEnded: Story = { args: { scenario: 'revoked' } };
// South pier loses passage access on confirmation. In North pier compare both gate entries.
export const ChoosePassage: Story = { args: { scenario: 'choosePassage' } };
export const BacklinkVisit: Story = { args: { scenario: 'backlinks' } };
/** On page two of the earlier save's backlinks, compare the two pins and the live links in Crossing at dusk. */
export const CitationChecklist: Story = { args: { scenario: 'backlinks', review: true } };
export const QuickLink: Story = {
  args: { scenario: 'quickLink' },
  parameters: { docs: { description: {
    story: 'In the middle of a sentence type [[Shift. Review the two identically titled reports. Choose North pier, add your own link text and apply. Undo and redo, then save. Read from the inline link. Open the same report from Browse documents and find the live link back to the saved page.',
  } } },
};
export const LinkedNotes: Story = { args: { scenario: 'linked' } };
export const Notebook: Story = { args: { scenario: 'notebook' } };
export const CollaboratorList: Story = {
  tags: ['interaction'],
  args: { scenario: 'notebook' },
  play: async ({ canvas }) => {
    const options = { locale: getLocale() };
    const name = m.knowledge_collaboration_manage({}, options);
    const open = await canvas.findByRole('button', { name });
    open.focus();
    await userEvent.keyboard('{Enter}');
    const roster = within(await canvas.findByRole('region', { name }));
    await expect(await roster.findByText(/Marin Chen/)).toBeVisible();
    await userEvent.click(roster.getByRole('button', { name: m.rw_knowledge_close_collaborators({}, options) }));
    await expect(canvas.getByRole('button', { name })).toHaveFocus();
    await expect(canvas.queryByText(/Marin Chen/)).toBeNull();
  },
};

export const SharedReadingAndReturn: Story = {
  tags: ['interaction'],
  args: { scenario: 'shared' },
  play: async ({ canvas }) => {
    const options = { locale: getLocale() };
    const name = `${m.knowledge_navigation_open_document({}, options)}: ${longTitle}`;
    const document = await canvas.findByRole('link', { name });
    await expect(canvas.queryByRole('button', { name: m.knowledge_collaboration_manage({}, options) })).toBeNull();
    document.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: longTitle })).toBeVisible();
    await expect(canvas.getByText(m.knowledge_collaboration_read_only({}, options))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.knowledge_private_save({}, options) })).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: m.knowledge_private_document_title({}, options) })).toBeNull();
    const back = canvas.getByRole('link', { name: m.knowledge_navigation_return({}, options) });
    await expect(back).not.toHaveAttribute('aria-current');
    back.focus();
    await userEvent.keyboard('{Enter}');
    const selected = await canvas.findByRole('link', { name });
    await expect(selected).toHaveAttribute('aria-current', 'page');
    await expect(selected).toHaveFocus();
    const notebook = selected.closest<HTMLElement>('[data-private-knowledge-navigation]');
    if (!notebook) throw new Error('Expected the selected document in the notebook outline');
    await expect(
      within(notebook).getByRole('link', { name: m.rw_knowledge_notebooks({}, options) }),
    ).not.toHaveAttribute('aria-current');
  },
};

export const PreviewAndResume: Story = {
  tags: ['interaction'],
  args: { scenario: 'writing' },
  play: async ({ canvas }) => {
    const options = { locale: getLocale() };
    const title = await canvas.findByLabelText(m.knowledge_private_document_title({}, options), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, longTitle);
    const preview = canvas.getByRole('button', { name: m.rw_knowledge_preview({}, options) });
    preview.focus();
    await userEvent.keyboard('{Enter}');
    const draft = within(await canvas.findByRole('article', { name: m.authored_draft_preview({}, options) }));
    await expect(draft.getByRole('heading', { level: 1, name: longTitle })).toBeVisible();
    await expect(canvas.getByText(m.knowledge_workspace_unsaved({}, options))).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_publication_review({}, options) })).not.toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_knowledge_resume({}, options) }));
    await expect(title).toBeVisible();
    await expect(title).toHaveValue(longTitle);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save({}, options) }));
    await expect(await canvas.findByText(m.knowledge_private_readback_confirmed({}, options))).toBeVisible();
  },
};

export const Writing: Story = { args: { scenario: 'writing' } };
export const LongDocument: Story = { args: { scenario: 'long' } };
export const PublicReading: Story = { args: { scenario: 'reading' } };
async function openWorkspaceOutline(canvasElement: HTMLElement, locale: Locale) {
  const view = within(canvasElement.ownerDocument.body);
  const options = { locale };
  // The installed shell supplies only the expanded rail or the open phone Menu host.
  if (!view.queryByRole('button', { name: m.knowledge_workspace_navigation_open({}, options) })) {
    const expand = view.queryByRole('button', { name: m.shell_expand_navigation({}, options) });
    await userEvent.click(expand ?? view.getByRole('button', { name: m.shell_open_navigation({}, options) }));
  }
  await userEvent.click(await view.findByRole('button', { name: m.knowledge_workspace_navigation_open({}, options) }));
  return view.getByRole('region', { name: m.knowledge_workspace_documents({}, options) });
}

export const NestedOutline: Story = { args: { scenario: 'branches' } };

export const FilterBranch: Story = {
  args: { scenario: 'filterBranch' },
  parameters: {
    docs: {
      description: {
        story: 'Browse documents and expand The promise and its cost. Filter by the first sample book, The Little Prince. Choose More on the empty page to find The last ferry home, child 129. Clear the subject to see the first lantern signal in the same branch.',
      },
    },
  },
};

export const NestedOutlineDraftAndBranchRecovery: Story = {
  tags: ['interaction'],
  name: 'Nested outline: retained draft and branch recovery',
  args: { scenario: 'branches' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    const title = await canvas.findByLabelText(m.knowledge_private_document_title({}, options), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Keep this draft while browsing');
    const navigation = await openWorkspaceOutline(canvasElement, getLocale());
    const outline = within(navigation);
    // Browsers can separate the visible action from its screen-reader-only title suffix.
    const titledAction = (action: string, title: string) => (name: string) =>
      name === `${action}: ${title}` || name === `${action} : ${title}`;
    const currentDocument = await outline.findByRole('link', {
      name: titledAction(m.knowledge_navigation_open_document({}, options), documentTitle),
    });
    await expect(currentDocument).toHaveAttribute('aria-current', 'page');
    await expect(currentDocument).toHaveAttribute(
      'href',
      `/knowledge/notebooks/${notebookId}/documents/${knowledgeDocumentId}`,
    );
    await userEvent.click(
      await outline.findByRole('button', {
        name: titledAction(m.knowledge_navigation_children({}, options), documentTitle),
      }),
    );
    await userEvent.click(
      outline.getByRole('button', {
        name: titledAction(m.knowledge_navigation_children({}, options), 'Inspiration: the offered cup'),
      }),
    );
    const sibling = await outline.findByRole('link', {
      name: titledAction(m.knowledge_navigation_open_document({}, options), 'The offered cup: scene connections'),
    });
    await expect(sibling).toBeVisible();
    await expect(outline.getByText(m.knowledge_navigation_sparse({}, options))).toBeVisible();
    await userEvent.click(outline.getByRole('button', { name: m.knowledge_navigation_more({}, options) }));
    await expect(await outline.findByText(m.knowledge_navigation_unavailable({}, options))).toBeVisible();
    await expect(sibling).toBeVisible();
    await userEvent.click(await outline.findByRole('button', { name: m.knowledge_navigation_retry({}, options) }));
    const recoveredChild = {
      name: titledAction(m.knowledge_navigation_open_document({}, options), 'The promise: scene connections'),
    };
    await expect(await outline.findByRole('link', recoveredChild)).toBeVisible();
    await userEvent.click(
      outline.getByRole('button', { name: titledAction(m.knowledge_navigation_collapse({}, options), documentTitle) }),
    );
    await expect(outline.queryByRole('link', recoveredChild)).toBeNull();
    await expect(sibling).toBeVisible();
    await userEvent.click(
      outline.getByRole('button', { name: titledAction(m.knowledge_navigation_children({}, options), documentTitle) }),
    );
    await expect(await outline.findByRole('link', recoveredChild)).toBeVisible();
    await expect(currentDocument).toHaveAttribute('aria-current', 'page');
    if (navigation.closest('[role="dialog"]')) await userEvent.keyboard('{Escape}');
    const editorTitle = await canvas.findByRole('textbox', { name: m.knowledge_private_document_title({}, options) });
    await expect(editorTitle).toBeVisible();
    await expect(editorTitle).toHaveValue('Keep this draft while browsing');
    await expect(canvasElement.querySelector('[data-private-knowledge-visit] aside')).toBeNull();
    await expect(
      canvasElement.querySelector('[data-private-knowledge-visit] [data-shell-context-navigation]'),
    ).toBeNull();
  },
};

export const HistoryAccessUnavailable: Story = { args: { scenario: 'closedHistory' } };
export const HistoryDenied: Story = { args: { scenario: 'deniedHistory' } };

export const IndependentRecovery: Story = {
  tags: ['interaction'],
  args: { scenario: 'recovery' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const options = { locale: getLocale() };
    const title = await canvas.findByLabelText(m.knowledge_private_document_title({}, options), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Keep this local interpretation');
    const navigation = await openWorkspaceOutline(canvasElement, getLocale());
    await userEvent.click(
      await within(navigation).findByRole('button', { name: m.knowledge_navigation_retry({}, options) }),
    );
    await expect(
      await within(navigation).findByRole('link', {
        name: `${m.knowledge_navigation_open_document({}, options)}: Inspiration: the offered cup`,
      }),
    ).toBeVisible();
    await expect(title).toHaveValue('Keep this local interpretation');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_open({}, options) }));
    await expect(await canvas.findByText(m.knowledge_history_page_unavailable({}, options))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_retry({}, options) }));
    await expect(await canvas.findByRole('heading', { name: 'A promise at the lighthouse', level: 3 })).toBeVisible();
    await expect(title).toHaveValue('Keep this local interpretation');
  },
};
export const PublicationReturn: Story = {
  tags: ['interaction'],
  args: { scenario: 'publication' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    const original = await canvas.findByLabelText(m.knowledge_private_document_title({}, options), {
      selector: 'input',
    });
    await expect(original).toHaveValue(documentTitle);
    await expect(canvas.getAllByText(privateCitation).length).toBeGreaterThan(0);
    await userEvent.click(canvas.getByText(m.knowledge_workspace_tools({}, options), { selector: 'summary' }));
    const region = within(canvas.getByRole('region', { name: m.knowledge_publication_heading({}, options) }));
    const review = region.getByRole('button', { name: m.knowledge_publication_review({}, options) });
    await expect(review).toBeEnabled();
    await expect(region.queryByRole('button', { name: m.knowledge_publication_confirm({}, options) })).toBeNull();
    await userEvent.click(review);
    const preview = within(await region.findByRole('region', { name: m.knowledge_publication_review({}, options) }));
    await expect(preview.getByText(documentTitle)).toBeVisible();
    const details = preview.getByText(m.knowledge_workspace_details({}, options), { selector: 'summary' });
    await expect(details.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(details);
    await expect(
      within(details.closest('details')!).getAllByText(shortenIdentifier(knowledgeOtherRevisionId))[0],
    ).toBeVisible();
    await expect(preview.getAllByText(publicCitation).length).toBeGreaterThan(0);
    await expect(preview.queryByText(privateCitation)).toBeNull();
    await expect(region.queryByRole('link', { name: m.knowledge_publication_exact({}, options) })).toBeNull();
    await userEvent.click(preview.getByRole('button', { name: m.knowledge_publication_confirm({}, options) }));
    const exact = await region.findByRole('link', { name: m.knowledge_publication_exact({}, options) });
    await expect(exact).toHaveAttribute(
      'href',
      `/${getLocale()}/knowledge/documents/${knowledgeDocumentId}?revisionId=${knowledgeOtherRevisionId}`,
    );
    await userEvent.click(exact);
    await expect(await canvas.findByText(m.knowledge_exact_kind({}, options))).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: documentTitle })).toBeVisible();
    await expect(canvas.getAllByText(publicCitation).length).toBeGreaterThan(0);
    await expect(canvas.queryByText(privateCitation)).toBeNull();
    await expect(canvas.queryByText(shortenIdentifier(notebookId))).toBeNull();
    await expect(canvas.queryByText('Inspiration: the offered cup')).toBeNull();
    const editor = canvas.getByRole('link', { name: m.knowledge_workspace_return_editor({}, options) });
    await expect(new URL((editor as HTMLAnchorElement).href).pathname).toMatch(
      new RegExp(`/knowledge/notebooks/${notebookId}/documents/${knowledgeDocumentId}$`),
    );
    await userEvent.click(editor);
    await expect(await canvas.findByRole('heading', { level: 1, name: documentTitle })).toBeVisible();
    await expect(
      await canvas.findByLabelText(m.knowledge_private_document_title({}, options), { selector: 'input' }),
    ).toHaveValue(documentTitle);
  },
};

export const TeamAccess: Story = {
  args: { scenario: 'notebook', teamAccess: true },
  parameters: {
    docs: {
      description: {
        story:
          'The first page has direct and Realm roles. More reaches a Realm-only page. Its removal loses the first reply. Retry the same change to recover, then inspect the remaining access. Changes are local to this example.',
      },
    },
  },
};

export const ManualHandover: Story = {
  args: { scenario: 'handover' },
  parameters: {
    docs: {
      description: {
        story:
          'A co-editor opens the second Shift manual for the north pier, adds their own instructions and saves. Reopen the note from the outline. Changes last for this story visit.',
      },
    },
  },
};

export const ManualAccess: Story = {
  args: { scenario: 'manuals' },
  parameters: {
    docs: {
      description: {
        story:
          'The owner has two Harbour operations notebooks. The second has summer shifts. Check @marin on the second page and retry a missed reply after changing their role. Review editors to find @lin. A change to @sam is denied. All roles and identities are local examples.',
      },
    },
  },
};
