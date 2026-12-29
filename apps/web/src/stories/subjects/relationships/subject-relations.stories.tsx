import { useMemo } from 'react';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { prepareGuestRelationsDiscovery } from '../../../kernel/fake/knowledge-subject-relations';
import { RelationEvidenceWindow } from '../../../features/pages/relation-evidence-pane';
import { readRelationEvidence, relationEvidenceHref } from '../../../features/pages/relation-evidence';
import {
  relationActor,
  relationFixture,
  relationProperty,
  relationRole,
} from '../../../kernel/fake/catalogue-relations';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { pageContext, type SubjectPageData } from '../../../features/pages/subject';
import { continuationSubject } from '../../../kernel/fake/view-continuation';
import subjectRecording from '../../../kernel/recorded/subject.json';
import { PageStory, PatternStory, pageReady } from '../../page';
import { subjectViewHref } from '../../../subject/subject-href';

const meta = {
  title: 'Subjects/Relationships/Subject Relations',
  id: 'pages-subjects-subject-relations',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const path = subjectViewHref(
  { id: subjectRecording.subject.id, label: subjectRecording.subject.labels.en ?? 'Subject' },
  'en',
  'relations',
).replace(/^\/en/, '');

export const SignedIn: Story = {
  name: 'Signed In',
  play: pageReady,
  render: () => <PageStory visitor="Signed In" path={path} />,
};
export const SignedOut: Story = {
  name: 'Signed Out',
  parameters: { admitted: [...defaultStoryAdmissions, 'search'] },
  play: async (context) => {
    await pageReady(context);
    const published = await within(context.canvasElement).findByText(m.knowledge_discovery_empty(), {
      selector: '[data-slot="subject-knowledge"][data-discovery-state="empty-terminal"] [role="status"]',
    });
    const menu = published.closest<HTMLElement>('[data-slot="subject-tools"]')!;
    await userEvent.click(menu.querySelector('summary')!);
    await expect(published).toBeVisible();
    await expect(menu).not.toHaveTextContent(m.library_rich_entry_source_retired());
    await expect(menu).not.toHaveTextContent(m.library_rich_entry_signed_out());
    const quotations = within(menu).getByRole('link', { name: m.quotation_title() });
    const url = new URL(quotations.getAttribute('href')!, window.location.origin);
    const { id, labels } = subjectRecording.subject;
    const locale = getLocale();
    await expect(url.searchParams.get('returnTo')).toBe(
      subjectViewHref({ id, label: labels[locale] }, locale, 'relations'),
    );
  },
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareGuestRelationsDiscovery} />,
};

const continuationPath = subjectViewHref(continuationSubject, 'en', 'relations').replace(/^\/en/, '');

