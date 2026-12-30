import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { SubjectPage, type SubjectPageData } from '../../../features/pages/subject';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { subjectTabs } from '../../../features/pages/views';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import recordedPage from '../../../kernel/recorded/subject-page.json';
import { guestAnalysis, prepareGuestSubjectDiscovery } from '../../../kernel/fake/knowledge-subject-relations';
import { continuationSubject } from '../../../kernel/fake/view-continuation';
import { subjectHref } from '../../../subject/subject-href';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Subjects/Subject Page/Subject Views',
  id: 'pages-subjects-subject-views',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Details: Story = {
  name: 'Details',
  play: pageReady,
  render: () => <PageStory visitor="Signed Out" path={`${pagePaths.subject}/details`} />,
};

export const PublishedKnowledge: Story = {
  name: 'Published Knowledge on the overview',
  play: async (context) => {
    await pageReady(context);
    const region = await within(context.canvasElement).findByRole('region', { name: m.knowledge_discovery_heading() });
    const link = await within(region).findByRole('link', { name: guestAnalysis.title });
    await expect(link).toBeVisible();
    const url = new URL(link.getAttribute('href')!, window.location.origin);
    const locale = getLocale();
    await expect(url.pathname).toBe(`/${locale}/knowledge/documents/${guestAnalysis.documentId}`);
    await expect(url.searchParams.get('revisionId')).toBe(guestAnalysis.revisionId);
    await expect(url.searchParams.get('publicationId')).toBe(guestAnalysis.publicationId);
    await expect(url.searchParams.get('sha256')).toBe(guestAnalysis.sha256);
    await expect(url.searchParams.get('returnTo')).toContain(`/${locale}/subjects/${guestAnalysis.subjectId}/`);
  },
  render: () => (
    <PageStory visitor="Signed Out" path={pagePaths.subject} prepareFixture={prepareGuestSubjectDiscovery} />
  ),
};

export const Relations: Story = {
  name: 'Relations',
  play: async (context) => {
    await pageReady(context);
    await within(context.canvasElement).findByText(m.knowledge_discovery_empty(), {
      selector: '[data-slot="subject-knowledge"][data-discovery-state="empty-terminal"] [role="status"]',
    });
  },
  render: () => <PageStory visitor="Signed Out" path={`${pagePaths.subject}/relations`} />,
};

export const LargeData: Story = {
  name: 'Many editions',
  play: pageReady,
  render: () => (
    <PageStory visitor="Signed In" path={subjectHref(continuationSubject, 'en').href.replace(/^\/en/, '')} />
  ),
};

// Preserve the native recording's missing document/read results, including its unavailable summary.
export const Unavailable: Story = {
  name: 'Recorded summary unavailable',
  play: pageReady,
  render: () => {
    const page = recordedPage as unknown as SubjectPageData;
    return (
      <PatternStory visitor="Signed Out" path={pagePaths.subject}>
        <AppShell>
          <SubjectPage
            page={page}
            locale={getLocale()}
            messages={subjectPageMessages()}
            tabs={subjectTabs(page)}
            tabLabels={viewTabLabels()}
          />
        </AppShell>
      </PatternStory>
    );
  },
};
