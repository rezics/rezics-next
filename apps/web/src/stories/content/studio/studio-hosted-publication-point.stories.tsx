import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { fromPlainText } from '@rezics/document';
import { editionDocumentDigest } from '../../../content-editions/edition-model';
import type { HistoricalReaderSource } from '../../../threads/historical-reader-provenance';
import { getLocale, type Locale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { HostedOwnedBook } from '../../../studio/hosted-contract';
import type { StudioResult } from '../../../studio/contract';
import { HostedPublicationPointVisit } from '../../../studio/hosted-publication-point';
import type { PublicPinReader } from '../../../studio/hosted-publication-point-comparison';
import { HostedPublicationPointView } from '../../../studio/hosted-publication-point-view';

const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
type Scenario = 'replacement' | 'unknown' | 'review' | 'stale' | 'readback' | 'reader-link';

/** Constructed responses illustrate review/recovery; the native mounted journey owns acceptance. */
async function prepare(scenario: Scenario, locale: Locale) {
  const replacing = scenario === 'replacement';
  const original = replacing || scenario === 'unknown' || scenario === 'reader-link';
  let owner: HostedOwnedBook = {
    viewer: { accountId: id(10), authnEpoch: 1 },
    scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
    item: {
      catalogueId: id(1),
      ...(original
        ? {
            threadId: null,
            documentRevisionId: id(3),
            publishedRevisionId: id(3),
            openingChanged: false,
            visibility: 'published' as const,
          }
        : { threadId: id(2), postRevisionId: id(3), postVisibility: 'published' as const }),
      headRevisionId: id(4),
      publicationId: id(5),
      title: 'Field notes from the northern coast',
      createdAt: '2026-11-13T09:00:00Z',
    },
  };
  const source: HistoricalReaderSource = {
    id: 'illustrative-session',
    revision: () => 1,
    subscribe: () => () => {},
    read: () => ({
      sourceId: 'illustrative-session',
      generation: 1,
      dataUpdateCount: 1,
      dataUpdatedAt: 1,
      state: 'signed-in',
      subject: id(10),
      credentialMode: 'session',
      healthy: true,
      csrfReady: true,
    }),
  };
  const body = fromPlainText(
    replacing
      ? 'Au lever du jour, le port était calme. Les bateaux de pêche rentraient avec la marée.'
      : 'Before the fishing boats returned, the harbour was quiet. These are the exact saved words selected for publication. Later private edits do not change this chapter.',
    'blocks',
  );
  const target = { threadId: id(11), postId: id(12), revisionId: id(13), sha256: await editionDocumentDigest(body) };
  const manuscript = { catalogueId: id(1), documentId: id(12), revisionId: id(13), sha256: target.sha256 };
  const chapter = {
    occurrenceId: id(20),
    parentId: null,
    position: replacing ? 0 : 1,
    kind: 'chapter' as const,
    availability: 'available' as const,
    title: replacing ? 'Le port au lever du jour' : 'The harbour at first light',
    ...(replacing ? { selectedLanguage: 'fr' } : {}),
    target: original ? manuscript : target,
  };
  const sibling = {
    ...chapter,
    occurrenceId: id(21),
    position: 0,
    title: 'The road to the coast',
    target: original
      ? { ...manuscript, documentId: id(14), revisionId: id(15) }
      : { ...target, postId: id(14), revisionId: id(15) },
  };
  const released = {
    ...chapter,
    position: 20,
    title: 'First light',
    selectedLanguage: 'en',
    target: {
      ...manuscript,
      revisionId: id(17),
      sha256: await editionDocumentDigest(fromPlainText('At dawn the harbour was quiet.', 'blocks')),
    },
  };
  // A second use of the same source, title and public pin is not the selected occurrence.
  const firstPage = Array.from({ length: 20 }, (_, position) =>
    position === 0
      ? { ...released, position, occurrenceId: id(30) }
      : { ...sibling, position, occurrenceId: id(30 + position), title: `Logbook · Day ${position}` },
  );
  let lostReply = scenario === 'unknown';
  let readbackFails = scenario === 'readback';
  const visit = new HostedPublicationPointVisit({
    owner,
    source,
    locale,
    csrfToken: 'illustrative-csrf',
    readVersion: async () =>
      ok({ exact: target, body, title: chapter.title, mediaIds: [], savedAt: '2026-11-13T09:00:00Z' }),
    manuscripts: {
      readDocument: async () =>
        ok({
          ...manuscript,
          title: chapter.title,
          authorId: owner.viewer.accountId,
          body,
          headRevisionId: id(16),
          visibility: 'draft' as const,
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
        }),
    },
    admit: async () => true,
    native: {
      readOwn: async () => ok(owner),
      readMetadata: async (input) =>
        ok({ catalogueId: id(1), revisionId: input.revisionId!, kind: input.kind, sourceRevisionId: id(4) }),
      readOutlineWindow: async ({ revision, cursor }) => {
        if (revision.revisionId === id(9) && readbackFails) {
          readbackFails = false;
          return { ok: false, error: { kind: 'unavailable', message: 'Illustrative failed readback' } };
        }
        if (replacing && revision.kind === 'publication') {
          const updated = { ...released, target: manuscript, selectedLanguage: chapter.selectedLanguage! };
          return ok({
            ...revision,
            items: cursor ? [revision.revisionId === id(9) ? updated : released] : firstPage,
            nextCursor: cursor ? null : 'after-day-19',
          });
        }
        return ok({
          ...revision,
          items: cursor
            ? []
            : revision.kind === 'structure'
              ? [chapter]
              : revision.revisionId === id(9)
                ? [sibling, chapter]
                : [sibling],
          nextCursor: null,
        });
      },
      writePublicationPoint: async (request) => {
        if (replacing && request.kind !== 'replace')
          return { ok: false, error: { kind: 'stale', message: 'Chapter already published' } };
        if (scenario === 'stale')
          return { ok: false, error: { kind: 'stale', message: 'Illustrative stale publication' } };
        owner = { ...owner, item: { ...owner.item, publicationId: id(9) } };
        if (lostReply) {
          lostReply = false;
          return { ok: false, error: { kind: 'uncertain', message: 'Reply lost' } };
        }
        return ok({ catalogueId: id(1), revisionId: id(9) });
      },
    },
  });
  await visit.refresh();
  if (replacing) {
    const readPublicPin: PublicPinReader = async ({ data }) =>
      data.catalogueId === id(1) && data.releaseRevisionId === id(5) && data.occurrenceId === released.occurrenceId
        ? released
        : null;
    return { visit, readPublicPin };
  }
  visit.observeDraft(chapter.occurrenceId);
  await visit.readVersion();
  visit.review();
  if (scenario !== 'review') await visit.submit();
  return { visit };
}
function Example({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const [fixture, setFixture] = useState<Awaited<ReturnType<typeof prepare>> | null>(null);
  useEffect(() => {
    let current = true;
    let prepared: HostedPublicationPointVisit | undefined;
    void prepare(scenario, locale).then((value) => {
      prepared = value.visit;
      if (current) setFixture(value);
      else value.visit.dispose();
    });
    return () => {
      current = false;
      prepared?.dispose();
    };
  }, [scenario, locale]);
  return fixture ? (
    <HostedPublicationPointView {...fixture} locale={locale} />
  ) : (
    <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>
  );
}
const meta = {
  title: 'Studio/Books/Release a chapter',
  id: 'content-studio-hosted-publication-point',
  component: Example,
  parameters: { layout: 'fullscreen' },
  tags: ['illustrative'],
  args: { scenario: 'review' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ReplaceAcrossPages: Story = { args: { scenario: 'replacement' } };
export const ExactSavedVersionReview: Story = { args: { scenario: 'review' } };
export const StaleSnapshotRecovery: Story = { args: { scenario: 'stale' } };
export const ConfirmedReadbackFailure: Story = { args: { scenario: 'readback' } };
export const ConfirmedExactReaderLink: Story = { args: { scenario: 'reader-link' } };
export const LostPublicationReply: Story = { args: { scenario: 'unknown' } };