/** Simulated pages on the actual default composition; these fixtures make no native authority claim. */
function continuationFixture() {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    if (url.origin !== 'http://kernel.local' || url.pathname !== '/v1/pages:read' || request.method !== 'POST')
      return original(input, init);
    const supplied = (await request.clone().json()) as {
      target?: { subject?: string; view?: string };
      continuation?: { node: string; cursor: string };
    };
    if (supplied.target?.subject !== continuationSubject.id || supplied.target.view !== 'relations')
      return original(input, init);
    const response = await original(input, init);
    if (!response.ok) return response;
    const page = (await response.json()) as SubjectPageData;
    // This example exercises two separately mounted streams, independent of the Book directory.
    page.document = {
      ...page.document,
      content: page.document.content.filter(({ props }) => ['side-stories', 'adaptations'].includes(props.id)),
    };
    delete page.streams;
    const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
    for (const node of ['side-stories', 'adaptations']) {
      if (supplied.continuation && supplied.continuation.node !== node) continue;
      const key = plan.nodes[node];
      const read = key && plan.reads[key];
      if (!key || !read || read.kind !== 'links') throw new Error(`Expected the default ${node} relation stream.`);
      const later = supplied.continuation?.cursor === 'accessible-next';
      const last = supplied.continuation?.cursor === 'accessible-end';
      const row = (added: boolean) => ({
        subject: `0192f3a0-6c1e-7b2a-9d4e-${node === 'side-stories' ? '111' : '222'}00000000${added ? '2' : '1'}`,
        label:
          node === 'side-stories'
            ? added
              ? 'Letters from the lighthouse'
              : 'Winter crossing'
            : added
              ? 'Harbor lights · Radio drama'
              : 'Harbor lights · Film',
        type: 'schema:Book',
        property: read.property,
      });
      page.reads[key] = {
        status: 200,
        body: {
          // A hidden row and repeated holders must not inflate the visible completion count.
          links:
            node === 'adaptations' && supplied.continuation
              ? []
              : later
                ? [row(false), row(true), row(true), { subject: 'withheld', label: 'Withheld title', summary: null }]
                : last
                  ? [row(true)]
                  : [row(false)],
          next: last ? null : later ? 'accessible-end' : 'accessible-next',
        },
      };
    }
    return Response.json(page, { status: response.status, headers: response.headers });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

function ContinuationPage() {
  return <PageStory visitor="Signed Out" path={continuationPath} prepareFixture={continuationFixture} />;
}

async function continueSideStories(context: { canvasElement: HTMLElement }, exhausted = false) {
  await pageReady(context);
  const more = await waitFor(() => {
    const anchor = context.canvasElement.querySelector<HTMLAnchorElement>(
      '[data-node="side-stories"] [data-slot="continue-group"]',
    );
    if (!anchor) throw new Error('Expected a native side-stories continuation anchor.');
    return anchor;
  });
  const stream = more.closest<HTMLElement>('[data-node="side-stories"]')!;
  more.focus();
  await userEvent.keyboard('{Enter}');
  await within(stream).findByRole('link', { name: 'Letters from the lighthouse' });
  await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'false'));
  await expect(more).toHaveFocus();
  if (exhausted) {
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(stream.querySelector('[data-slot="continue-group"]')).toBeNull());
    await expect(stream.querySelector('[data-slot="relation-stream-end"]')).toHaveFocus();
  }
}

export const Continuation: Story = {
  name: 'Continuation available',
  play: pageReady,
  render: ContinuationPage,
};
export const Continued: Story = {
  name: 'Continued',
  play: (context) => continueSideStories(context),
  render: ContinuationPage,
};
export const Exhausted: Story = {
  name: 'Exhausted',
  play: (context) => continueSideStories(context, true),
  render: ContinuationPage,
};

function CreditEvidence({ denied = false }: { denied?: boolean }) {
  const locale = getLocale();
  const fixture = useMemo(() => relationFixture('ready', locale), [locale]);
  const address = { subject: fixture.id, property: relationProperty, target: relationActor, key: relationRole };
  const close = subjectViewHref(
    { id: fixture.id, label: fixture.publicRead.subject.labels.en ?? '' },
    locale,
    'relations',
    'node=cast',
  );
  return (
    <PatternStory path={relationEvidenceHref(close, address) ?? close}>
      <AppShell>
        <RelationEvidenceWindow
          address={address}
          locale={locale}
          close={close}
          isCurrent={() => true}
          read={async (slot, signal) =>
            denied ? { kind: 'denied' } : readRelationEvidence(fixture.client, slot, undefined, signal)
          }
        />
      </AppShell>
    </PatternStory>
  );
}

export const CitedCredit: Story = {
  render: () => <CreditEvidence />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: 'https://example.org/credits' })).toHaveAttribute(
      'href',
      'https://example.org/credits',
    );
    const close = canvas.getByRole('link', { name: m.relation_evidence_close() });
    await expect(close).toHaveAttribute('href', expect.stringContaining('node=cast'));
    await expect(close.getAttribute('href')).not.toContain('evidence');
  },
};

export const EvidenceWithdrawn: Story = {
  render: () => <CreditEvidence denied />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.sources_denied());
    await expect(canvas.queryByRole('link', { name: 'https://example.org/credits' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.sources_retry() })).toBeNull();
  },
};
