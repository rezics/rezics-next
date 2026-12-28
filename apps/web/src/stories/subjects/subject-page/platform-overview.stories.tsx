import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Release } from '@rezics/definitions/contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useQueryClient } from '@tanstack/react-query';
import release from '../../../../../../packages/definitions/release/rezics.json';
import { subjectPageMessages } from '../../../features/pages/route-support';
import { SubjectPage, type SubjectPageData } from '../../../features/pages/subject';
import { viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { browserObservation } from '../../../reader/lifetime/index';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { searchLoaderDeps } from '../../../search/search-params';
import { discoveryRequest } from '../../../search/search-request';
import { sessionQuery } from '../../../session/query';
import { referenceOperator, referenceSubjects } from '../../../kernel/fake/reference-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, pageReady, PatternStory, type PageStoryContext } from '../../page';

const platform = '00000000-0000-4000-8000-00000000d601';
const operator = '00000000-0000-4000-8000-00000000d602';
const type = 'rezics:Platform';
const digest = 'sha256:' + 'd'.repeat(64);

function platformPage(state: 'public' | 'withheld' | 'stale'): SubjectPageData {
  const document: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'SubjectHeader', props: { id: 'header' } }],
  };
  const plan = planReads(platformRegistry, document, { subject: platform });
  const body = {
    subject: {
      id: platform,
      type,
      release: digest,
      revision: 1,
      context: '00000000-0000-8000-8000-000000000000',
      labels: { en: 'Open Harbour', ja: '港の広場', 'zh-Hant': '港灣廣場' },
      descriptions: {},
      aliases: {},
      resolution: {},
      relationCounts: {},
      statements: {
        'rezics:operatedBy': [
          {
            id: '00000000-0000-4000-8000-00000000d603',
            property: { id: 'rezics:operatedBy', data_type: 'wikibase-item' },
            rank: 'normal',
            value: { type: 'value', content: operator },
            qualifiers: [],
            references: [],
            rezics: { release: digest, revision: 1 },
          },
        ],
      },
    },
    related:
      state === 'withheld' ? {} : { [operator]: { type: 'schema:Organization', labels: { en: 'Harbour Press' } } },
  };
  return {
    subject: platform,
    profile: 'illustrative',
    template: { scope: 'generic', key: null },
    document,
    catalogue: {
      state: 'released',
      type,
      digest: state === 'stale' ? 'sha256:' + 'b'.repeat(64) : digest,
      definitions: release as unknown as Release,
    },
    reads: Object.fromEntries(Object.keys(plan.reads).map((key) => [key, { status: 200, body }])),
  };
}

function SwitchAccount() {
  const client = useQueryClient();
  function switchAccount() {
    const subject = 'second-member';
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken: null });
    const current = browserObservation(client).getSnapshot();
    if (current.state !== 'signed-in' || current.observation.subject !== subject) throw new Error('Missing session');
    client.setQueryData(viewerExposureQuery(current.observation).queryKey, { subject, admitted: [] });
  }
  return (
    <button type="button" onClick={switchAccount}>
      Switch account
    </button>
  );
}

function Example({
  state = 'public',
  member = false,
}: {
  state?: Parameters<typeof platformPage>[0];
  member?: boolean;
}) {
  const locale = getLocale();
  return (
    <PatternStory visitor={member ? 'Signed In' : 'Signed Out'}>
      <main className="mx-auto min-w-0 max-w-5xl p-4 sm:p-6">
        <SubjectPage page={platformPage(state)} locale={locale} messages={subjectPageMessages(locale)} />
        {member && <SwitchAccount />}
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Subject Page/Distribution Platform',
  id: 'pages-subjects-platform-overview',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function PublicPlatform({ onReady }: { onReady?: (visit: PageStoryContext) => () => void }) {
  const item = referenceSubjects.platform;
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return <PageStory path={path.href} visitor="Signed Out" onReady={onReady} />;
}

export const Public: Story = {
  render: () => <PublicPlatform />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageReady({ canvasElement });
    const section = within(await canvas.findByRole('region', { name: m.subject_platform_title() }));
    const heading = canvas.getByRole('heading', { level: 1 });
    const operatorLink = section.getByRole('link', { name: referenceOperator.labels.en! });
    await expect(heading.compareDocumentPosition(operatorLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(operatorLink.getAttribute('href')).toContain(referenceOperator.id);
    for (const [name, property] of [
      [m.subject_platform_listings(), 'rezics:distributedOn'],
      [m.subject_platform_clients(), 'rezics:clientOf'],
    ] as const) {
      const link = section.getByRole('link', { name });
      const url = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
      await expect(url.pathname).toBe(`/${getLocale()}/search`);
      const params = searchLoaderDeps(Object.fromEntries(url.searchParams));
      await expect(discoveryRequest(params, []).filter).toEqual({
        and: [{ statement: { property, in: [referenceSubjects.platform.id] } }],
      });
    }
    await expect(section.getAllByRole('link')).toHaveLength(3);
  },
};

let platformVisit: PageStoryContext | undefined;
function capturePlatform(context: PageStoryContext) {
  platformVisit = context;
  return () => {
    if (platformVisit === context) platformVisit = undefined;
  };
}

/** A selected relationship can be far outside the first page of optional filters. */
export const PlatformReturn: Story = {
  render: () => <PublicPlatform onReady={capturePlatform} />,
  play: async ({ canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const action = { name: m.subject_platform_clients() };
    const clients = await canvas.findByRole('link', action);
    const visit = platformVisit;
    if (!visit) throw new Error('Platform router did not mount.');
    clients.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: /Lantern Desktop/ });
    await expect(canvasElement.querySelector('main [data-search-constraints]')).toHaveTextContent('Lantern Arcade');
    visit.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', action)).toHaveFocus());
  },
};

export const Member: Story = {
  render: () => <Example member />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copies = await canvas.findByRole('link', { name: m.subject_platform_copies() });
    const href = `/${getLocale()}/library/copies?platformId=${platform}`;
    await expect(copies).toHaveAttribute('href', href);
    const owned = canvas.getByRole('link', { name: m.subject_platform_owned() });
    await expect(owned).toHaveAttribute('href', href + '&status=owned');
    await userEvent.click(canvas.getByRole('button', { name: 'Switch account' }));
    await waitFor(() => expect(canvasElement.querySelector('a[href*="/library/copies?"]')).toBeNull());
    await expect(canvas.getByRole('link', { name: m.subject_platform_listings() })).toBeVisible();
  },
};

export const OperatorWithheld: Story = {
  render: () => <Example state="withheld" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = await canvas.findByRole('region', { name: m.subject_platform_title() });
    const heading = canvas.getByRole('heading', { level: 1 });
    await expect(heading.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const atlas = canvas.getByText(m.atlas_entry_subject());
    await expect(atlas).not.toBeVisible();
    const tools = canvas.getByText(m.rw_subject_nav_tools());
    await userEvent.click(tools);
    await expect(atlas).toBeVisible();
    await userEvent.click(tools);
    await expect(within(section).getAllByRole('link')).toHaveLength(2);
    await expect(section.innerHTML).not.toContain(operator);
  },
};

export const StaleDefinitions: Story = {
  render: () => <Example state="stale" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1 });
    await expect(canvas.queryByRole('region', { name: m.subject_platform_title() })).toBeNull();
  },
};
